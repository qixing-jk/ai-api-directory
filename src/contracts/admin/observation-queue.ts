import { z } from "zod";
import { observationSources } from "~/domain/observation/policy";
import type { ObservationCandidateAppendSummary } from "~/domain/observation/candidates";
import type { ObservationReview, ObservationReviewStatus } from "~/domain/observation/review";
import { paginationQuerySchema } from "../shared/pagination";

export const adminReviewStatuses = ["pending", "approved", "rejected"] as const;
export const adminQueueKinds = ["site", "endpoint", "model", "price"] as const;
export const adminQueueSources = observationSources;
export const adminQueueRanges = ["all", "24h", "7d", "30d"] as const;
export const adminQueueRisks = ["all", "zero_secret_fail", "has_risk", "safe_only"] as const;
export const adminQueueSorts = ["newest", "oldest", "risk_first"] as const;
export const maxAdminBatchSize = 50;
export const maxAdminReasonLength = 200;

export type AdminQueueFilters = {
  status: ObservationReviewStatus;
  kind: (typeof adminQueueKinds)[number][];
  source: "all" | (typeof adminQueueSources)[number];
  range: (typeof adminQueueRanges)[number];
  risk: (typeof adminQueueRisks)[number];
  q: string;
  sort: (typeof adminQueueSorts)[number];
  page: number;
  pageSize: number;
};

function readEnum<T extends string>(params: URLSearchParams, key: string, options: readonly T[], fallback: T): T {
  return options.find((value) => value === params.get(key)) ?? fallback;
}

export function readAdminQueueFilters(params: URLSearchParams, workspace = false): AdminQueueFilters {
  const { page, pageSize } = paginationQuerySchema.shape;
  const size = pageSize.safeParse(params.get("pageSize") ?? undefined);
  return {
    status: readEnum(params, "status", adminReviewStatuses, "pending"),
    kind: adminQueueKinds.filter((kind) => params.get("kind")?.split(",").includes(kind)),
    source: readEnum(params, "source", ["all", ...adminQueueSources], "all"),
    range: readEnum(params, "range", adminQueueRanges, "all"),
    risk: readEnum(params, "risk", adminQueueRisks, "all"),
    q: (params.get("q") ?? "").trim().slice(0, 200),
    sort: readEnum(params, "sort", adminQueueSorts, "newest"),
    page: page.catch(1).parse(params.get("page") ?? undefined),
    pageSize: size.success && (!workspace || size.data === 20 || size.data === 50) ? size.data : 20,
  };
}

export function writeAdminQueueFilters(filters: AdminQueueFilters) {
  const params = new URLSearchParams();
  if (filters.status !== "pending") params.set("status", filters.status);
  if (filters.kind.length) params.set("kind", adminQueueKinds.filter((kind) => filters.kind.includes(kind)).join(","));
  if (filters.source !== "all") params.set("source", filters.source);
  if (filters.range !== "all") params.set("range", filters.range);
  if (filters.risk !== "all") params.set("risk", filters.risk);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  if (filters.page !== 1) params.set("page", String(filters.page));
  if (filters.pageSize !== 20) params.set("pageSize", String(filters.pageSize));
  return params;
}

export function readAdminQueueIds(params: URLSearchParams, key: "selection" | "only" | "reconcile") {
  return (params.get(key) ?? "").split(",").slice(0, maxAdminBatchSize).filter((id) => z.uuid().safeParse(id).success);
}

export type AdminBatchDisplay = {
  domain: string | null;
  names: string[];
  siteTypes: string[];
  endpoints: { url: string; kind: string }[];
};

export type AdminObservationBatch = {
  batchId: string;
  source: (typeof adminQueueSources)[number];
  generatedAt: string;
  status: ObservationReviewStatus;
  zeroSecretCheck: boolean;
  summary: ObservationCandidateAppendSummary;
  display: AdminBatchDisplay;
  review: Pick<ObservationReview, "reviewedAt" | "reason"> | null;
};

export type AdminObservationQueueResponse = {
  batches: AdminObservationBatch[];
  stats: {
    batches: Record<ObservationReviewStatus, number>;
    candidates: Record<ObservationReviewStatus, number>;
    filteredTotal: number;
  };
  pagination: { page: number; pageSize: number; totalPages: number; hasNextPage: boolean; hasPrevPage: boolean };
  appliedFilters: AdminQueueFilters;
  serverTime: string;
  matchingSelection: string[];
  reconciled?: Record<string, { status: "pending" } | { status: ObservationReview["status"]; reason: string; published: boolean }>;
};

const reasonSchema = z.string().trim().min(1).max(maxAdminReasonLength);
const decisionItems = z.array(z.strictObject({ batchId: z.uuid(), reason: reasonSchema }))
  .min(1).max(maxAdminBatchSize)
  .refine((items) => new Set(items.map(({ batchId }) => batchId.toLowerCase())).size === items.length);

export const adminBatchDecisionSchema = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("approve"), publish: z.boolean().default(true), items: decisionItems }),
  z.strictObject({ decision: z.literal("reject"), publish: z.literal(false).default(false), items: decisionItems }),
]);

export type AdminBatchDecisionRequest = z.output<typeof adminBatchDecisionSchema>;
export type AdminDecisionFailure =
  | { statusCode: 404; error: "observation_batch_not_found"; retryable: false }
  | { statusCode: 409; error: "observation_review_conflict"; retryable: false }
  | { statusCode: 422; error: "observation_publication_not_allowed"; retryable: false }
  | { statusCode: 503; error: "observation_review_unavailable"; retryable: true };

export type AdminBatchDecisionResult = { batchId: string } & (
  | { ok: true; status: ObservationReview["status"]; review: ObservationReview }
  | ({ ok: false } & AdminDecisionFailure)
);

export type AdminBatchDecisionResponse = {
  summary: { requested: number; succeeded: number; conflicted: number; blocked: number; failed: number };
  results: AdminBatchDecisionResult[];
};
