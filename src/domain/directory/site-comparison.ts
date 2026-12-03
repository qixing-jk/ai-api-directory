import type { PublicDirectoryModelDto } from "~/contracts/public/directory";
import {
  classifyObservationFreshness,
  isDirectlyComparableOffer,
  selectPrimaryCurrency,
  summarizeDirectoryPrices,
} from "./model-pricing";

export type SitePricingRange = {
  currency: string;
  min: number;
  max: number;
};

export type SitePricingSummary = {
  primaryCurrency?: string;
  inputRange?: SitePricingRange;
  outputRange?: SitePricingRange;
  lowestInput?: {
    amount: number;
    currency: string;
    age: "fresh" | "aging" | "outdated";
    observedAt: string;
  };
  extraCurrencies: { currency: string; offerCount: number }[];
  comparableOfferCount: number;
  hasReferencePriceOnly: boolean;
  hasAnyPrice: boolean;
  latestObservedAt?: string;
};

type ModelPrice = NonNullable<PublicDirectoryModelDto["price"]>;

export function latestObservation(timestamps: Iterable<string | undefined>) {
  let latest: string | undefined;
  let latestTime = -Infinity;
  for (const timestamp of timestamps) {
    if (timestamp === undefined) continue;
    const time = Date.parse(timestamp);
    if (time > latestTime) {
      latest = timestamp;
      latestTime = time;
    }
  }
  return latest;
}

const priceAmountKeys = [
  "inputPer1M",
  "outputPer1M",
  "cacheReadPer1M",
  "cacheWritePer1M",
  "requestFee",
  "minimumRecharge",
] as const;

function range(currency: string | undefined, values: number[]): SitePricingRange | undefined {
  if (!currency || values.length === 0) return undefined;
  return { currency, min: Math.min(...values), max: Math.max(...values) };
}

function hasAnyAmount(price: ModelPrice) {
  return priceAmountKeys.some((key) => price[key] !== undefined);
}

export function summarizeSitePricing(
  models: readonly PublicDirectoryModelDto[],
  referenceAt: string,
): SitePricingSummary {
  const prices = models.flatMap((model) => (model.price ? [model.price] : []));
  const comparable = prices.filter((price) => isDirectlyComparableOffer(price));
  const primaryCurrency = selectPrimaryCurrency(comparable.map((price) => price.currency));
  const primary = comparable.filter((price) => price.currency === primaryCurrency);
  const pricing = summarizeDirectoryPrices(prices, referenceAt);
  const extraCounts = new Map<string, number>();
  for (const price of comparable) {
    if (price.currency === primaryCurrency) continue;
    extraCounts.set(price.currency, (extraCounts.get(price.currency) ?? 0) + 1);
  }
  return {
    primaryCurrency,
    inputRange: range(
      primaryCurrency,
      primary.flatMap((price) =>
        price.inputPer1M === undefined ? [] : [price.inputPer1M],
      ),
    ),
    outputRange: range(
      primaryCurrency,
      primary.flatMap((price) =>
        price.outputPer1M === undefined ? [] : [price.outputPer1M],
      ),
    ),
    lowestInput: pricing.lowestComparableInput,
    extraCurrencies: [...extraCounts]
      .map(([currency, offerCount]) => ({ currency, offerCount }))
      .sort((left, right) => left.currency.localeCompare(right.currency)),
    comparableOfferCount: comparable.length,
    hasReferencePriceOnly: comparable.length === 0 && pricing.hasReferencePrice,
    hasAnyPrice: prices.some((price) => hasAnyAmount(price)),
    latestObservedAt: latestObservation(prices.map((price) => price.observedAt)),
  };
}

export type ComparisonSiteInput = {
  slug: string;
  siteCategory?: string;
  models?: readonly PublicDirectoryModelDto[];
};

export type ModelCoverageCellStatus =
  | "none"
  | "comparable"
  | "nonComparable"
  | "unpriced";

