import { describe, expect, it, vi } from "vitest";
import { getRegisteredJobs, registerJob } from "./registry";
import "./tasks";

vi.mock("server-only", () => ({}));

describe("scheduled job registry", () => {
  it("registers the observation store health task with a stable schedule", () => {
    expect(getRegisteredJobs()).toEqual([
      expect.objectContaining({
        name: "observation-store-health",
        intervalMs: 24 * 60 * 60 * 1_000,
        inputVersion: "observation-store-v1",
      }),
    ]);
  });

  it("rejects duplicate job names", () => {
    expect(() => registerJob({
      name: "observation-store-health",
      intervalMs: 60_000,
      timeoutMs: 1_000,
      inputVersion: "duplicate",
      run: async () => undefined,
    })).toThrow("Duplicate scheduler job registration");
  });

  it("rejects invalid names, intervals, and timeouts without registering them", () => {
    const registeredCount = getRegisteredJobs().length;
    const job = {
      name: "valid-job",
      intervalMs: 60_000,
      timeoutMs: 1_000,
      inputVersion: "test-v1",
      run: async () => undefined,
    };

    expect(() => registerJob({ ...job, name: "Invalid" })).toThrow("Invalid scheduler job name");
    expect(() => registerJob({ ...job, intervalMs: 59_999 })).toThrow("Invalid interval");
    expect(() => registerJob({ ...job, timeoutMs: 999 })).toThrow("Invalid timeout");
    expect(() => registerJob({ ...job, name: "long-timeout", timeoutMs: 2_147_483_648 })).toThrow("Invalid timeout");
    expect(getRegisteredJobs()).toHaveLength(registeredCount);
  });

  it("runs the observation health task through its limited observation context", async () => {
    const task = getRegisteredJobs()[0];
    const counts = { storage: "postgres" as const, batches: 2, candidates: 4, evidenceRecords: 3 };
    const readCounts = vi.fn().mockResolvedValue(counts);
    const input = {
      runId: "run-1",
      attempt: 1,
      inputVersion: "observation-store-v1",
      signal: new AbortController().signal,
      observations: {
        readCounts,
        appendPendingBatch: vi.fn(),
      },
    };

    await expect(task.run(input)).resolves.toEqual({ resultSummary: counts });
    expect(readCounts).toHaveBeenCalledOnce();

    const aborted = new AbortController();
    aborted.abort();
    await expect(task.run({ ...input, signal: aborted.signal })).rejects.toThrow("Job cancelled");
    expect(readCounts).toHaveBeenCalledOnce();

    const abortDuringRead = new AbortController();
    const abortingRead = vi.fn().mockImplementation(async () => {
      abortDuringRead.abort();
      return counts;
    });
    await expect(task.run({
      ...input,
      signal: abortDuringRead.signal,
      observations: { ...input.observations, readCounts: abortingRead },
    })).rejects.toThrow("Job cancelled");
  });
});
