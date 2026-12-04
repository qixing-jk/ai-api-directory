// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

vi.mock("server-only", () => ({}));
vi.mock("~/server/jobs/store", () => ({
  readRegisteredJobNames: vi.fn(async () => [{ name: "pricing-refresh", paused: false }]),
  listJobRuns: vi.fn(async () => [{ runId: "run-1", status: "succeeded" }]),
  enqueueJobRun: vi.fn(async (jobName: string, idempotencyKey: string) => ({ status: "queued", runId: "run-1", jobName, idempotencyKey, paused: false })),
  pauseJob: vi.fn(async (jobName: string, paused: boolean) => ({ jobName, paused })),
}));

const url = "https://directory.test/api/admin/jobs";
const headers = { authorization: "Bearer admin-secret", "content-type": "application/json" };

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("admin scheduler API", () => {
  it("authenticates before accessing scheduler storage", async () => {
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
    const response = await GET(new Request(url));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns registered jobs and run history", async () => {
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
    const response = await GET(new Request(url, { headers }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jobs: [{ name: "pricing-refresh", paused: false }],
      runs: [{ runId: "run-1", status: "succeeded" }],
    });
  });

  it("queues an idempotently keyed manual run", async () => {
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
    const response = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "trigger", jobName: "pricing-refresh", idempotencyKey: "operator-retry-1" }),
    }));
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ status: "queued", runId: "run-1" });
  });

  it("supports pausing and rejects malformed commands", async () => {
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
    const paused = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "pause", jobName: "pricing-refresh" }),
    }));
    expect(await paused.json()).toEqual({ jobName: "pricing-refresh", paused: true });

    const invalid = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "trigger", jobName: "bad name", idempotencyKey: "x" }),
    }));
    expect(invalid.status).toBe(400);
  });
});
