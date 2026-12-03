import { normalizeCapabilities } from "~/contracts/public/directory-filters";
import { isDirectlyComparableOffer, classifyObservationFreshness, selectPrimaryCurrency, sortComparableOffers, sortReferenceOffers, summarizeDirectoryPrices, type ModelOfferSortMode } from "~/domain/directory/model-pricing";
import { loadPublicDirectory } from "./published-source";
import type { ModelCatalogItemViewModel, ModelOfferViewModel, ModelComparisonViewModel } from "~/view-models/models";
import { buildPriceHistory, type PriceHistoryMetric, type PriceHistoryWindow, type RoutePriceHistory } from "~/domain/directory/price-history";
import { readPublishedObservationPriceHistory } from "~/server/observations/runtime-store";

export async function readModelCatalog(): Promise<{ items: ModelCatalogItemViewModel[]; generatedAt: string }> {
  const { directory } = await loadPublicDirectory();
  const grouped = new Map<string, ModelOfferViewModel[]>();
  for (const site of directory.sites) {
    for (const model of site.models ?? []) {
      const offers = grouped.get(model.modelKey) ?? [];
      offers.push({ site, model, comparable: isDirectlyComparableOffer(model.price), age: model.price ? classifyObservationFreshness(model.price.observedAt, directory.generatedAt) : "fresh" });
      grouped.set(model.modelKey, offers);
    }
  }
  const items = [...grouped.entries()].map(([modelKey, offers]) => {
    const first = offers.find(({ site }) => site.siteCategory === "model_provider")?.model ?? offers[0]!.model;
    const comparableOffers = offers.filter((offer) => offer.comparable);
    const currencies = [...new Set(comparableOffers.map((offer) => offer.model.price!.currency))];
    const currency = selectPrimaryCurrency(comparableOffers.map((offer) => offer.model.price!.currency));
    const comparable = offers.filter((offer) => offer.comparable && offer.model.price!.currency === currency);
    const pricing = summarizeDirectoryPrices(offers.flatMap(({ model }) => model.price ? [model.price] : []), directory.generatedAt);
    const contexts = offers.flatMap(({ model }) => model.contextWindow ? [model.contextWindow] : []);
    const inputs = comparable.flatMap(({ model }) => model.price?.inputPer1M === undefined ? [] : [model.price.inputPer1M]);
    const outputs = comparable.flatMap(({ model }) => model.price?.outputPer1M === undefined ? [] : [model.price.outputPer1M]);
    let latestObservedAt: string | undefined;
    let latestObservedTime = -Infinity;
    for (const { model } of offers) {
      const observedAt = model.price?.observedAt;
      if (!observedAt) continue;
      const observedTime = Date.parse(observedAt);
      if (observedTime > latestObservedTime) {
        latestObservedAt = observedAt;
        latestObservedTime = observedTime;
      }
    }
    const priced = offers.flatMap(({ model }) => (model.price ? [model.price] : []));
    const reason = comparableOffers.length > 0
      ? undefined
      : priced.some((price) => price.billingUnit === "per_request")
        ? "per_request" as const
        : priced.some((price) => price.billingUnit !== "per_1m_tokens" || !price.isComparableTokenPrice)
          ? "non_standard" as const
          : "no_public_price" as const;
    const catalogOffers = offers.map(({ site, model, comparable, age }) => ({
      siteSlug: site.slug,
      siteName: site.name,
      category: site.siteCategory,
      routeModelId: model.routeModelId,
      currency: model.price?.currency,
      inputPer1M: model.price?.inputPer1M,
      outputPer1M: model.price?.outputPer1M,
      observedAt: model.price?.observedAt,
      comparable,
      age,
    }));
    return {
      modelKey, displayName: first.displayName, family: first.family,
      capabilities: [...new Set(offers.flatMap(({ model }) => model.capabilities))],
      siteCount: new Set(offers.map(({ site }) => site.slug)).size,
      comparableCount: comparable.length,
      routeCount: offers.length,
      extraCurrencies: currencies.filter((value) => value !== currency),
      contextWindowMin: contexts.length ? Math.min(...contexts) : undefined,
      contextWindowMax: contexts.length ? Math.max(...contexts) : undefined,
      inputRange: inputs.length && currency ? { min: Math.min(...inputs), max: Math.max(...inputs), currency } : undefined,
      outputRange: outputs.length && currency ? { min: Math.min(...outputs), max: Math.max(...outputs), currency } : undefined,
      lowestInput: pricing.lowestComparableInput,
      lowestOutput: outputs.length && currency ? { amount: Math.min(...outputs), currency } : undefined,
      contextWindow: Math.max(...offers.flatMap(({ model }) => model.contextWindow ? [model.contextWindow] : [0])) || undefined,
      latestObservedAt,
      pricing,
      offers: catalogOffers,
      reason,
      searchText: `${first.displayName} ${modelKey} ${first.family} ${offers.map(({ site, model }) => `${site.name} ${model.routeModelId}`).join(" ")}`.toLowerCase(),
    } satisfies ModelCatalogItemViewModel;
  }).sort((a, b) => b.siteCount - a.siteCount || b.comparableCount - a.comparableCount || a.displayName.localeCompare(b.displayName));
  return { items, generatedAt: directory.generatedAt };
}

