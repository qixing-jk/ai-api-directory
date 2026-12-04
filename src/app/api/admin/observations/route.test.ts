// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { developmentObservationBatch } from "~/contracts/import/fixtures/development";
import { POST as receive } from "~/app/api/observations/route";
import { GET as directory } from "~/app/api/directory/route";
import {
  readDirectoryViewModel,
  readSiteDetailViewModel,
} from "~/server/directory/presentation";
import sitemap from "~/app/sitemap";
import { GET } from "./route";
import { POST } from "./[batchId]/decision/route";

vi.mock("server-only", () => ({}));

const url = "https://directory.test/api/admin/observations";
const batchId = "94c8577a-1464-4363-a6da-8ba8ece1ba25";
const adminHeaders = { authorization: "Bearer review-fixture" };
const observedAt = "2026-12-01T00:00:00.000Z";

const directories: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

function submit(observations: unknown[], id = batchId, generatedAt = developmentObservationBatch.generatedAt) {
  return receive(
    new Request("https://directory.test/api/observations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...developmentObservationBatch,
        batchId: id,
        generatedAt,
        source: "all_api_hub_extension",
        producer: {
          ...developmentObservationBatch.producer,
          extensionVersion: "3.10.0",
        },
        consent: {
          state: "explicit",
          version: "2026-05-26",
          acceptedAt: observedAt,
        },
        observations,
      }),
    }),
  );
}

const candidateSite = {
  kind: "site",
  siteKey: "cerebras",
  displayName: "Cerebras Inference",
  origin: "https://cerebras.ai",
  publicSourceUrl: "https://inference-docs.cerebras.ai/introduction",
  siteType: "model_provider",
  category: "model_access",
  observedAt,
};

const candidateEndpoint = {
  kind: "endpoint",
  siteKey: "cerebras",
  endpointKey: "cerebras-api",
  origin: "https://api.cerebras.ai/v1",
  endpointKind: "api",
  observedAt,
};

async function list() {
  const response = await GET(new Request(url, { headers: adminHeaders }));
  expect(response.status).toBe(200);
  return response.json();
}

function decide(
  decision: string,
  reason: string,
  publish?: boolean,
  id = batchId,
) {
  return POST(
    new Request(`${url}/${id}/decision`, {
      method: "POST",
      headers: { ...adminHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ decision, reason, publish }),
    }),
    { params: Promise.resolve({ batchId: id }) },
  );
}

async function publicSites(query = "") {
  const response = await directory(
    new Request(`https://directory.test/api/directory${query}`),
  );
  expect(response.status).toBe(200);
  return (await response.json()).sites;
}

describe("admin observation authorization", () => {
  it.each([
    [undefined, "Bearer supplied", 401],
    ["review-fixture", undefined, 401],
    ["review-fixture", "Bearer incorrect", 403],
  ])(
    "protects both endpoints before reading storage or the body",
    async (token, authorization, status) => {
      vi.stubEnv("ADMIN_REVIEW_TOKEN", token);
      vi.stubEnv("OBSERVATION_STORE", "invalid");
      const headers = authorization ? { authorization } : undefined;
      const request = new Request(`${url}/${batchId}/decision`, {
        method: "POST",
        headers,
        body: "unread body",
      });
      const list = await GET(new Request(url, { headers }));
      const decision = await POST(request, {
        params: Promise.resolve({ batchId }),
      });
      for (const response of [list, decision]) {
        expect(response.status).toBe(status);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(response.headers.get("access-control-allow-origin")).toBeNull();
      }
      expect(request.bodyUsed).toBe(false);
    },
  );
});

