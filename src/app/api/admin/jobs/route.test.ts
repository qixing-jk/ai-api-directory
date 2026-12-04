// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";
import * as schedulerStore from "~/server/jobs/store";

vi.mock("server-only", () => ({}));
vi.mock("~/jobs/registry", () => ({
  getRegisteredJobs: () => [{ name: "pricing-refresh" }],
}));
vi.mock("~/jobs/tasks", () => ({}));
vi.mock("~/server/jobs/store", () => ({
  readRegisteredJobNames: vi.fn(async () => [{ name: "pricing-refresh", paused: false }]),
  listJobRuns: vi.fn(async () => [{ runId: "run-1", status: "succeeded" }]),
  enqueueJobRun: vi.fn(async (jobName: string, idempotencyKey: string) => ({ status: "queued" as string, runId: "run-1", jobName, idempotencyKey, paused: false })),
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
    expect(schedulerStore.readRegisteredJobNames).not.toHaveBeenCalled();
    expect(schedulerStore.listJobRuns).not.toHaveBeenCalled();

    const unauthorizedPost = new Request(url, { method: "POST", body: "not json" });
    const postResponse = await POST(unauthorizedPost);
    expect(postResponse.status).toBe(401);
    expect(unauthorizedPost.bodyUsed).toBe(false);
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

  it("hides retired jobs and rejects their manual commands", async () => {
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
    vi.mocked(schedulerStore.readRegisteredJobNames).mockResolvedValueOnce([
      { name: "pricing-refresh", paused: false },
      { name: "retired-job", paused: false },
    ] as never);
    const listed = await GET(new Request(url, { headers }));
    expect(await listed.json()).toMatchObject({ jobs: [{ name: "pricing-refresh" }] });

    const trigger = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "trigger", jobName: "retired-job", idempotencyKey: "retry" }),
    }));
    expect(trigger.status).toBe(404);
  });

  it("queues an idempotently keyed manual run", async () => {
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
    const response = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "trigger", jobName: "pricing-refresh", idempotencyKey: "operator-retry-1" }),
    }));
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({
      status: "queued",
      runId: "run-1",
      idempotencyKey: "manual:operator-retry-1",
    });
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

  it("returns completed runs idempotently without claiming new work", async () => {
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
    vi.mocked(schedulerStore.enqueueJobRun).mockResolvedValueOnce({
      status: "succeeded",
      runId: "run-1",
      idempotencyKey: "manual:operator-retry-1",
      paused: false,
    });
    const response = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "trigger", jobName: "pricing-refresh", idempotencyKey: "operator-retry-1" }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "succeeded" });
  });

  it("reports unsupported content types, malformed bodies, unknown jobs, and storage failures", async () => {
    vi.stubEnv("ADMIN_REVIEW_TOKEN", "admin-secret");
    const wrongType = await POST(new Request(url, {
      method: "POST",
      headers: { authorization: headers.authorization, "content-type": "text/plain" },
      body: "{}",
    }));
    expect(wrongType.status).toBe(415);

    const malformed = await POST(new Request(url, {
      method: "POST",
      headers,
      body: "not json",
    }));
    expect(malformed.status).toBe(400);

    const invalidShape = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify([]),
    }));
    expect(invalidShape.status).toBe(400);

    const unsupportedAction = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "delete", jobName: "pricing-refresh" }),
    }));
    expect(unsupportedAction.status).toBe(400);

    vi.mocked(schedulerStore.enqueueJobRun).mockClear();
    const missing = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "trigger", jobName: "missing-job", idempotencyKey: "x" }),
    }));
    expect(missing.status).toBe(404);
    expect(schedulerStore.enqueueJobRun).not.toHaveBeenCalled();

    vi.mocked(schedulerStore.pauseJob).mockResolvedValueOnce(null);
    const missingPause = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "pause", jobName: "pricing-refresh" }),
    }));
    expect(missingPause.status).toBe(404);

    vi.mocked(schedulerStore.enqueueJobRun).mockRejectedValueOnce(new Error("database unavailable"));
    const writeUnavailable = await POST(new Request(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "trigger", jobName: "pricing-refresh", idempotencyKey: "retry" }),
    }));
    expect(writeUnavailable.status).toBe(503);

    vi.mocked(schedulerStore.listJobRuns).mockRejectedValueOnce(new Error("database unavailable"));
    const unavailable = await GET(new Request(url, { headers }));
    expect(unavailable.status).toBe(503);
  });
});