export async function readModelComparison(modelKey: string, sortMode: ModelOfferSortMode = "input_asc", window: PriceHistoryWindow = "90d"): Promise<ModelComparisonViewModel | null> {
  const [{ directory }, history] = await Promise.all([loadPublicDirectory(), readPublishedObservationPriceHistory()]);
  const ranges: PriceHistoryWindow[] = ["30d", "90d", "all"];
  const offers = directory.sites.flatMap((site) => (site.models ?? []).filter((model) => model.modelKey === modelKey).map((model) => ({
    site, model, comparable: isDirectlyComparableOffer(model.price),
    age: model.price ? classifyObservationFreshness(model.price.observedAt, directory.generatedAt) : "fresh" as const,
    priceHistory: historyFor(history, model, site.slug, window, directory.generatedAt),
    priceHistoryByRange: Object.fromEntries(
      ranges.map((range) => [
        range,
        historyFor(history, model, site.slug, range, directory.generatedAt),
      ]),
    ) as Record<PriceHistoryWindow, ReturnType<typeof historyFor>>,
  })));
  const allComparable = offers.filter((offer) => offer.comparable);
  const primaryCurrency = selectPrimaryCurrency(allComparable.map((offer) => offer.model.price!.currency));
  const currencyKeys = [...new Set(allComparable.map((offer) => offer.model.price!.currency))]
    .sort((left, right) => Number(right === primaryCurrency) - Number(left === primaryCurrency) || left.localeCompare(right));
  const comparableOffers = currencyKeys.flatMap((currency) => sortComparableOffers(
    allComparable.filter((offer) => offer.model.price?.currency === currency),
    sortMode,
  ));
  const sortRanks = new Map<string, { input: number; output: number; blended: number; observed: number }>();
  for (const currency of currencyKeys) {
    const group = allComparable.filter((offer) => offer.model.price?.currency === currency);
    const modes: Record<keyof { input: number; output: number; blended: number; observed: number }, ModelOfferSortMode> = {
      input: "input_asc",
      output: "output_asc",
      blended: "blended_asc",
      observed: "observed_desc",
    };
    for (const [rankKey, mode] of Object.entries(modes) as [
      "input" | "output" | "blended" | "observed",
      ModelOfferSortMode,
    ][]) {
      sortComparableOffers(group, mode).forEach((offer, index) => {
        const key = `${offer.site.slug}:${offer.model.routeModelId}`;
        const ranks = sortRanks.get(key) ?? { input: 0, output: 0, blended: 0, observed: 0 };
        ranks[rankKey] = index;
        sortRanks.set(key, ranks);
      });
    }
  }
  const offersWithRanks = offers.map((offer) =>
    offer.comparable
      ? {
          ...offer,
          sortRanks: sortRanks.get(`${offer.site.slug}:${offer.model.routeModelId}`),
        }
      : offer,
  );
  const referenceOffers = sortReferenceOffers(offersWithRanks.filter((offer) => !offer.comparable));
  if (offers.length === 0) return null;
  const currencies = [...new Set(allComparable.map((offer) => offer.model.price!.currency))].map((currency) => {
    const currencyOffers = allComparable.filter((offer) => offer.model.price?.currency === currency);
    const inputs = currencyOffers.flatMap(({ model }) => model.price?.inputPer1M === undefined ? [] : [model.price.inputPer1M]);
    const outputs = currencyOffers.flatMap(({ model }) => model.price?.outputPer1M === undefined ? [] : [model.price.outputPer1M]);
    return {
      currency,
      offerCount: currencyOffers.length,
      siteCount: new Set(currencyOffers.map(({ site }) => site.slug)).size,
      lowestInput: inputs.length ? Math.min(...inputs) : undefined,
      lowestOutput: outputs.length ? Math.min(...outputs) : undefined,
      latestObservedAt: currencyOffers.map(({ model }) => model.price!.observedAt).sort().at(-1),
    };
  }).sort((left, right) => Number(right.currency === primaryCurrency) - Number(left.currency === primaryCurrency) || left.currency.localeCompare(right.currency));
  const rankedOffers = new Map(
    offersWithRanks.map((offer) => [
      `${offer.site.slug}:${offer.model.routeModelId}`,
      offer,
    ]),
  );
  const rankedComparable = comparableOffers.map(
    (offer) => rankedOffers.get(`${offer.site.slug}:${offer.model.routeModelId}`)!,
  );
  const contexts = offers.flatMap(({ model }) => model.contextWindow ? [model.contextWindow] : []);
  return {
    offers: [...rankedComparable, ...referenceOffers],
    comparableOffers: rankedComparable,
    referenceOffers,
    currencies,
    primaryCurrency,
    siteCount: new Set(offers.map(({ site }) => site.slug)).size,
    contextWindowMin: contexts.length ? Math.min(...contexts) : undefined,
    contextWindowMax: contexts.length ? Math.max(...contexts) : undefined,
    capabilities: normalizeCapabilities(offers.flatMap(({ model }) => model.capabilities)),
    generatedAt: directory.generatedAt,
  };
}

