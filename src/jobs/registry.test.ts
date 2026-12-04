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
});
