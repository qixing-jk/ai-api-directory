import "server-only";
import type { ObservationReviewStatus } from "~/domain/observation/review";
import { observationStore } from "./runtime-store";
import { candidateCount } from "./store";
import { findSensitiveObservationField } from "~/domain/observation/policy";

export async function listObservationReviews() {
  const batches = [...(await observationStore().listBatches())];
  batches.sort(
    (a, b) =>
      Date.parse(b.metadata.generatedAt) - Date.parse(a.metadata.generatedAt) ||
      a.metadata.batchId.localeCompare(b.metadata.batchId),
  );
  const emptyCounts = (): Record<ObservationReviewStatus, number> => ({
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const stats = { batches: emptyCounts(), candidates: emptyCounts() };
  const results = batches.map(({ metadata, summary, entries, review }) => {
    const status = review?.status ?? "pending";
    stats.batches[status]++;
    stats.candidates[status] += candidateCount(summary);
    return {
      ...metadata,
      status,
      review,
      summary,
      zeroSecretCheck: findSensitiveObservationField(entries) === null,
      entries: entries.map((entry, ordinal) => ({ ...entry, ordinal, status })),
    };
  });
  return { batches: results, stats };
}
