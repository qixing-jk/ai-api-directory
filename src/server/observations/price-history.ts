import type { ObservationCandidateEntry } from "~/domain/observation/candidates";
import type { DirectoryProjectionRecord } from "~/server/db/mappers/public-projection";
import type { RoutePriceHistory } from "~/domain/directory/price-history";

export const priceHistoryProjection = {
  key: "price-history:observations",
  locale: "und",
  policyVersion: "published-price-history-v1",
} as const;

export type PriceHistoryProjection = {
  version: number;
  records: RoutePriceHistory[];
  backfill?: { original: PriceHistoryProjection; appliedAt: string; approvedBatchIds: string[] };
};

export const emptyPriceHistoryProjection: PriceHistoryProjection = { version: 0, records: [] };

export type PublishedPriceHistoryBatch = {
  metadata?: { batchId?: string };
  entries: readonly ObservationCandidateEntry[];
  review: { status?: string; publication?: { publishedAt: string } } | null;
  siteSlugAliases?: Readonly<Record<string, string>>;
};

export type PriceHistoryBackfillReport = {
  approvedBatches: number;
  newlyAddedPoints: number;
  routes: number;
  currentPriceMismatches: number;
  version: number;
};

export function applyPriceHistoryBackfill(
  batches: readonly PublishedPriceHistoryBatch[],
  directory: readonly DirectoryProjectionRecord[],
  current: PriceHistoryProjection,
  appliedAt: string,
): { projection: PriceHistoryProjection; report: PriceHistoryBackfillReport } {
  const approved = batches.filter(({ review }) => review?.status === "approved" && review.publication);
  if (current.backfill) return {
    projection: current,
    report: { approvedBatches: approved.length, newlyAddedPoints: 0, routes: current.records.length, currentPriceMismatches: countPriceHistoryMismatches(current, directory), version: current.version },
  };
  const projection = backfillApprovedPriceHistory(approved, directory, current);
  const priorPoints = current.records.reduce((sum, record) => sum + record.series.reduce((seriesSum, series) => seriesSum + series.points.length, 0), 0);
  const nextPoints = projection.records.reduce((sum, record) => sum + record.series.reduce((seriesSum, series) => seriesSum + series.points.length, 0), 0);
  const result = { ...projection, backfill: { original: current, appliedAt, approvedBatchIds: approved.flatMap(({ metadata }) => metadata?.batchId ? [metadata.batchId] : []) } };
  return {
    projection: result,
    report: { approvedBatches: approved.length, newlyAddedPoints: nextPoints - priorPoints, routes: result.records.length, currentPriceMismatches: countPriceHistoryMismatches(result, directory), version: result.version },
  };
}

