import { registerJob } from "./registry";

registerJob({
  name: "observation-store-health",
  intervalMs: 24 * 60 * 60 * 1_000,
  timeoutMs: 60 * 1_000,
  inputVersion: "observation-store-v1",
  async run({ signal, observations }) {
    if (signal.aborted) throw new Error("Job cancelled");
    const counts = await observations.readCounts();
    if (signal.aborted) throw new Error("Job cancelled");
    return { resultSummary: counts };
  },
});
