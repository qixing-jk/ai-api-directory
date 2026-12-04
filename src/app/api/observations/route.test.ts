// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { developmentObservationBatch } from "~/contracts/import/fixtures/development";
import { GET, OPTIONS, POST } from "./route";

vi.mock("server-only", () => ({}));

const directories: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

function extensionBatch() {
  return {
    ...structuredClone(developmentObservationBatch),
    source: "all_api_hub_extension",
    producer: {
      ...developmentObservationBatch.producer,
      extensionVersion: "3.10.0",
    },
    consent: {
      state: "explicit",
      version: "2026-05-26",
      acceptedAt: "2026-05-26T00:00:00.000Z",
    },
  };
}

function post(payload: unknown) {
  return POST(
    new Request("https://directory.example/api/observations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

async function enableLocalStore() {
  const directory = await mkdtemp(join(tmpdir(), "directory-observations-"));
  directories.push(directory);
  vi.stubEnv(
    "DIRECTORY_FEATURE_FLAGS",
    '{"observationContributionEnabled":true}',
  );
  vi.stubEnv("DIRECTORY_KILL_SWITCH", undefined);
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("OBSERVATION_LOCAL_DIR", directory);
  vi.stubEnv("OBSERVATION_STORE", "local");
  vi.stubEnv("NODE_ENV", "test");
  return directory;
}

describe("POST /api/observations", () => {
  it("allows credential-free JSON CORS preflight", async () => {
    const response = OPTIONS();
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-methods")).toBe(
      "GET, POST, OPTIONS",
    );
    expect(response.headers.get("access-control-allow-headers")).toBe(
      "Content-Type",
    );
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("rejects oversized streams without depending on content-length", async () => {
    const directory = await enableLocalStore();
    const response = await POST(
      new Request("https://directory.example/api/observations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: " ".repeat(262145),
      }),
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      error: "observation_payload_too_large",
    });
    expect(await readdir(directory)).toEqual([]);
  });

  it("rejects non-JSON content and excessive nesting without internal errors", async () => {
    await enableLocalStore();
    const unsupported = await POST(
      new Request("https://directory.example/api/observations", {
        method: "POST",
        body: "{}",
      }),
    );
    expect(unsupported.status).toBe(415);
    const nested = await POST(
      new Request("https://directory.example/api/observations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "[".repeat(10000) + "0" + "]".repeat(10000),
      }),
    );
    expect(nested.status).toBe(400);
    expect(await nested.json()).toEqual({ error: "invalid_observation_batch" });
  });

  it("never silently uses local files in production or when Postgres is selected", async () => {
    const directory = await enableLocalStore();
    vi.stubEnv("NODE_ENV", "production");
    expect((await post(extensionBatch())).status).toBe(503);
    expect((await GET()).status).toBe(503);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("OBSERVATION_STORE", "postgres");
    expect((await post(extensionBatch())).status).toBe(503);
    vi.stubEnv("OBSERVATION_STORE", "local");
    vi.stubEnv("DATABASE_URL", "postgres://unreachable.invalid/database");
    expect((await post(extensionBatch())).status).toBe(503);
    expect(await readdir(directory)).toEqual([]);
  });

  it("uses the local development default when no database is configured", async () => {
    await enableLocalStore();
    vi.stubEnv("OBSERVATION_STORE", undefined);
    expect((await post(extensionBatch())).status).toBe(201);
    expect(await (await GET()).json()).toMatchObject({
      storage: "local_development",
      batches: 1,
    });
  });

  it.each([
    {
      producer: {
        ...extensionBatch().producer,
        productName: "sk-private-fixture",
      },
    },
    {
      observations: [
        {
          ...extensionBatch().observations[0],
          displayName: "Bearer private-fixture",
        },
      ],
    },
    {
      observations: [
        {
          ...extensionBatch().observations[0],
          cookie: "session=private-fixture",
        },
      ],
    },
    {
      observations: [
        {
          ...extensionBatch().observations[0],
          origin: "https://api.example.com/?token=private-fixture",
        },
      ],
    },
  ])(
    "rejects secrets without echoing or writing payloads: %j",
    async (patch) => {
      const directory = await enableLocalStore();
      const response = await post({ ...extensionBatch(), ...patch });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "sensitive_observation_payload",
      });
      expect(await readdir(directory)).toEqual([]);
      expect(await (await GET()).json()).toMatchObject({
        batches: 0,
        candidates: 0,
      });
    },
  );

  it("does not let a public contributor claim trusted import provenance", async () => {
    await enableLocalStore();
    const response = await post(developmentObservationBatch);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "observation_source_not_allowed",
    });
    expect(await (await GET()).json()).toMatchObject({ batches: 0 });
  });

  it("requires explicit consent and a supported extension version", async () => {
    await enableLocalStore();
    expect(
      (
        await post({
          ...extensionBatch(),
          consent: { state: "not_applicable" },
        })
      ).status,
    ).toBe(400);
    vi.stubEnv(
      "DIRECTORY_FEATURE_FLAGS",
      '{"observationContributionEnabled":true,"minExtensionVersion":"4.0.0"}',
    );
    const response = await post(extensionBatch());
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "observation_extension_version_not_allowed",
    });
    expect(await (await GET()).json()).toMatchObject({ batches: 0 });
  });

  it("rechecks the kill switch for every upload", async () => {
    await enableLocalStore();
    expect((await post(extensionBatch())).status).toBe(201);
    vi.stubEnv("DIRECTORY_KILL_SWITCH", "true");
    expect((await post(extensionBatch())).status).toBe(503);
    expect(await (await GET()).json()).toMatchObject({
      contributionEnabled: false,
      batches: 1,
    });
  });

  it("persists a consented extension batch as candidates and exposes only counts", async () => {
    await enableLocalStore();
    const response = await post(extensionBatch());
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      status: "accepted",
      storage: "local_development",
      summary: {
        siteCandidates: 1,
        riskReviewItems: 1,
        evidenceRecords: 5,
        publicProjectionRecords: 0,
      },
    });
    expect(await (await GET()).json()).toEqual({
      contributionEnabled: true,
      storage: "local_development",
      batches: 1,
      candidates: 9,
      evidenceRecords: 5,
    });
  });

  it("survives new store instances and counts concurrent retries only once", async () => {
    const directory = await enableLocalStore();
    const responses = await Promise.all([
      post(extensionBatch()),
      post(extensionBatch()),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 201,
    ]);
    expect(await (await GET()).json()).toMatchObject({
      batches: 1,
      candidates: 9,
    });
    const files = await readdir(directory);
    expect(files).toHaveLength(1);
    const record = JSON.parse(
      await readFile(join(directory, files[0]), "utf8"),
    );
    expect(record.entries).toHaveLength(14);
    expect(
      record.entries.find((entry: { kind: string }) => entry.kind === "site")
        .payload,
    ).toMatchObject({
      origin: "https://synthetic-relay.example.com",
      evidenceLevel: "observed",
      confidence: 40,
    });
    const changed = extensionBatch();
    changed.producer.productName = "Different producer";
    const conflict = await post(changed);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      error: "observation_batch_conflict",
    });
    expect(await (await GET()).json()).toMatchObject({
      batches: 1,
      candidates: 9,
    });
  });
  it.each([undefined, "not-json", '{"observationContributionEnabled":false}'])(
    "rejects before reading the payload when the contribution flag is closed: %s",
    async (config) => {
      vi.stubEnv("DIRECTORY_FEATURE_FLAGS", config);
      vi.stubEnv("DIRECTORY_KILL_SWITCH", undefined);
      const request = new Request(
        "https://directory.example/api/observations",
        {
          method: "POST",
          body: "unread payload",
        },
      );
      const response = await POST(request);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "observation_contribution_disabled",
      });
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(request.bodyUsed).toBe(false);
    },
  );

  it.each([
    "{",
    "null",
    "{}",
    JSON.stringify({ ...developmentObservationBatch, observations: [] }),
  ])(
    "returns a bounded 400 for invalid JSON or contract input: %s",
    async (body) => {
      vi.stubEnv(
        "DIRECTORY_FEATURE_FLAGS",
        '{"observationContributionEnabled":true}',
      );
      vi.stubEnv("DIRECTORY_KILL_SWITCH", undefined);
      const response = await POST(
        new Request("https://directory.example/api/observations", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        }),
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "invalid_observation_batch",
      });
    },
  );
});