export function rollbackPriceHistoryBackfill(
  batches: readonly PublishedPriceHistoryBatch[],
  directory: readonly DirectoryProjectionRecord[],
  current: PriceHistoryProjection,
): PriceHistoryProjection {
  if (!current.backfill) return current;
  const { original, approvedBatchIds } = current.backfill;
  const backfilledBatches = new Set(approvedBatchIds);
  const laterPublications = batches.filter(({ metadata, review }) => review?.status === "approved" && review.publication && metadata?.batchId && !backfilledBatches.has(metadata.batchId));
  const restored = backfillApprovedPriceHistory(laterPublications, directory, original);
  const records = new Map(restored.records.map((record) => [`${record.siteSlug}\\0${record.modelKey}\\0${record.routeModelId}`, {
    ...record,
    series: record.series.map((series) => ({ ...series, points: [...series.points] })),
  }]));
  for (const { site } of directory) {
    for (const model of site.models ?? []) {
      if (!model.price) continue;
      const key = `${site.slug}\\0${model.modelKey}\\0${model.routeModelId}`;
      const existing = current.records.find((record) => `${record.siteSlug}\\0${record.modelKey}\\0${record.routeModelId}` === key);
      const livePoints = existing?.series.flatMap((series) => {
        const amount = model.price?.[series.metric];
        const point = series.points.find(({ observedAt }) => observedAt === model.price?.observedAt);
        const cameFromBackfill = batches.some(({ metadata, entries }) =>
          backfilledBatches.has(metadata?.batchId ?? "") && entries.some((entry) =>
            entry.kind === "price" && entry.payload.routeModelId === model.routeModelId &&
            entry.payload.observedAt === point?.observedAt && entry.payload[series.metric] === point?.amount,
          ),
        );
        return point && series.currency === model.price?.currency && series.billingUnit === model.price?.billingUnit &&
          amount === point.amount && series.crossSiteComparable === model.price?.isComparableTokenPrice && !cameFromBackfill
          ? [{ ...series, point }]
          : [];
      }) ?? [];
      if (livePoints.length === 0) continue;
      const record = records.get(key) ?? { siteSlug: site.slug, modelKey: model.modelKey, routeModelId: model.routeModelId, quality: "ok" as const, series: [] };
      for (const candidate of livePoints) {
        const series = record.series.find((item) => item.metric === candidate.metric && item.currency === candidate.currency &&
          item.billingUnit === candidate.billingUnit && item.crossSiteComparable === candidate.crossSiteComparable);
        if (!series) record.series.push({ ...candidate, totalPoints: 1, downsampled: false, points: [candidate.point] });
        else if (!series.points.some(({ observedAt }) => observedAt === candidate.point.observedAt)) {
          series.points.push(candidate.point);
          series.points.sort((left, right) => Date.parse(left.observedAt) - Date.parse(right.observedAt));
          series.totalPoints = series.points.length;
        }
      }
      records.set(key, record);
    }
  }
  return { ...restored, records: [...records.values()], version: current.version + 1 };
}

export function appendPublishedPriceHistory(
  entries: readonly ObservationCandidateEntry[],
  directory: readonly DirectoryProjectionRecord[],
  current: PriceHistoryProjection,
  siteSlugAliases: Readonly<Record<string, string>> = {},
): PriceHistoryProjection {
  let changed = false;
  const routeBySiteAndId = new Map<string, { modelKey: string; routeModelId: string; siteSlug: string }>();
  const siteSlugByKey = new Map(Object.entries(siteSlugAliases));
  for (const { site } of directory) {
    siteSlugByKey.set(site.slug, site.slug);
    for (const model of site.models ?? []) {
      routeBySiteAndId.set(`${site.slug}\0${model.routeModelId}`, {
        siteSlug: site.slug,
        modelKey: model.modelKey,
        routeModelId: model.routeModelId,
      });
    }
  }
  for (const entry of entries) {
    if (entry.kind !== "site") continue;
    let origin: string;
    try {
      origin = new URL(entry.payload.origin).origin;
    } catch {
      continue;
    }
    const site = directory.find(({ site }) => [site.homepageUrl, site.consoleUrl, site.apiBaseUrl].some((url) => {
      try {
        return new URL(url).origin === origin;
      } catch {
        return false;
      }
    }))?.site;
    if (site) siteSlugByKey.set(entry.payload.siteKey, site.slug);
  }
  const records = new Map(current.records.map((record) => [
    `${record.siteSlug}\0${record.modelKey}\0${record.routeModelId}`,
    { ...record, series: record.series.map((series) => ({ ...series, points: [...series.points] })) },
  ]));
  const routes = entries.filter((entry) => entry.kind === "model_route");
  for (const entry of entries) {
    if (entry.kind !== "price") continue;
    const canonicalSiteSlug = siteSlugByKey.get(entry.payload.siteKey);
    const siteRecord = directory.find(({ site }) => site.slug === canonicalSiteSlug);
    const route = routeBySiteAndId.get(`${siteRecord?.site.slug ?? entry.payload.siteKey}\0${entry.payload.routeModelId}`);
    const routeCandidate = routes.find((candidate) => candidate.kind === "model_route" && siteSlugByKey.get(candidate.payload.siteKey) === canonicalSiteSlug && candidate.payload.routeModelId === entry.payload.routeModelId);
    const modelKey = route?.modelKey ?? routeCandidate?.payload.canonicalModelKey;
    const siteSlug = route?.siteSlug ?? siteRecord?.site.slug;
    if (!siteSlug || !modelKey) continue;
    const key = `${siteSlug}\0${modelKey}\0${entry.payload.routeModelId}`;
    const previous = records.get(key) ?? { siteSlug, modelKey, routeModelId: entry.payload.routeModelId, quality: "ok" as const, series: [] };
    const candidate = entry.payload;
    const billingUnit = candidate.billingUnit;
    if (!["per_1m_tokens", "per_request", "ratio_multiplier"].includes(billingUnit)) continue;
    const priceValues = [
      ["inputPer1M", candidate.inputPer1M],
      ["outputPer1M", candidate.outputPer1M],
      ["requestFee", candidate.requestFee],
    ] as const;
    for (const [metric, amount] of priceValues) {
      if (amount === undefined || !Number.isFinite(amount) || amount < 0) continue;
      const sequence = previous.series.find((series) => series.currency === candidate.currency && series.billingUnit === billingUnit && series.metric === metric && series.crossSiteComparable === candidate.isComparableTokenPrice);
      const point = { observedAt: candidate.observedAt, amount, evidenceLevel: candidate.evidenceLevel };
      if (sequence) {
        const existing = sequence.points.find((item) => item.observedAt === point.observedAt);
        if (existing && existing.amount !== amount) {
          if (previous.quality !== "conflict") {
            records.set(key, { ...previous, quality: "conflict" });
            changed = true;
          }
          continue;
        }
        if (!existing) {
          sequence.points.push(point);
          changed = true;
        }
        sequence.points.sort((left, right) => Date.parse(left.observedAt) - Date.parse(right.observedAt));
        sequence.totalPoints = sequence.points.length;
      } else {
        previous.series.push({ currency: candidate.currency, billingUnit: billingUnit as "per_1m_tokens" | "per_request" | "ratio_multiplier", metric, crossSiteComparable: candidate.isComparableTokenPrice, totalPoints: 1, downsampled: false, points: [point] });
        changed = true;
      }
    }
    records.set(key, previous);
  }
  return changed ? { ...current, version: current.version + 1, records: [...records.values()] } : current;
}