export type ModelCoverageCell = {
  offered: boolean;
  status: ModelCoverageCellStatus;
  currency?: string;
  inputPer1M?: number;
  outputPer1M?: number;
  requestFee?: number;
  minimumRecharge?: number;
  billingUnit?: ModelPrice["billingUnit"];
  observedAt?: string;
  freshness?: "fresh" | "aging" | "outdated";
  routeCount: number;
  lowest?: "lowest" | "lowestStale" | "lowestRecent";
};

export type ModelCoverageRow = {
  modelKey: string;
  displayName: string;
  family: string;
  coveredSiteCount: number;
  cells: ModelCoverageCell[];
};

export type ModelCoverage = {
  rows: ModelCoverageRow[];
  currencies: string[];
  totalModels: number;
  sharedModels: number;
  uniqueModels: number;
};

function comparableValue(price: ModelPrice): number {
  return price.inputPer1M ?? price.outputPer1M ?? Number.POSITIVE_INFINITY;
}

function chooseComparableRoute(routes: readonly PublicDirectoryModelDto[]) {
  return [...routes]
    .filter((route) => isDirectlyComparableOffer(route.price))
    .sort((left, right) => {
      const value = comparableValue(left.price!) - comparableValue(right.price!);
      if (value !== 0) return value;
      return (left.price!.observedAt ?? "").localeCompare(right.price!.observedAt ?? "") ||
        left.routeModelId.localeCompare(right.routeModelId);
    })[0];
}

function isNonComparablePrice(price: ModelPrice) {
  return (
    (!price.isComparableTokenPrice || price.billingUnit !== "per_1m_tokens") &&
    hasAnyAmount(price)
  );
}

function nonComparableAmount(price: ModelPrice) {
  return (
    price.requestFee ??
    price.inputPer1M ??
    price.outputPer1M ??
    price.minimumRecharge
  );
}

function chooseNonComparableRoute(routes: readonly PublicDirectoryModelDto[]) {
  return [...routes]
    .filter((route) => route.price !== undefined && isNonComparablePrice(route.price))
    .sort((left, right) =>
      (nonComparableAmount(right.price!) ?? 0) - (nonComparableAmount(left.price!) ?? 0) ||
      left.routeModelId.localeCompare(right.routeModelId),
    )[0];
}

function cellForModel(
  routes: readonly PublicDirectoryModelDto[],
  referenceAt: string,
): ModelCoverageCell {
  if (routes.length === 0) {
    return { offered: false, status: "none", routeCount: 0 };
  }
  const routeCount = routes.length;
  const comparable = chooseComparableRoute(routes);
  if (comparable?.price) {
    const price = comparable.price;
    return {
      offered: true,
      status: "comparable",
      currency: price.currency,
      inputPer1M: price.inputPer1M,
      outputPer1M: price.outputPer1M,
      observedAt: price.observedAt,
      freshness: classifyObservationFreshness(price.observedAt, referenceAt),
      routeCount,
    };
  }
  const nonComparable = chooseNonComparableRoute(routes);
  if (nonComparable?.price) {
    const price = nonComparable.price;
    return {
      offered: true,
      status: "nonComparable",
      currency: price.currency,
      requestFee: price.requestFee,
      minimumRecharge: price.minimumRecharge,
      inputPer1M: price.inputPer1M,
      outputPer1M: price.outputPer1M,
      billingUnit: price.billingUnit,
      observedAt: price.observedAt,
      freshness: classifyObservationFreshness(price.observedAt, referenceAt),
      routeCount,
    };
  }
  const priced = routes.find((route) => route.price !== undefined);
  return {
    offered: true,
    status: "unpriced",
    currency: priced?.price?.currency,
    observedAt: priced?.price?.observedAt,
    freshness: priced?.price
      ? classifyObservationFreshness(priced.price.observedAt, referenceAt)
      : undefined,
    routeCount,
  };
}

