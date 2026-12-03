import type { AdminObservationBatch, AdminQueueFilters } from "~/contracts/admin/observation-queue";

const rangeHours = { "24h": 24, "7d": 168, "30d": 720 };

type CandidateDetails = Pick<AdminObservationBatch, "display" | "zeroSecretCheck">;
export type QueueCandidate = Omit<AdminObservationBatch, keyof CandidateDetails> & { details: () => CandidateDetails };

export function filterObservationQueue(batches: QueueCandidate[], filters: AdminQueueFilters, serverTime: string) {
  const now = Date.parse(serverTime);
  const query = filters.q.toLowerCase();
  return batches.filter((batch) => {
    const { summary } = batch;
    const kinds = {
      site: summary.siteCandidates,
      endpoint: summary.endpointCandidates,
      model: summary.modelCandidates + summary.modelRouteCandidates,
      price: summary.priceCandidates,
    };
    if (batch.status !== filters.status) return false;
    if (filters.source !== "all" && batch.source !== filters.source) return false;
    if (filters.kind.length && !filters.kind.some((kind) => kinds[kind] > 0)) return false;
    if (filters.range !== "all") {
      const time = Date.parse(batch.generatedAt);
      if (time < now - rangeHours[filters.range] * 3600000 || time > now) return false;
    }
    if (filters.risk === "zero_secret_fail" && batch.details().zeroSecretCheck) return false;
    if (filters.risk === "has_risk" && !summary.riskReviewItems) return false;
    if (filters.risk === "safe_only" && (summary.riskReviewItems || !batch.details().zeroSecretCheck)) return false;
    if (!query || batch.batchId.toLowerCase().startsWith(query)) return true;
    const { display } = batch.details();
    return [display.domain, ...display.names, ...display.endpoints.map(({ url }) => url)]
      .some((value) => value?.toLowerCase().includes(query));
  }).sort((a, b) => {
    if (filters.sort === "risk_first") {
      const byRisk = Number(a.details().zeroSecretCheck) - Number(b.details().zeroSecretCheck) ||
        b.summary.riskReviewItems - a.summary.riskReviewItems;
      if (byRisk) return byRisk;
    }
    const byTime = Date.parse(b.generatedAt) - Date.parse(a.generatedAt);
    return (filters.sort === "oldest" ? -byTime : byTime) || a.batchId.localeCompare(b.batchId);
  });
}
