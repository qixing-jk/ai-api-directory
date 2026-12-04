import { readObservationCounts } from "~/server/jobs/observation-service";
import { registerJob } from "./registry";

registerJob({
  name: "observation-store-health",
  intervalMs: 24 * 60 * 60 * 1_000,
  timeoutMs: 60 * 1_000,
  inputVersion: "observation-store-v1",
  async run({ signal }) {
    if (signal.aborted) throw new Error("Job cancelled");
    const counts = await readObservationCounts();
    if (signal.aborted) throw new Error("Job cancelled");
    return { resultSummary: counts };
  },
});