function applyLowestLabels(cells: ModelCoverageCell[]) {
  const byCurrency = new Map<string, ModelCoverageCell[]>();
  for (const cell of cells) {
    if (cell.status !== "comparable" || !cell.currency) continue;
    const group = byCurrency.get(cell.currency) ?? [];
    group.push(cell);
    byCurrency.set(cell.currency, group);
  }
  for (const group of byCurrency.values()) {
    if (group.length < 2) continue;
    const values = group.map((cell) => cell.inputPer1M ?? cell.outputPer1M ?? Number.POSITIVE_INFINITY);
    const minimum = Math.min(...values);
    if (!Number.isFinite(minimum)) continue;
    const minima = group.filter(
      (cell) => (cell.inputPer1M ?? cell.outputPer1M) === minimum,
    );
    for (const cell of minima) {
      cell.lowest = cell.freshness === "fresh" ? "lowest" : "lowestStale";
    }
    const fresh = group.filter((cell) => cell.freshness === "fresh");
    if (fresh.length === 0 || minima.some((cell) => cell.freshness === "fresh")) continue;
    const freshMinimum = Math.min(
      ...fresh.map((cell) => cell.inputPer1M ?? cell.outputPer1M ?? Number.POSITIVE_INFINITY),
    );
    for (const cell of fresh) {
      if ((cell.inputPer1M ?? cell.outputPer1M) === freshMinimum) {
        cell.lowest = "lowestRecent";
      }
    }
  }
}

function countCurrencies(cells: ModelCoverageCell[]) {
  const counts = new Map<string, number>();
  for (const cell of cells) {
    if (cell.status !== "comparable" || !cell.currency) continue;
    counts.set(cell.currency, (counts.get(cell.currency) ?? 0) + 1);
  }
  return counts;
}

export function buildModelCoverage(
  sites: readonly ComparisonSiteInput[],
  referenceAt: string,
): ModelCoverage {
  const keys = new Map<
    string,
    { displayName: string; family: string; providerName?: { displayName: string; family: string } }
  >();
  for (const site of sites) {
    for (const model of site.models ?? []) {
      const existing = keys.get(model.modelKey) ?? {
        displayName: model.displayName,
        family: model.family,
      };
      if (site.siteCategory === "model_provider") {
        existing.providerName = { displayName: model.displayName, family: model.family };
      }
      keys.set(model.modelKey, existing);
    }
  }
  const currencyCounts = countCurrencies(
    sites.flatMap((site) => {
      const grouped = new Map<string, PublicDirectoryModelDto[]>();
      for (const model of site.models ?? []) {
        grouped.set(model.modelKey, [...(grouped.get(model.modelKey) ?? []), model]);
      }
      return [...grouped.entries()].map(([modelKey, routes]) => {
        const cell = cellForModel(routes, referenceAt);
        return { ...cell, modelKey };
      });
    }),
  );
  const siteCounts = new Map<string, number>();
  for (const site of sites) {
    for (const modelKey of new Set((site.models ?? []).map((model) => model.modelKey))) {
      siteCounts.set(modelKey, (siteCounts.get(modelKey) ?? 0) + 1);
    }
  }
  const rows: ModelCoverageRow[] = [...keys.entries()].map(([modelKey, names]) => {
    const preferred = names.providerName ?? names;
    const cells = sites.map((site) =>
      cellForModel(
        (site.models ?? []).filter((model) => model.modelKey === modelKey),
        referenceAt,
      ),
    );
    applyLowestLabels(cells);
    return {
      modelKey,
      displayName: preferred.displayName,
      family: preferred.family,
      coveredSiteCount: siteCounts.get(modelKey) ?? 0,
      cells,
    };
  });
  rows.sort(
    (left, right) =>
      right.coveredSiteCount - left.coveredSiteCount ||
      left.displayName.localeCompare(right.displayName) ||
      left.modelKey.localeCompare(right.modelKey),
  );
  const sharedModels = rows.filter(
    (row) => row.coveredSiteCount === sites.length && sites.length > 0,
  ).length;
  return {
    rows,
    currencies: [...currencyCounts]
      .sort(
        ([leftCurrency, leftCount], [rightCurrency, rightCount]) =>
          rightCount - leftCount ||
          Number(rightCurrency === "USD") - Number(leftCurrency === "USD") ||
          leftCurrency.localeCompare(rightCurrency),
      )
      .map(([currency]) => currency),
    totalModels: rows.length,
    sharedModels,
    uniqueModels: rows.filter((row) => row.coveredSiteCount === 1).length,
  };
}