function historyFor(history: readonly RoutePriceHistory[], model: NonNullable<import("~/contracts/public/directory").PublicDirectorySiteDto["models"]>[number], siteSlug: string, window: PriceHistoryWindow, referenceAt: string) {
  const route = history.find((record) => record.siteSlug === siteSlug && record.modelKey === model.modelKey && record.routeModelId === model.routeModelId);
  const observations = (route?.series ?? []).flatMap((series) => series.points.map((point) => ({ currency: series.currency, billingUnit: series.billingUnit, isComparableTokenPrice: series.crossSiteComparable, observedAt: point.observedAt, evidenceLevel: point.evidenceLevel, [series.metric]: point.amount })));
  if (route?.quality === "conflict") return { status: "conflict" as const, points: [], hasTrend: false, currencyChanged: false, unitChanged: false, stale: "fresh" as const };
  const primary = buildPriceHistory(observations, model.price, window, referenceAt);
  const relatedMetrics = [...new Set((route?.series ?? []).map(({ metric }) => metric))]
    .filter((metric) => metric !== primary.metric)
    .map((metric) => buildPriceHistory(observations, model.price, window, referenceAt, metric as PriceHistoryMetric))
    .filter(({ points }) => points.length > 0)
    .map(({ status, metric, points, direction, delta, percentChange }) => ({ status, metric, points, direction, delta, percentChange }));
  return relatedMetrics.length ? { ...primary, relatedMetrics } : primary;
}