describe("admin observation review using local persistence", () => {
  beforeEach(async () => {
    const directory = await mkdtemp(join(tmpdir(), "observation-review-"));
    directories.push(directory);
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("OBSERVATION_STORE", "local");
    vi.stubEnv("OBSERVATION_LOCAL_DIR", directory);
    vi.stubEnv(
      "DIRECTORY_FEATURE_FLAGS",
      '{"observationContributionEnabled":true}',
    );
    vi.stubEnv("DIRECTORY_KILL_SWITCH", undefined);
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "review-fixture");
    vi.stubEnv("ADMIN_REVIEWER_ID", "reviewer-a");
  });

  it("filters and clamps a page independently of the global counters", async () => {
    const olderId = "354f2869-006d-425b-b81e-8985fe55eeef";
    const archivedId = "63c41610-802e-4bbe-b8ef-882425d88ed0";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T00:00:00.000Z"));
    try {
      for (const id of [batchId, olderId, archivedId]) {
        expect((await submit([candidateSite, candidateEndpoint], id, observedAt)).status).toBe(201);
      }
      expect((await decide("reject", "Already reviewed", false, archivedId)).status).toBe(200);
      const response = await GET(new Request(
        `${url}?status=pending&kind=model,endpoint&source=all_api_hub_extension&range=7d&risk=safe_only&q=API.CEREBRAS.AI&page=9&pageSize=1`,
        { headers: adminHeaders },
      ));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        batches: [{ batchId, display: { domain: "cerebras.ai" } }],
        stats: { batches: { pending: 2, approved: 0, rejected: 1 }, filteredTotal: 2 },
        pagination: { page: 2, pageSize: 1, totalPages: 2, hasPrevPage: true, hasNextPage: false },
        serverTime: "2026-12-03T00:00:00.000Z",
      });
      const outsideRange = await GET(new Request(`${url}?range=24h`, { headers: adminHeaders }));
      expect((await outsideRange.json()).batches).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("authenticates bulk review before reading the body and preserves per-item idempotence", async () => {
    const blockedId = "354f2869-006d-425b-b81e-8985fe55eeef";
    const conflictId = "63c41610-802e-4bbe-b8ef-882425d88ed0";
    const missingId = "63c41610-802e-4bbe-b8ef-882425d88ed1";
    const { POST: bulk } = await import("./batch-decision/route");
    const unauthorized = new Request(`${url}/batch-decision`, { method: "POST", body: "unread body" });
    expect((await bulk(unauthorized)).status).toBe(401);
    expect(unauthorized.bodyUsed).toBe(false);
    expect((await submit([candidateSite, candidateEndpoint])).status).toBe(201);
    expect((await submit([{ ...candidateSite, siteKey: "pretend-service", displayName: "Synthetic Relay" }], blockedId)).status).toBe(201);
    expect((await submit([candidateSite], conflictId)).status).toBe(201);
    expect((await decide("reject", "Previously reviewed", false, conflictId)).status).toBe(200);
    const items = [batchId, blockedId, conflictId, missingId].map((id) => ({
      batchId: id,
      reason: "Checked sources",
    }));
    const execute = (itemsToSubmit = items) => bulk(new Request(`${url}/batch-decision`, {
      method: "POST",
      headers: { ...adminHeaders, "content-type": "application/json" },
      body: JSON.stringify({ decision: "approve", items: itemsToSubmit }),
    }));
    const response = await execute();
    expect(response.status).toBe(200);
    const outcome = await response.json();
    expect(outcome).toMatchObject({
      summary: { requested: 4, succeeded: 1, conflicted: 1, blocked: 1, failed: 1 },
      results: [
        { batchId, ok: true, review: { publication: { reviewer: "reviewer-a" } } },
        { batchId: blockedId, statusCode: 422, retryable: false },
        { batchId: conflictId, statusCode: 409, retryable: false },
        { batchId: missingId, statusCode: 404, retryable: false },
      ],
    });
    expect(await (await execute()).json()).toEqual(outcome);
    expect((await execute(Array.from({ length: 51 }, (_, index) => ({
      batchId: `63c41610-802e-4bbe-b8ef-${String(index).padStart(12, "0")}`,
      reason: "Checked sources",
    })))).status).toBe(400);
  });

  it("lists the persisted batch with pending candidate entries and counts", async () => {
    expect((await submit([candidateSite, candidateEndpoint])).status).toBe(201);
    expect(await list()).toMatchObject({
      stats: {
        batches: { pending: 1, approved: 0, rejected: 0 },
        candidates: { pending: 2, approved: 0, rejected: 0 },
      },
      batches: [
        {
          batchId,
          status: "pending",
          zeroSecretCheck: true,
          entries: expect.arrayContaining([
            expect.objectContaining({
              kind: "site",
              status: "pending",
              payload: expect.objectContaining({ siteKey: "cerebras" }),
            }),
            expect.objectContaining({ kind: "endpoint", status: "pending" }),
          ]),
        },
      ],
    });
  });

  it("keeps a comparable-token price candidate eligible for review", async () => {
    const price = {
      kind: "price",
      siteKey: "cerebras",
      routeModelId: "llama-4-scout-17b-16e-instruct",
      currency: "USD",
      billingUnit: "per_1m_tokens",
      inputPer1M: 0.1,
      outputPer1M: 0.4,
      source: "https://inference-docs.cerebras.ai/pricing",
      observedAt,
    };

    expect((await submit([price])).status).toBe(201);
    expect(await list()).toMatchObject({
      batches: [
        {
          zeroSecretCheck: true,
          entries: expect.arrayContaining([
            expect.objectContaining({
              kind: "price",
              payload: expect.objectContaining({
                isComparableTokenPrice: true,
              }),
            }),
          ]),
        },
      ],
    });
  });

  it("keeps rejected candidates private and replays the same decision without a second review", async () => {
    expect((await submit([candidateSite, candidateEndpoint])).status).toBe(201);
    const first = await decide("reject", "Could not confirm the service");
    expect(first.status).toBe(200);
    const outcome = await first.json();
    expect(outcome).toMatchObject({
      batchId,
      status: "rejected",
      review: {
        reviewer: "reviewer-a",
        reviewedAt: expect.any(String),
        reason: "Could not confirm the service",
      },
    });
    expect(
      await (await decide("reject", "Could not confirm the service")).json(),
    ).toEqual(outcome);
    expect((await decide("reject", "Another reason")).status).toBe(409);
    expect((await decide("approve", "Publish anyway", true)).status).toBe(409);
    expect(await list()).toMatchObject({
      stats: {
        batches: { pending: 0, approved: 0, rejected: 1 },
        candidates: { rejected: 2 },
      },
      batches: [{ status: "rejected" }],
    });
    expect(await publicSites("?slug=cerebras")).toEqual([]);
  });

  it("publishes approved public facts to the directory API and both page readers", async () => {
    const allApiHub = {
      siteType: "new-api",
      supportStatus: "full_account",
      defaultAuthType: "cookie",
    };
    expect(
      (await submit([{ ...candidateSite, allApiHub }, candidateEndpoint]))
        .status,
    ).toBe(201);
    for (const [risk, expected] of [
      ["safe_only", [expect.objectContaining({ batchId, zeroSecretCheck: true })]],
      ["zero_secret_fail", []],
    ] as const) {
      const response = await GET(new Request(url + "?status=pending&risk=" + risk, { headers: adminHeaders }));
      expect(response.status).toBe(200);
      expect((await response.json()).batches).toEqual(expected);
    }
    expect(await publicSites("?slug=cerebras")).toEqual([]);
    expect(
      (await decide("approve", "Checked public documentation")).status,
    ).toBe(200);
    expect(await publicSites("?slug=cerebras")).toEqual([]);
    expect(await readSiteDetailViewModel("en", "cerebras")).toBeNull();

    const first = await decide("approve", "Checked public documentation", true);
    expect(first.status).toBe(200);
    const refreshed = await GET(new Request(url + "?status=pending&q=unrelated&reconcile=" + batchId, { headers: adminHeaders }));
    expect(await refreshed.json()).toMatchObject({
      batches: [],
      reconciled: { [batchId]: { status: "approved", reason: "Checked public documentation", published: true } },
    });
    const outcome = await first.json();
    expect(outcome).toMatchObject({
      status: "approved",
      review: {
        publication: {
          reviewer: "reviewer-a",
          publishedAt: expect.any(String),
        },
      },
    });
    const [site] = await publicSites("?slug=cerebras");
    expect(site).toMatchObject({
      name: "Cerebras Inference",
      apiBaseUrl: "https://api.cerebras.ai/v1",
      verificationStatus: "unverified",
      allApiHub,
    });
    expect(JSON.stringify(site)).not.toMatch(
      /batchId|reviewer-a|Checked public documentation/,
    );
    expect((await readDirectoryViewModel("en")).sites).toEqual(
      expect.arrayContaining([expect.objectContaining({ slug: "cerebras" })]),
    );
    expect(await readSiteDetailViewModel("en", "cerebras")).toMatchObject({
      allApiHub,
      sources: expect.arrayContaining([
        "https://inference-docs.cerebras.ai/introduction",
      ]),
    });
    vi.stubEnv("SITE_URL", "https://directory.test");
    expect((await sitemap()).map(({ url }) => url)).toContain(
      "https://directory.test/zh-cn/sites/cerebras",
    );
    expect(
      await (
        await decide("approve", "Checked public documentation", true)
      ).json(),
    ).toEqual(outcome);
    expect((await decide("reject", "Changed my mind")).status).toBe(409);
  });

  it("updates a seed record under its established slug and preserves unrelated sites", async () => {
    expect(
      (
        await submit([
          {
            ...candidateSite,
            siteKey: "openrouter-api",
            displayName: "OpenRouter API",
            origin: "https://openrouter.ai",
            publicSourceUrl: "https://openrouter.ai/docs/quickstart",
            siteType: "aggregator",
          },
          {
            ...candidateEndpoint,
            siteKey: "openrouter-api",
            endpointKey: "openrouter-api",
            origin: "https://openrouter.ai/api/v2",
          },
        ])
      ).status,
    ).toBe(201);
    expect(
      (await decide("approve", "Confirmed the updated API path", true)).status,
    ).toBe(200);
    const all = await publicSites();
    expect(all).toHaveLength(20);
    expect(all).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          slug: "openrouter-api",
          name: "OpenRouter API",
          apiBaseUrl: "https://openrouter.ai/api/v2",
          verificationStatus: "unverified",
          allApiHub: expect.objectContaining({ siteType: "unknown" }),
        }),
        expect.objectContaining({
          slug: "deepseek",
          verificationStatus: "official_docs",
        }),
      ]),
    );
    expect(await publicSites("?slug=openrouter")).toEqual([]);
  });

  it.each([
    ["pretend-service", "Synthetic Relay"],
    ["synthetic-relay", "Pretend Service"],
  ])(
    "rejects a mixed publication containing a synthetic site and leaves the batch pending (%s)",
    async (siteKey, displayName) => {
      expect(
        (
          await submit([
            candidateSite,
            candidateEndpoint,
            {
              ...candidateSite,
              siteKey,
              displayName,
              origin: "https://groq.com",
            },
            {
              ...candidateEndpoint,
              siteKey,
              endpointKey: "pretend-api",
              origin: "https://api.groq.com",
            },
          ])
        ).status,
      ).toBe(201);
      const result = await decide("approve", "Publish both sites", true);
      expect(result.status).toBe(422);
      expect(await result.json()).toEqual({
        error: "observation_publication_not_allowed",
      });
      expect(await publicSites("?slug=cerebras")).toEqual([]);
      expect(await list()).toMatchObject({ batches: [{ status: "pending" }] });
    },
  );

  it("publishes concurrent valid batches once each without replacing an earlier projection", async () => {
    const nextId = "354f2869-006d-425b-b81e-8985fe55eeef";
    expect((await submit([candidateSite, candidateEndpoint])).status).toBe(201);
    expect(
      (
        await submit(
          [
            {
              ...candidateSite,
              siteKey: "mistral",
              displayName: "Mistral AI",
              origin: "https://mistral.ai",
              publicSourceUrl: "https://docs.mistral.ai",
            },
            {
              ...candidateEndpoint,
              siteKey: "mistral",
              endpointKey: "mistral-api",
              origin: "https://api.mistral.ai/v1",
            },
          ],
          nextId,
        )
      ).status,
    ).toBe(201);
    const [first, retry, second] = await Promise.all([
      decide("approve", "Confirmed both public URLs", true),
      decide("approve", "Confirmed both public URLs", true),
      decide("approve", "Confirmed both public URLs", true, nextId),
    ]);
    expect([first.status, retry.status, second.status]).toEqual([
      200, 200, 200,
    ]);
    expect(await first.json()).toEqual(await retry.json());
    expect(await publicSites()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: "cerebras" }),
        expect.objectContaining({ slug: "mistral" }),
      ]),
    );
  });
});
