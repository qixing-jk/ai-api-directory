// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { GET as listObservations } from "../route";
import { developmentObservationBatch } from "~/contracts/import/fixtures/development";

vi.mock("server-only", () => ({}));

const tempDirectories: string[] = [];
const batchId = "ced60a84-8f45-4aa8-9495-fb3c11d7a90c";
const headers = { authorization: "Bearer admin-secret", "content-type": "application/json" };

function request(payload: unknown, authorization = headers.authorization) {
  return new Request("https://directory.test/api/admin/observations/batches", {
    method: "POST",
    headers: { ...headers, authorization },
    body: JSON.stringify(payload),
  });
}

const batch = {
  ...developmentObservationBatch,
  batchId,
  source: "admin_import",
  consent: { state: "not_applicable" },
  observations: [{
    kind: "site",
    siteKey: "cerebras",
    displayName: "Cerebras Inference",
    origin: "https://cerebras.ai",
    publicSourceUrl: "https://inference-docs.cerebras.ai/introduction",
    siteType: "model_provider",
    category: "model_access",
    observedAt: "2026-12-04T00:00:00.000Z",
  }],
};

beforeEach(async () => {
  const directory = await mkdtemp(join(tmpdir(), "admin-observation-batch-"));
  tempDirectories.push(directory);
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("OBSERVATION_STORE", "local");
  vi.stubEnv("OBSERVATION_LOCAL_DIR", directory);
  vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const directory of tempDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe("admin observation batch creation", () => {
  it("requires administrator authentication before parsing the body", async () => {
    const req = new Request("https://directory.test/api/admin/observations/batches", {
      method: "POST",
      body: "invalid",
    });
    const response = await POST(req);
    expect(response.status).toBe(401);
    expect(req.bodyUsed).toBe(false);

    const forbidden = await POST(request(batch, "Bearer wrong-secret"));
    expect(forbidden.status).toBe(403);
  });

  it("creates only pending batches and replays identical content idempotently", async () => {
    const first = await POST(request(batch));
    expect(first.status).toBe(201);
    expect(await first.json()).toMatchObject({ status: "accepted" });
    const queue = await listObservations(new Request("https://directory.test/api/admin/observations", { headers }));
    expect(await queue.json()).toMatchObject({
      batches: [expect.objectContaining({ batchId, status: "pending" })],
    });

    const replay = await POST(request(batch));
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ status: "duplicate" });
  });

  it("returns conflict when a batch ID is reused with different content", async () => {
    await POST(request(batch));
    const response = await POST(request({
      ...batch,
      observations: [{ ...batch.observations[0], displayName: "Changed" }],
    }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "observation_batch_conflict" });
  });

  it("rejects non-admin-import sources", async () => {
    const response = await POST(request({ ...batch, source: "curated_seed" }));
    expect(response.status).toBe(400);
  });

  it("rejects non-JSON and oversized requests", async () => {
    const wrongType = await POST(new Request("https://directory.test/api/admin/observations/batches", {
      method: "POST",
      headers: { authorization: headers.authorization, "content-type": "text/plain" },
      body: "{}",
    }));
    expect(wrongType.status).toBe(415);

    const oversized = await POST(new Request("https://directory.test/api/admin/observations/batches", {
      method: "POST",
      headers: { ...headers, "content-length": "300000" },
      body: "{}",
    }));
    expect(oversized.status).toBe(413);

    const streamedOversized = await POST(new Request("https://directory.test/api/admin/observations/batches", {
      method: "POST",
      headers,
      body: " ".repeat(300_000),
    }));
    expect(streamedOversized.status).toBe(413);
  });

  it("reports invalid JSON and unavailable observation storage", async () => {
    const malformed = await POST(new Request("https://directory.test/api/admin/observations/batches", {
      method: "POST",
      headers,
      body: "not json",
    }));
    expect(malformed.status).toBe(400);

    const invalidShape = await POST(request(null));
    expect(invalidShape.status).toBe(400);

    vi.stubEnv("OBSERVATION_STORE", "invalid");
    const unavailable = await POST(request(batch));
    expect(unavailable.status).toBe(503);
  });
});
