import type { EvidenceLevel } from "~/domain/vocabularies";

export type PriceHistoryWindow = "30d" | "90d" | "all";
export type PriceHistoryMetric = "inputPer1M" | "outputPer1M" | "requestFee";
export type PriceHistoryPoint = {
  observedAt: string;
  amount: number;
  evidenceLevel: EvidenceLevel;
};
export type PriceHistorySeries = {
  currency: string;
  billingUnit: "per_1m_tokens" | "per_request" | "ratio_multiplier";
  metric: PriceHistoryMetric;
  crossSiteComparable: boolean;
  totalPoints: number;
  downsampled: boolean;
  points: PriceHistoryPoint[];
};
export type RoutePriceHistory = {
  siteSlug: string;
  modelKey: string;
  routeModelId: string;
  quality: "ok" | "conflict" | "partial";
  series: PriceHistorySeries[];
};

const metrics: PriceHistoryMetric[] = ["inputPer1M", "outputPer1M", "requestFee"];
const monetaryFields = [...metrics, "cacheReadPer1M", "cacheWritePer1M", "minimumRecharge"] as const;
const windowDays: Record<PriceHistoryWindow, number | null> = { "30d": 30, "90d": 90, all: null };

export type PriceHistoryResult = {
  status: "available" | "single" | "empty" | "unavailable" | "conflict" | "not_chartable" | "price_mismatch";
  points: PriceHistoryPoint[];
  hasTrend: boolean;
  latestObservedAt?: string;
  metric?: PriceHistoryMetric;
  currencyChanged: boolean;
  unitChanged: boolean;
  direction?: "up" | "down" | "flat" | "new" | "free";
  delta?: number;
  percentChange?: number | null;
  stale: "fresh" | "aging" | "outdated";
  relatedMetrics?: Pick<PriceHistoryResult, "status" | "metric" | "points" | "direction" | "delta" | "percentChange">[];
};

type CurrentPrice = {
  currency: string;
  billingUnit: string;
  observedAt: string;
  isComparableTokenPrice?: boolean;
  inputPer1M?: number;
  outputPer1M?: number;
  requestFee?: number;
  cacheReadPer1M?: number;
  cacheWritePer1M?: number;
  minimumRecharge?: number;
};

function isMonetaryAmount(amount: number | undefined): amount is number {
  return amount !== undefined && Number.isFinite(amount) && amount >= 0;
}

export function priceHistoryChange(previous: number, latest: number) {
  const delta = latest - previous;
  const direction = Math.abs(delta) < 1e-9 ? "flat" : previous === 0 ? "new" : latest === 0 ? "free" : delta > 0 ? "up" : "down";
  return { direction, delta, percentChange: previous === 0 ? null : (delta / previous) * 100 } as const;
}

export function buildPriceHistory(
  observations: readonly (CurrentPrice & { evidenceLevel?: EvidenceLevel })[],
  current: CurrentPrice | undefined,
  window: PriceHistoryWindow,
  referenceAt: string,
  metric = metrics.find((candidate) => isMonetaryAmount(current?.[candidate])),
): PriceHistoryResult {
  const empty = { points: [], hasTrend: false, currencyChanged: false, unitChanged: false, stale: "fresh" as const };
  if (!current || !monetaryFields.some((field) => isMonetaryAmount(current[field])))
    return { ...empty, status: "unavailable" };
  if (!metric || !["per_1m_tokens", "per_request"].includes(current.billingUnit))
    return { ...empty, status: "not_chartable" };

  const referenceTime = Date.parse(referenceAt);
  const candidates = observations.filter((point) => Date.parse(point.observedAt) <= referenceTime &&
    monetaryFields.some((field) => isMonetaryAmount(point[field])));
  const metricPoints = candidates
    .filter((point) => isMonetaryAmount(point[metric]))
    .sort((left, right) => Date.parse(left.observedAt) - Date.parse(right.observedAt));
  const last = metricPoints.at(-1);
  if (!last) return { ...empty, status: "unavailable", metric };
  const matchesSeries = (point: CurrentPrice) => point.currency === current.currency &&
    point.billingUnit === current.billingUnit && point.isComparableTokenPrice === current.isComparableTokenPrice;
  const latestPoint = metricPoints.findLast((point) => matchesSeries(point));
  const latestAmount = latestPoint?.[metric];
  const currentAmount = current[metric];
  if (
    last.observedAt !== current.observedAt ||
    latestPoint?.observedAt !== current.observedAt ||
    !isMonetaryAmount(latestAmount) || !isMonetaryAmount(currentAmount) ||
    Math.abs(latestAmount - currentAmount) > 1e-9
  ) return { ...empty, status: "price_mismatch", metric };

  const byTime = new Map<string, PriceHistoryPoint>();
  for (const point of metricPoints.filter(matchesSeries)) {
    const amount = point[metric];
    if (!isMonetaryAmount(amount)) continue;
    const previous = byTime.get(point.observedAt);
    if (previous && previous.amount !== amount)
      return { ...empty, status: "conflict", metric };
    byTime.set(point.observedAt, { observedAt: point.observedAt, amount, evidenceLevel: point.evidenceLevel ?? "listed" });
  }
  const valid = [...byTime.values()];
  const cutoff = windowDays[window] === null ? -Infinity : referenceTime - windowDays[window]! * 86_400_000;
  const points = valid.filter(({ observedAt }) => Date.parse(observedAt) >= cutoff);
  const ageDays = (referenceTime - Date.parse(current.observedAt)) / 86_400_000;
  const stale = ageDays > 90 ? "outdated" : ageDays > 30 ? "aging" : "fresh";
  const common: Pick<PriceHistoryResult, "points" | "metric" | "stale" | "hasTrend" | "latestObservedAt" | "currencyChanged" | "unitChanged"> = {
    points, metric, stale, hasTrend: valid.length >= 2, latestObservedAt: current.observedAt,
    currencyChanged: candidates.some(({ currency }) => currency !== current.currency),
    unitChanged: candidates.some(({ billingUnit }) => billingUnit !== current.billingUnit),
  };
  if (points.length === 0) return { ...common, status: "empty" };
  if (points.length === 1) return { ...common, status: "single" };
  return { ...common, status: "available", ...priceHistoryChange(points.at(-2)!.amount, points.at(-1)!.amount) };
}
