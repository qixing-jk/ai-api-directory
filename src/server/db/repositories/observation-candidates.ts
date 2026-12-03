import type {
  ObservationCandidateEntry,
  ObservationCandidateAppendSummary,
} from "~/domain/observation/candidates";
export type {
  ObservationCandidateEntry,
  ObservationCandidateAppendSummary,
} from "~/domain/observation/candidates";
import type {
  CapabilityCandidateWriteInput,
  CliSupportEvidenceWriteInput,
  DryRunEvidenceRecord,
  EndpointCandidateWriteInput,
  ModelCandidateWriteInput,
  ModelRouteCandidateWriteInput,
  ObservationDryRunImportPlan,
  PriceCandidateWriteInput,
  ProbeEvidenceWriteInput,
  RiskReviewItemWriteInput,
  SiteCandidateWriteInput,
} from "../mappers/observation-intake";

export function createObservationCandidateWriteSource(
  append: (entry: ObservationCandidateEntry) => Promise<CandidateWriteResult>,
): ObservationCandidateWriteSource {
  return {
    appendSiteCandidate: (payload) => append({ kind: "site", payload }),
    appendEndpointCandidate: (payload) => append({ kind: "endpoint", payload }),
    appendModelCandidate: (payload) => append({ kind: "model", payload }),
    appendModelRouteCandidate: (payload) =>
      append({ kind: "model_route", payload }),
    appendPriceCandidate: (payload) => append({ kind: "price", payload }),
    appendCapabilityCandidate: (payload) =>
      append({ kind: "capability", payload }),
    appendRiskReviewItem: (payload) =>
      append({ kind: "risk_candidate", payload }),
    appendVerificationProbeEvidence: (payload) =>
      append({ kind: "verification_probe", payload }),
    appendCliSupportEvidence: (payload) =>
      append({ kind: "cli_support", payload }),
    appendEvidenceRecord: (payload) => append({ kind: "evidence", payload }),
  };
}

export type CandidateWriteResult = {
  readonly id: string;
};

export type ObservationCandidateWriteSource = {
  readonly appendSiteCandidate: (
    input: SiteCandidateWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendEndpointCandidate: (
    input: EndpointCandidateWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendModelCandidate: (
    input: ModelCandidateWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendModelRouteCandidate: (
    input: ModelRouteCandidateWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendPriceCandidate: (
    input: PriceCandidateWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendCapabilityCandidate: (
    input: CapabilityCandidateWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendRiskReviewItem: (
    input: RiskReviewItemWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendVerificationProbeEvidence: (
    input: ProbeEvidenceWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendCliSupportEvidence: (
    input: CliSupportEvidenceWriteInput,
  ) => Promise<CandidateWriteResult>;
  readonly appendEvidenceRecord: (
    input: DryRunEvidenceRecord,
  ) => Promise<CandidateWriteResult>;
};

export function createObservationCandidateAppender(
  source: ObservationCandidateWriteSource,
) {
  return {
    async appendDryRunPlan(
      plan: ObservationDryRunImportPlan,
    ): Promise<ObservationCandidateAppendSummary> {
      for (const candidate of plan.siteCandidates) {
        await source.appendSiteCandidate(candidate);
      }

      for (const candidate of plan.endpointCandidates) {
        await source.appendEndpointCandidate(candidate);
      }

      for (const candidate of plan.modelCandidates) {
        await source.appendModelCandidate(candidate);
      }

      for (const candidate of plan.modelRouteCandidates) {
        await source.appendModelRouteCandidate(candidate);
      }

      for (const candidate of plan.priceCandidates) {
        await source.appendPriceCandidate(candidate);
      }

      for (const candidate of plan.capabilityCandidates) {
        await source.appendCapabilityCandidate(candidate);
      }

      for (const item of plan.riskReviewItems) {
        await source.appendRiskReviewItem(item);
      }

      for (const evidence of plan.verificationProbeEvidence) {
        await source.appendVerificationProbeEvidence(evidence);
      }

      for (const evidence of plan.cliSupportEvidence) {
        await source.appendCliSupportEvidence(evidence);
      }

      for (const record of plan.evidenceRecords) {
        await source.appendEvidenceRecord(record);
      }

      return summarizeObservationPlan(plan);
    },
  };
}

export function summarizeObservationPlan(
  plan: ObservationDryRunImportPlan,
): ObservationCandidateAppendSummary {
  return {
    siteCandidates: plan.siteCandidates.length,
    endpointCandidates: plan.endpointCandidates.length,
    modelCandidates: plan.modelCandidates.length,
    modelRouteCandidates: plan.modelRouteCandidates.length,
    priceCandidates: plan.priceCandidates.length,
    capabilityCandidates: plan.capabilityCandidates.length,
    riskReviewItems: plan.riskReviewItems.length,
    verificationProbeEvidence: plan.verificationProbeEvidence.length,
    cliSupportEvidence: plan.cliSupportEvidence.length,
    evidenceRecords: plan.evidenceRecords.length,
    publicProjectionRecords: 0,
  };
}