export function backfillApprovedPriceHistory(
  batches: readonly PublishedPriceHistoryBatch[],
  directory: readonly DirectoryProjectionRecord[],
  current: PriceHistoryProjection = emptyPriceHistoryProjection,
): PriceHistoryProjection {
  let projection = current;
  for (const batch of [...batches].filter(({ review }) => review?.status === "approved" && review.publication).sort((left, right) => Date.parse(left.review!.publication!.publishedAt) - Date.parse(right.review!.publication!.publishedAt) || (left.metadata?.batchId ?? "").localeCompare(right.metadata?.batchId ?? "")))
    projection = appendPublishedPriceHistory(batch.entries, directory, projection, batch.siteSlugAliases);
  return projection;
}

export function countPriceHistoryMismatches(
  history: PriceHistoryProjection,
  directory: readonly DirectoryProjectionRecord[],
): number {
  let mismatches = 0;
  for (const { site } of directory) {
    for (const model of site.models ?? []) {
      const price = model.price;
      if (!price) continue;
      const metric = price.billingUnit === "per_request" ? "requestFee" : price.inputPer1M !== undefined ? "inputPer1M" : price.outputPer1M !== undefined ? "outputPer1M" : undefined;
      if (!metric) continue;
      const route = history.records.find((record) => record.siteSlug === site.slug && record.modelKey === model.modelKey && record.routeModelId === model.routeModelId);
      const sequence = route?.series.find((series) => series.currency === price.currency && series.billingUnit === price.billingUnit && series.metric === metric && series.crossSiteComparable === price.isComparableTokenPrice);
      const latest = sequence?.points.at(-1);
      const amount = price[metric];
      if (!latest || amount === undefined || latest.observedAt !== price.observedAt || Math.abs(latest.amount - amount) > 1e-9) mismatches++;
    }
  }
  return mismatches;
}
