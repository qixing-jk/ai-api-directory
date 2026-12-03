import {
  createObservationBatchSchema,
  type ObservationBatchInput,
  type ObservationInput,
} from "~/contracts/import/observation";
import {
  computeObservationConfidence,
  deriveObservationEvidenceLevel,
  normalizeObservationOrigin,
  observationKind,
  type ObservationKind,
  type ObservationSource,
  type ObservationGovernanceOptions,
  type ProbeStatus,
} from "~/domain/observation/policy";
import type { EvidenceLevel } from "~/domain/vocabularies";

import type {
  DryRunEvidenceRecord,
  SiteCandidateWriteInput,
  EndpointCandidateWriteInput,
  ModelCandidateWriteInput,
  ModelRouteCandidateWriteInput,
  PriceCandidateWriteInput,
  CapabilityCandidateWriteInput,
  ProbeEvidenceWriteInput,
  CliSupportEvidenceWriteInput,
  RiskReviewItemWriteInput,
  ObservationDryRunImportPlan,
} from "~/domain/observation/candidates";
export type {
  DryRunEvidenceRecord,
  SiteCandidateWriteInput,
  EndpointCandidateWriteInput,
  ModelCandidateWriteInput,
  ModelRouteCandidateWriteInput,
  PriceCandidateWriteInput,
  CapabilityCandidateWriteInput,
  ProbeEvidenceWriteInput,
  CliSupportEvidenceWriteInput,
  RiskReviewItemWriteInput,
  ObservationDryRunImportPlan,
} from "~/domain/observation/candidates";

function probeStatusForObservation(
  observation: ObservationInput,
): ProbeStatus | undefined {
  if (
    observation.kind === observationKind.verificationProbe ||
    observation.kind === observationKind.cliSupport
  ) {
    return observation.status;
  }

  return undefined;
}

function reviewStateForObservation(observation: ObservationInput) {
  if ("publicSourceUrl" in observation && observation.publicSourceUrl) {
    return "reviewed_public_source" as const;
  }

  return "unreviewed" as const;
}

function evidenceLevelForObservation(
  source: ObservationSource,
  observation: ObservationInput,
): EvidenceLevel {
  return deriveObservationEvidenceLevel({
    source,
    kind: observation.kind as ObservationKind,
    reviewState: reviewStateForObservation(observation),
    probeStatus: probeStatusForObservation(observation),
  });
}

function confidenceForObservation(
  source: ObservationSource,
  observation: ObservationInput,
  evidenceLevel: EvidenceLevel,
): number {
  return computeObservationConfidence({
    source,
    evidenceLevel,
    producerConfidenceHint: observation.producerConfidenceHint,
  });
}

function evidenceRecordForObservation(
  source: ObservationSource,
  observation: ObservationInput,
  targetType: string,
  targetKey: string,
  publicSummary: string,
): DryRunEvidenceRecord {
  const level = evidenceLevelForObservation(source, observation);
  const publicSourceUrl =
    "publicSourceUrl" in observation ? observation.publicSourceUrl : undefined;

  return {
    targetType,
    targetKey,
    sourceType: source,
    evidenceLevel: level,
    confidence: confidenceForObservation(source, observation, level),
    observedAt: observation.observedAt,
    publicSourceUrl,
    publicSummary,
  };
}

