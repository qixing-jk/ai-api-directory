import "server-only";
import { createHash } from "node:crypto";
import {
  createObservationBatchSchema,
  type ObservationBatchInput,
} from "~/contracts/import/observation";
import {
  normalizeObservationOrigin,
  observationKind,
  type ObservationGovernanceOptions,
} from "~/domain/observation/policy";
import { mapObservationBatchToDryRunImportPlan } from "~/server/db/mappers/observation-intake";
import type { DirectoryProjectionRecord } from "~/server/db/mappers/public-projection";
import type {
  ObservationCandidateAppendSummary,
  ObservationCandidateEntry,
} from "~/domain/observation/candidates";
import type {
  ObservationReview,
  ObservationReviewCommand,
} from "~/domain/observation/review";
import type { AdminObservationQueueResponse, AdminQueueFilters } from "~/contracts/admin/observation-queue";
import type { RoutePriceHistory } from "~/domain/directory/price-history";
import type { PriceHistoryBackfillReport } from "./price-history";

export type ObservationStorage = "local_development" | "postgres";
export type ObservationReceipt = {
  readonly status: "accepted" | "duplicate";
  readonly storage: ObservationStorage;
  readonly summary: ObservationCandidateAppendSummary;
};
export type ObservationCounts = {
  readonly storage: ObservationStorage;
  readonly batches: number;
  readonly candidates: number;
  readonly evidenceRecords: number;
};
export type ObservationBatchRecord = {
  readonly metadata: Omit<ObservationBatchInput, "observations">;
  readonly summary: ObservationCandidateAppendSummary;
  readonly entries: readonly ObservationCandidateEntry[];
  readonly review: ObservationReview | null;
};

export type ObservationStore = {
  appendBatch: (
    batch: ObservationBatchInput,
    options?: ObservationGovernanceOptions,
  ) => Promise<ObservationReceipt>;
  readCounts: () => Promise<ObservationCounts>;
  listBatches: () => Promise<readonly ObservationBatchRecord[]>;
  queryQueue?: (input: {
    filters: AdminQueueFilters;
    selection: string[];
    only: string[];
    reconcile: string[];
    serverTime: string;
  }) => Promise<AdminObservationQueueResponse>;
  decide: (command: ObservationReviewCommand) => Promise<ObservationReview>;
  readPublishedDirectory: () => Promise<readonly DirectoryProjectionRecord[]>;
  readPublishedPriceHistory: () => Promise<readonly RoutePriceHistory[]>;
  backfillPublishedPriceHistory: () => Promise<PriceHistoryBackfillReport>;
  rollbackPublishedPriceHistoryBackfill: () => Promise<boolean>;
};

export class ObservationBatchConflictError extends Error {
  constructor() {
    super("Observation batch ID already has different content");
  }
}

function hashBatch(batch: ObservationBatchInput): string {
  return createHash("sha256").update(JSON.stringify(batch)).digest("hex");
}

export function prepareObservationBatch(
  input: ObservationBatchInput,
  options: ObservationGovernanceOptions = {},
) {
  const batch = createObservationBatchSchema(options).parse(input);
  const metadata = {
    schemaVersion: batch.schemaVersion,
    batchId: batch.batchId,
    source: batch.source,
    generatedAt: batch.generatedAt,
    producer: batch.producer,
    consent: batch.consent,
  };
  return {
    metadata,
    contentHash: `v2:${hashBatch(batch)}`,
    // Pre-review intake stored endpoint origins without paths and used unprefixed hashes.
    legacyContentHash: hashBatch({
      ...batch,
      observations: batch.observations.map((observation) =>
        observation.kind === observationKind.endpoint
          ? {
              ...observation,
              origin: normalizeObservationOrigin(observation.origin),
            }
          : observation,
      ),
    }),
    plan: mapObservationBatchToDryRunImportPlan(batch, options),
  };
}

export function candidateCount(
  summary: ObservationCandidateAppendSummary,
): number {
  return (
    summary.siteCandidates +
    summary.endpointCandidates +
    summary.modelCandidates +
    summary.modelRouteCandidates +
    summary.priceCandidates +
    summary.capabilityCandidates +
    summary.riskReviewItems +
    summary.verificationProbeEvidence +
    summary.cliSupportEvidence
  );
}
