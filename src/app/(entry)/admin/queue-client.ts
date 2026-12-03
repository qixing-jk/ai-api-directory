import {
  readAdminQueueFilters, writeAdminQueueFilters, type AdminObservationBatch,
  type AdminObservationQueueResponse, type AdminQueueFilters,
} from "~/contracts/admin/observation-queue";

export const observationsPath = "/api/admin/observations";
export const adminTokenKey = "admin-review-token";

type LegacyBatch = Omit<AdminObservationBatch, "display" | "summary"> & {
  entries: Array<
    | { kind: "site"; payload: { origin?: string; displayName?: string; siteKey?: string; siteType?: string } }
    | { kind: "endpoint"; payload: { origin: string; publicUrl?: string; endpointKind: string } }
  >;
  summary: Partial<AdminObservationBatch["summary"]>;
};

type LegacyQueue = {
  batches: LegacyBatch[];
  stats: Pick<AdminObservationQueueResponse["stats"], "batches">;
  pagination?: undefined;
};

function normalizeLegacyQueue(data: LegacyQueue, filters: AdminQueueFilters) {
  const batches = data.batches.filter(({ status }) => status === filters.status).map(({ entries, summary, ...batch }) => {
    const sites = entries.filter((entry) => entry.kind === "site");
    const endpoints = entries.filter((entry) => entry.kind === "endpoint").map(({ payload }) => ({
      kind: payload.endpointKind,
      url: payload.publicUrl ?? payload.origin,
    }));
    const origin = sites[0]?.payload.origin ?? endpoints[0]?.url;
    return {
      ...batch,
      display: {
        domain: origin ? URL.parse(origin)?.host ?? null : null,
        names: sites.flatMap(({ payload }) => payload.displayName ?? payload.siteKey ?? []),
        siteTypes: sites.flatMap(({ payload }) => payload.siteType ?? []),
        endpoints,
      },
      summary: {
        siteCandidates: sites.length, endpointCandidates: endpoints.length, modelCandidates: 0, modelRouteCandidates: 0,
        priceCandidates: 0, riskReviewItems: 0, capabilityCandidates: 0, verificationProbeEvidence: 0,
        cliSupportEvidence: 0, evidenceRecords: 0, publicProjectionRecords: 0 as const, ...summary,
      },
    };
  });
  return {
    batches,
    stats: { ...data.stats, candidates: { pending: 0, approved: 0, rejected: 0 }, filteredTotal: batches.length },
    pagination: { page: 1, pageSize: filters.pageSize, totalPages: 1, hasNextPage: false, hasPrevPage: false },
    appliedFilters: filters,
    serverTime: "",
    matchingSelection: batches.map(({ batchId }) => batchId),
  } satisfies AdminObservationQueueResponse;
}

export function filtersFromLocation() {
  return readAdminQueueFilters(new URLSearchParams(window.location.search), true);
}

export function updateQueueLocation(filters: AdminQueueFilters, replace: boolean) {
  const query = writeAdminQueueFilters(filters).toString();
  const url = window.location.pathname + (query ? "?" + query : "") + window.location.hash;
  if (url !== window.location.pathname + window.location.search + window.location.hash) {
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }
}

export function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function authExpired(response: Response) {
  return response.status === 401 || response.status === 403;
}

export async function fetchQueue(token: string, filters: AdminQueueFilters, selection: string[] = [], only: string[] = [], signal?: AbortSignal, reconcile: string[] = []): Promise<AdminObservationQueueResponse | null> {
  const query = writeAdminQueueFilters(filters);
  query.set("status", filters.status);
  if (selection.length) query.set("selection", selection.join(","));
  if (only.length) query.set("only", only.join(","));
  if (reconcile.length) query.set("reconcile", reconcile.join(","));
  const response = await fetch(`${observationsPath}?${query}`, { headers: authHeaders(token), cache: "no-store", signal });
  if (authExpired(response)) return null;
  if (!response.ok) throw new Error("observation_queue_unavailable");
  const data = (await response.json()) as AdminObservationQueueResponse | LegacyQueue;
  return data.pagination ? data : normalizeLegacyQueue(data, filters);
}