export function mapObservationBatchToDryRunImportPlan(
  input: ObservationBatchInput,
  options: ObservationGovernanceOptions = {},
): ObservationDryRunImportPlan {
  const batch = createObservationBatchSchema(options).parse(input);

  const siteCandidates: SiteCandidateWriteInput[] = [];
  const endpointCandidates: EndpointCandidateWriteInput[] = [];
  const modelCandidates: ModelCandidateWriteInput[] = [];
  const modelRouteCandidates: ModelRouteCandidateWriteInput[] = [];
  const priceCandidates: PriceCandidateWriteInput[] = [];
  const capabilityCandidates: CapabilityCandidateWriteInput[] = [];
  const verificationProbeEvidence: ProbeEvidenceWriteInput[] = [];
  const cliSupportEvidence: CliSupportEvidenceWriteInput[] = [];
  const riskReviewItems: RiskReviewItemWriteInput[] = [];
  const evidenceRecords: DryRunEvidenceRecord[] = [];

  for (const observation of batch.observations) {
    const level = evidenceLevelForObservation(batch.source, observation);
    const confidence = confidenceForObservation(
      batch.source,
      observation,
      level,
    );

    switch (observation.kind) {
      case observationKind.site:
        siteCandidates.push({
          siteKey: observation.siteKey,
          displayName: observation.displayName,
          origin: observation.origin,
          siteType: observation.siteType,
          category: observation.category,
          ...(observation.allApiHub && { allApiHub: observation.allApiHub }),
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
        });
        evidenceRecords.push(
          evidenceRecordForObservation(
            batch.source,
            observation,
            "site",
            observation.siteKey,
            `Observed site origin for ${observation.displayName}`,
          ),
        );
        break;

      case observationKind.endpoint: {
        const origin = normalizeObservationOrigin(observation.origin);
        endpointCandidates.push({
          siteKey: observation.siteKey,
          endpointKey: observation.endpointKey,
          origin,
          ...(origin !== observation.origin && { publicUrl: observation.origin }),
          endpointKind: observation.endpointKind,
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
        });
        evidenceRecords.push(
          evidenceRecordForObservation(
            batch.source,
            observation,
            "endpoint",
            observation.endpointKey,
            `Observed ${observation.endpointKind} endpoint for ${observation.siteKey}`,
          ),
        );
        break;
      }

      case observationKind.model:
        modelCandidates.push({
          canonicalModelKey: observation.canonicalModelKey,
          displayName: observation.displayName,
          family: observation.family,
          creator: observation.creator,
          contextWindow: observation.contextWindow,
          aliases: observation.aliases,
          capabilities: observation.capabilities,
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
        });
        evidenceRecords.push(
          evidenceRecordForObservation(
            batch.source,
            observation,
            "model",
            observation.canonicalModelKey,
            `Observed model ${observation.displayName}`,
          ),
        );
        break;

      case observationKind.modelRoute:
        modelRouteCandidates.push({
          siteKey: observation.siteKey,
          endpointKey: observation.endpointKey,
          canonicalModelKey: observation.canonicalModelKey,
          routeModelId: observation.routeModelId,
          providerType: observation.providerType,
          upstreamClaim: observation.upstreamClaim,
          factLevel: observation.factLevel,
          modelListSource: observation.modelListSource,
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
        });
        evidenceRecords.push(
          evidenceRecordForObservation(
            batch.source,
            observation,
            "model_route",
            `${observation.siteKey}:${observation.routeModelId}`,
            `Observed model route ${observation.routeModelId}`,
          ),
        );
        break;

      case observationKind.price:
        priceCandidates.push({
          siteKey: observation.siteKey,
          routeModelId: observation.routeModelId,
          currency: observation.currency,
          billingUnit: observation.billingUnit,
          inputPer1M: observation.inputPer1M,
          outputPer1M: observation.outputPer1M,
          cacheReadPer1M: observation.cacheReadPer1M,
          cacheWritePer1M: observation.cacheWritePer1M,
          requestFee: observation.requestFee,
          minimumRecharge: observation.minimumRecharge,
          discountNote: observation.discountNote,
          exchangeRateNote: observation.exchangeRateNote,
          effectiveAt: observation.effectiveAt,
          expiresAt: observation.expiresAt,
          isComparableTokenPrice: observation.billingUnit === "per_1m_tokens",
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
        });
        evidenceRecords.push(
          evidenceRecordForObservation(
            batch.source,
            observation,
            "price",
            `${observation.siteKey}:${observation.routeModelId}`,
            `Observed price for ${observation.routeModelId}`,
          ),
        );
        break;

      case observationKind.verificationProbe:
        verificationProbeEvidence.push({
          targetKey: observation.target.routeModelId
            ? `${observation.target.siteKey}:${observation.target.routeModelId}`
            : observation.target.siteKey,
          apiType: observation.apiType,
          probeId: observation.probeId,
          status: observation.status,
          modelId: observation.modelId,
          durationBucket: observation.durationBucket,
          errorCategory: observation.errorCategory,
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
        });
        break;

      case observationKind.cliSupport:
        cliSupportEvidence.push({
          targetKey: observation.target.routeModelId
            ? `${observation.target.siteKey}:${observation.target.routeModelId}`
            : observation.target.siteKey,
          tool: observation.tool,
          probeId: observation.probeId,
          status: observation.status,
          modelId: observation.modelId,
          durationBucket: observation.durationBucket,
          errorCategory: observation.errorCategory,
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
        });
        break;

      case observationKind.capability:
        capabilityCandidates.push({
          siteKey: observation.siteKey,
          capability: observation.capability,
          status: observation.status,
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
        });
        break;

      case observationKind.riskCandidate:
        riskReviewItems.push({
          siteKey: observation.siteKey,
          riskType: observation.riskType,
          severityHint: observation.severityHint,
          evidenceLevel: level,
          confidence,
          observedAt: observation.observedAt,
          publicRiskSignal: false,
        });
        break;
    }
  }

  return {
    batchId: batch.batchId,
    source: batch.source,
    siteCandidates,
    endpointCandidates,
    modelCandidates,
    modelRouteCandidates,
    priceCandidates,
    capabilityCandidates,
    verificationProbeEvidence,
    cliSupportEvidence,
    riskReviewItems,
    evidenceRecords,
    publicProjectionRecords: [],
  };
}
