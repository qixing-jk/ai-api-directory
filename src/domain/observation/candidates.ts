import type { EvidenceLevel } from "../vocabularies";
import type { AllApiHubMetadata } from "../directory/all-api-hub";
import type { ObservationSource, ProbeStatus } from "./policy";

export type DryRunEvidenceRecord = {
  readonly targetType: string;
  readonly targetKey: string;
  readonly sourceType: ObservationSource;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
  readonly publicSourceUrl?: string;
  readonly publicSummary: string;
};

export type SiteCandidateWriteInput = {
  readonly siteKey: string;
  readonly displayName: string;
  readonly origin: string;
  readonly siteType: string;
  readonly category: string;
  readonly allApiHub?: AllApiHubMetadata;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
};

export type EndpointCandidateWriteInput = {
  readonly siteKey: string;
  readonly endpointKey: string;
  readonly origin: string;
  readonly endpointKind: string;
  readonly publicUrl?: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
};

export type ModelCandidateWriteInput = {
  readonly canonicalModelKey: string;
  readonly displayName: string;
  readonly family: string;
  readonly creator: string;
  readonly contextWindow?: number;
  readonly aliases: readonly string[];
  readonly capabilities: readonly string[];
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
};

export type ModelRouteCandidateWriteInput = {
  readonly siteKey: string;
  readonly endpointKey: string;
  readonly canonicalModelKey: string;
  readonly routeModelId: string;
  readonly providerType: string;
  readonly upstreamClaim?: string;
  readonly factLevel: string;
  readonly modelListSource: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
};

export type PriceCandidateWriteInput = {
  readonly siteKey: string;
  readonly routeModelId: string;
  readonly currency: string;
  readonly billingUnit: string;
  readonly inputPer1M?: number;
  readonly outputPer1M?: number;
  readonly cacheReadPer1M?: number;
  readonly cacheWritePer1M?: number;
  readonly requestFee?: number;
  readonly minimumRecharge?: number;
  readonly discountNote?: string;
  readonly exchangeRateNote?: string;
  readonly effectiveAt?: string;
  readonly expiresAt?: string;
  readonly isComparableTokenPrice: boolean;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
};

export type CapabilityCandidateWriteInput = {
  readonly siteKey: string;
  readonly capability: string;
  readonly status: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
};

export type ProbeEvidenceWriteInput = {
  readonly targetKey: string;
  readonly apiType: string;
  readonly probeId: string;
  readonly status: ProbeStatus;
  readonly modelId?: string;
  readonly durationBucket: string;
  readonly errorCategory: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
};

export type CliSupportEvidenceWriteInput = {
  readonly targetKey: string;
  readonly tool: string;
  readonly probeId: string;
  readonly status: ProbeStatus;
  readonly modelId?: string;
  readonly durationBucket: string;
  readonly errorCategory: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
};

export type RiskReviewItemWriteInput = {
  readonly siteKey: string;
  readonly riskType: string;
  readonly severityHint: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: number;
  readonly observedAt: string;
  readonly publicRiskSignal: false;
};

export type ObservationDryRunImportPlan = {
  readonly batchId: string;
  readonly source: ObservationSource;
  readonly siteCandidates: readonly SiteCandidateWriteInput[];
  readonly endpointCandidates: readonly EndpointCandidateWriteInput[];
  readonly modelCandidates: readonly ModelCandidateWriteInput[];
  readonly modelRouteCandidates: readonly ModelRouteCandidateWriteInput[];
  readonly priceCandidates: readonly PriceCandidateWriteInput[];
  readonly capabilityCandidates: readonly CapabilityCandidateWriteInput[];
  readonly verificationProbeEvidence: readonly ProbeEvidenceWriteInput[];
  readonly cliSupportEvidence: readonly CliSupportEvidenceWriteInput[];
  readonly riskReviewItems: readonly RiskReviewItemWriteInput[];
  readonly evidenceRecords: readonly DryRunEvidenceRecord[];
  readonly publicProjectionRecords: readonly never[];
};

export type ObservationCandidateEntries = {
  site: SiteCandidateWriteInput;
  endpoint: EndpointCandidateWriteInput;
  model: ModelCandidateWriteInput;
  model_route: ModelRouteCandidateWriteInput;
  price: PriceCandidateWriteInput;
  capability: CapabilityCandidateWriteInput;
  risk_candidate: RiskReviewItemWriteInput;
  verification_probe: ProbeEvidenceWriteInput;
  cli_support: CliSupportEvidenceWriteInput;
  evidence: DryRunEvidenceRecord;
};

export type ObservationCandidateEntry = {
  [Kind in keyof ObservationCandidateEntries]: {
    readonly kind: Kind;
    readonly payload: ObservationCandidateEntries[Kind];
  };
}[keyof ObservationCandidateEntries];

export type ObservationCandidateAppendSummary = {
  readonly siteCandidates: number;
  readonly endpointCandidates: number;
  readonly modelCandidates: number;
  readonly modelRouteCandidates: number;
  readonly priceCandidates: number;
  readonly capabilityCandidates: number;
  readonly riskReviewItems: number;
  readonly verificationProbeEvidence: number;
  readonly cliSupportEvidence: number;
  readonly evidenceRecords: number;
  readonly publicProjectionRecords: 0;
};
