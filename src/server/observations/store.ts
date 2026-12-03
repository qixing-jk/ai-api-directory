import "server-only";
import { createHash } from "node:crypto";
import {
  createObservationBatchSchema,
  type ObservationBatchInput,
} from "~/contracts/import/observation";
import type { ObservationGovernanceOptions } from "~/domain/observation/policy";
import { mapObservationBatchToDryRunImportPlan } from "~/server/db/mappers/observation-intake";
import type { ObservationCandidateAppendSummary } from "~/server/db/repositories/observation-candidates";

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
export type ObservationStore = {
  appendBatch: (
    batch: ObservationBatchInput,
    options?: ObservationGovernanceOptions,
  ) => Promise<ObservationReceipt>;
  readCounts: () => Promise<ObservationCounts>;
};

export class ObservationBatchConflictError extends Error {
  constructor() {
    super("Observation batch ID already has different content");
  }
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
    contentHash: createHash("sha256")
      .update(JSON.stringify(batch))
      .digest("hex"),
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
