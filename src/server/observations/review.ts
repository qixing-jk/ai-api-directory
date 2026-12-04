import "server-only";
import {
  ObservationBatchNotFoundError,
  ObservationPublicationError,
  ObservationReviewConflictError,
  type ObservationReviewStatus,
} from "~/domain/observation/review";
import type { AdminDecisionFailure, AdminObservationBatch, AdminObservationQueueResponse, AdminQueueFilters } from "~/contracts/admin/observation-queue";
import { filterObservationQueue, type QueueCandidate } from "~/domain/observation/queue-filter";
import { observationStore } from "./runtime-store";
import { candidateCount, type ObservationBatchRecord } from "./store";
import { buildObservationQueueIndex } from "./queue-index";

const emptyCounts = (): Record<ObservationReviewStatus, number> => ({
  pending: 0,
  approved: 0,
  rejected: 0,
});

function passesZeroSecretCheck(entries: ObservationBatchRecord["entries"]) {
  return buildObservationQueueIndex(entries).zeroSecretCheck;
}

export async function pageObservationReviews(filters: AdminQueueFilters, selection: string[], only: string[], reconcile: string[]): Promise<AdminObservationQueueResponse> {
  const serverTime = new Date().toISOString();
  const store = observationStore();
  if (store.queryQueue) {
    return store.queryQueue({ filters, selection, only, reconcile, serverTime });
  }
  const records = await store.listBatches();
  const stats = { batches: emptyCounts(), candidates: emptyCounts(), filteredTotal: 0 };
  const requested = new Set(reconcile);
  const reconciled: NonNullable<AdminObservationQueueResponse["reconciled"]> = {};
  const included = new Set(only);
  const selected = new Set(selection);
  const batches: QueueCandidate[] = [];
  for (const record of records) {
    const { batchId } = record.metadata;
    const status = record.review?.status ?? "pending";
    stats.batches[status]++;
    stats.candidates[status] += candidateCount(record.summary);
    if (requested.has(batchId)) reconciled[batchId] = record.review
      ? { status: record.review.status, reason: record.review.reason, published: Boolean(record.review.publication) }
      : { status: "pending" };
    if (status !== filters.status || (included.size && !included.has(batchId) && !selected.has(batchId))) continue;
    let cached: Pick<AdminObservationBatch, "display" | "zeroSecretCheck"> | undefined;
    batches.push({
      batchId, generatedAt: record.metadata.generatedAt, source: record.metadata.source,
      status, summary: record.summary, review: record.review && { reviewedAt: record.review.reviewedAt, reason: record.review.reason },
      details: () => {
        if (!cached) {
          const { display, zeroSecretCheck } = buildObservationQueueIndex(record.entries);
          cached = { display, zeroSecretCheck };
        }
        return cached;
      },
    });
  }
  const matches = filterObservationQueue(batches, filters, serverTime);
  const visible = included.size ? matches.filter(({ batchId }) => included.has(batchId)) : matches;
  stats.filteredTotal = visible.length;
  const totalPages = Math.max(1, Math.ceil(visible.length / filters.pageSize));
  const page = Math.min(filters.page, totalPages);
  const start = (page - 1) * filters.pageSize;
  return {
    batches: visible.slice(start, start + filters.pageSize).map(({ details, ...batch }) => ({ ...batch, ...details() })),
    stats,
    pagination: { page, pageSize: filters.pageSize, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
    appliedFilters: filters,
    serverTime,
    ...(requested.size > 0 && { reconciled }),
    matchingSelection: matches.filter(({ batchId }) => selected.has(batchId)).map(({ batchId }) => batchId),
  };
}

export function observationDecisionFailure(error: unknown): AdminDecisionFailure {
  if (error instanceof ObservationBatchNotFoundError)
    return { statusCode: 404, error: "observation_batch_not_found", retryable: false };
  if (error instanceof ObservationReviewConflictError)
    return { statusCode: 409, error: "observation_review_conflict", retryable: false };
  if (error instanceof ObservationPublicationError)
    return { statusCode: 422, error: "observation_publication_not_allowed", retryable: false };
  return { statusCode: 503, error: "observation_review_unavailable", retryable: true };
}

export async function listObservationReviews() {
  const batches = [...(await observationStore().listBatches())];
  batches.sort(
    (a, b) =>
      Date.parse(b.metadata.generatedAt) - Date.parse(a.metadata.generatedAt) ||
      a.metadata.batchId.localeCompare(b.metadata.batchId),
  );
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
      zeroSecretCheck: passesZeroSecretCheck(entries),
      entries: entries.map((entry, ordinal) => ({ ...entry, ordinal, status })),
    };
  });
  return { batches: results, stats };
}
