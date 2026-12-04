import type { PublicDirectoryModelDto } from "~/contracts/public/directory";
import type { ModelDirectoryFilters, PriceTier } from "~/contracts/public/directory-filters";
import { normalizeCapabilities } from "~/contracts/public/directory-filters";

export type DirectoryPriceSummary = {
  lowestComparableInput?: { amount: number; currency: string; age: "fresh" | "aging" | "outdated"; observedAt: string };
  currentUsdInput?: number;
  outdatedUsdInput?: number;
  lowestComparableUsdInput?: number;
  otherCurrencyInput?: number;
  hasComparableUsdFree: boolean;
  hasComparablePrice: boolean;
  hasReferencePrice: boolean;
};

type DirectoryPriceObservation = Pick<NonNullable<PublicDirectoryModelDto["price"]>,
  "billingUnit" | "isComparableTokenPrice" | "inputPer1M" | "outputPer1M" | "currency" | "observedAt" |
  "requestFee" | "minimumRecharge" | "cacheReadPer1M" | "cacheWritePer1M">;

export function summarizeDirectoryPrices(prices: readonly DirectoryPriceObservation[], referenceAt: string): DirectoryPriceSummary {
  const comparable = prices.filter((price) => isDirectlyComparableOffer(price));
  const usd = comparable.filter((price) => price.currency === "USD" && price.inputPer1M !== undefined)
    .map((price) => ({ ...price, age: classifyObservationFreshness(price.observedAt, referenceAt) }));
  const freshUsd = usd.filter((price) => price.age !== "outdated").sort((a, b) => a.inputPer1M! - b.inputPer1M! || a.observedAt.localeCompare(b.observedAt))[0];
  const staleUsd = usd.filter((price) => price.age === "outdated").sort((a, b) => a.inputPer1M! - b.inputPer1M! || a.observedAt.localeCompare(b.observedAt))[0];
  const other = comparable.filter((price) => price.currency !== "USD" && price.inputPer1M !== undefined).sort((a, b) => a.currency.localeCompare(b.currency) || a.inputPer1M! - b.inputPer1M!)[0];
  const lowest = freshUsd ?? staleUsd ?? other;
  return {
    lowestComparableInput: lowest ? { amount: lowest.inputPer1M!, currency: lowest.currency, age: lowest.age ?? "fresh", observedAt: lowest.observedAt } : undefined,
    currentUsdInput: freshUsd?.inputPer1M,
    outdatedUsdInput: freshUsd ? undefined : staleUsd?.inputPer1M,
    lowestComparableUsdInput: freshUsd && staleUsd
      ? Math.min(freshUsd.inputPer1M!, staleUsd.inputPer1M!)
      : (freshUsd ?? staleUsd)?.inputPer1M,
    otherCurrencyInput: freshUsd || staleUsd ? undefined : other?.inputPer1M,
    hasComparableUsdFree: usd.some((price) => price.inputPer1M === 0),
    hasComparablePrice: comparable.length > 0,
    hasReferencePrice: prices.some((price) => !isDirectlyComparableOffer(price) && [price.inputPer1M, price.outputPer1M, price.requestFee, price.minimumRecharge, price.cacheReadPer1M, price.cacheWritePer1M].some((value) => value !== undefined)),
  };
}

function matchesPriceTier(tier: PriceTier, pricing: DirectoryPriceSummary) {
  if (!tier) return true;
  if (tier === "free") return pricing.hasComparableUsdFree;
  const amount = pricing.lowestComparableUsdInput;
  if (amount === undefined) return false;
  if (tier === "budget") return amount >= 0 && amount <= 0.5;
  if (tier === "standard") return amount > 0.5 && amount <= 2;
  return amount > 2;
}

export function filterModelCatalogItems<T extends { searchText: string; family: string; capabilities: string[]; comparableCount: number; contextWindowMax?: number; pricing: DirectoryPriceSummary }>(items: readonly T[], filters: ModelDirectoryFilters): T[] {
  const capabilities = normalizeCapabilities(filters.cap);
  return items.filter((item) => {
    const q = filters.q.toLowerCase();
    if (q && !item.searchText.includes(q)) return false;
    if (filters.family && item.family !== filters.family) return false;
    if (!capabilities.every((capability) => normalizeCapabilities(item.capabilities).includes(capability))) return false;
    if (filters.comparable && item.comparableCount === 0) return false;
    if (!matchesPriceTier(filters.price, item.pricing)) return false;
    const context = item.contextWindowMax;
    if (filters.ctx && context === undefined) return false;
    if (filters.ctx === "lt_32k" && context! >= 32_000) return false;
    if (filters.ctx === "gte_32k" && context! < 32_000) return false;
    if (filters.ctx === "gte_128k" && context! < 128_000) return false;
    if (filters.ctx === "gte_1m" && context! < 1_000_000) return false;
    return true;
  });
}

export type DirectorySortMode = "recommended" | "updated_desc" | "price_asc" | "models_desc" | "hub_desc";
const hubRank: Record<string, number> = { full_account: 3, managed_site: 2, bookmark_only: 1, unknown: 0 };
const verificationRank: Record<string, number> = { connectivity_tested: 2, official_docs: 1, unverified: 0 };
function dateRank(value: string) { const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed : -Infinity; }

export function filterDirectorySites<T extends { searchText: string; category: string; hubSupport: string; capabilities: string[]; pricing: DirectoryPriceSummary }>(sites: readonly T[], filters: import("~/contracts/public/directory-filters").SiteDirectoryFilters): T[] {
  const capabilities = normalizeCapabilities(filters.cap);
  return sites.filter((site) => (!filters.q || site.searchText.includes(filters.q.toLowerCase())) &&
    (!filters.type || site.category === filters.type) && (!filters.hub || site.hubSupport === filters.hub) &&
    matchesPriceTier(filters.price, site.pricing) && capabilities.every((capability) => normalizeCapabilities(site.capabilities).includes(capability)));
}

export function sortDirectorySites<T extends { slug: string; name: string; hubSupport: string; verification: string; updatedAt: string; modelCount: number; comparableModelCount: number; pricing: DirectoryPriceSummary }>(sites: readonly T[], mode: DirectorySortMode): T[] {
  return [...sites].sort((left, right) => {
    let order = 0;
    if (mode === "recommended") order = (hubRank[right.hubSupport] ?? 0) - (hubRank[left.hubSupport] ?? 0) ||
      (verificationRank[right.verification] ?? 0) - (verificationRank[left.verification] ?? 0) || Number(right.modelCount > 0) - Number(left.modelCount > 0);
    if (mode === "hub_desc") order = (hubRank[right.hubSupport] ?? 0) - (hubRank[left.hubSupport] ?? 0) ||
      (verificationRank[right.verification] ?? 0) - (verificationRank[left.verification] ?? 0) || right.modelCount - left.modelCount;
    if (mode === "updated_desc") order = dateRank(right.updatedAt) - dateRank(left.updatedAt) || (verificationRank[right.verification] ?? 0) - (verificationRank[left.verification] ?? 0);
    if (mode === "models_desc") order = right.modelCount - left.modelCount || right.comparableModelCount - left.comparableModelCount || dateRank(right.updatedAt) - dateRank(left.updatedAt);
    if (mode === "price_asc") {
      const rank = (item: T) => item.pricing.currentUsdInput !== undefined ? 0 : item.pricing.outdatedUsdInput !== undefined ? 1 : item.pricing.otherCurrencyInput !== undefined ? 2 : item.pricing.hasReferencePrice ? 3 : 4;
      order = rank(left) - rank(right);
      if (!order) order = compareNumber(left.pricing.currentUsdInput ?? left.pricing.outdatedUsdInput ?? left.pricing.otherCurrencyInput, right.pricing.currentUsdInput ?? right.pricing.outdatedUsdInput ?? right.pricing.otherCurrencyInput) || right.modelCount - left.modelCount;
    }
    if (mode === "updated_desc" || mode === "recommended") order ||= dateRank(right.updatedAt) - dateRank(left.updatedAt);
    return order || left.name.localeCompare(right.name) || left.slug.localeCompare(right.slug);
  });
}

export function isValidObservationDate(observedAt: string): boolean {
  return Number.isFinite(Date.parse(observedAt));
}

export function isDirectlyComparableOffer(
  price: Pick<NonNullable<PublicDirectoryModelDto["price"]>, "billingUnit" | "isComparableTokenPrice" | "inputPer1M" | "outputPer1M"> | undefined,
): boolean {
  return price?.billingUnit === "per_1m_tokens" && price.isComparableTokenPrice &&
    (price.inputPer1M !== undefined || price.outputPer1M !== undefined);
}

export function classifyObservationFreshness(
  observedAt: string,
  referenceAt: string,
): "fresh" | "aging" | "outdated" {
  const elapsed = Date.parse(referenceAt) - Date.parse(observedAt);
  if (!Number.isFinite(elapsed)) return "fresh";
  const ageDays = Math.max(0, elapsed / 86_400_000);
  if (ageDays > 90) return "outdated";
  if (ageDays > 30) return "aging";
  return "fresh";
}

export function selectPrimaryCurrency(currencies: string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const currency of currencies) counts.set(currency, (counts.get(currency) ?? 0) + 1);
  return [...counts].sort(([left, leftCount], [right, rightCount]) =>
    rightCount - leftCount || Number(right === "USD") - Number(left === "USD") || left.localeCompare(right),
  )[0]?.[0];
}

export type ModelOfferSortMode = "input_asc" | "output_asc" | "blended_asc" | "observed_desc";

const evidenceRank: Record<string, number> = { claimed: 1, listed: 2, observed: 3, tested: 4, manually_confirmed: 5 };

function compareNumber(left: number | undefined, right: number | undefined): number {
  return (left ?? Number.POSITIVE_INFINITY) - (right ?? Number.POSITIVE_INFINITY);
}

function compareObservedDesc(left: string, right: string): number {
  const leftTime = Date.parse(left);
  const rightTime = Date.parse(right);
  return (Number.isFinite(rightTime) ? rightTime : Number.NEGATIVE_INFINITY) -
    (Number.isFinite(leftTime) ? leftTime : Number.NEGATIVE_INFINITY);
}

export function sortComparableOffers<T extends {
  site: { slug: string };
  model: { routeModelId: string; price?: { inputPer1M?: number; outputPer1M?: number; observedAt: string; evidenceLevel?: string } };
}>(offers: T[], sortMode: ModelOfferSortMode): T[] {
  return [...offers].sort((left, right) => {
    const leftPrice = left.model.price;
    const rightPrice = right.model.price;
    let order = 0;
    if (sortMode === "observed_desc") {
      return compareObservedDesc(leftPrice?.observedAt ?? "", rightPrice?.observedAt ?? "") ||
        compareNumber(leftPrice?.inputPer1M, rightPrice?.inputPer1M) ||
        left.site.slug.localeCompare(right.site.slug);
    }
    if (sortMode === "blended_asc") {
      const leftComplete = leftPrice?.inputPer1M !== undefined && leftPrice.outputPer1M !== undefined;
      const rightComplete = rightPrice?.inputPer1M !== undefined && rightPrice.outputPer1M !== undefined;
      order = Number(rightComplete) - Number(leftComplete);
      if (!order && leftComplete && rightComplete) {
        order = compareNumber((leftPrice!.inputPer1M! * 3 + leftPrice!.outputPer1M!) / 4, (rightPrice!.inputPer1M! * 3 + rightPrice!.outputPer1M!) / 4);
      }
      if (!order && !leftComplete && !rightComplete) {
        order = compareNumber(leftPrice?.inputPer1M ?? leftPrice?.outputPer1M, rightPrice?.inputPer1M ?? rightPrice?.outputPer1M);
      }
    } else {
      const primaryLeft = sortMode === "input_asc" ? leftPrice?.inputPer1M : leftPrice?.outputPer1M;
      const primaryRight = sortMode === "input_asc" ? rightPrice?.inputPer1M : rightPrice?.outputPer1M;
      const secondaryLeft = sortMode === "input_asc" ? leftPrice?.outputPer1M : leftPrice?.inputPer1M;
      const secondaryRight = sortMode === "input_asc" ? rightPrice?.outputPer1M : rightPrice?.inputPer1M;
      order = compareNumber(primaryLeft, primaryRight) || compareNumber(secondaryLeft, secondaryRight);
    }
    return order || compareObservedDesc(leftPrice?.observedAt ?? "", rightPrice?.observedAt ?? "") ||
      (evidenceRank[rightPrice?.evidenceLevel ?? ""] ?? 0) - (evidenceRank[leftPrice?.evidenceLevel ?? ""] ?? 0) ||
      left.site.slug.localeCompare(right.site.slug) || left.model.routeModelId.localeCompare(right.model.routeModelId);
  });
}

export function sortReferenceOffers<T extends {
  site: { slug: string };
  model: { routeModelId: string; price?: { inputPer1M?: number; outputPer1M?: number; requestFee?: number; minimumRecharge?: number; cacheReadPer1M?: number; cacheWritePer1M?: number; observedAt: string } };
}>(offers: T[]): T[] {
  const hasPrice = (offer: T) => {
    const price = offer.model.price;
    return price !== undefined && [price.inputPer1M, price.outputPer1M, price.requestFee, price.minimumRecharge, price.cacheReadPer1M, price.cacheWritePer1M].some((amount) => amount !== undefined);
  };
  return [...offers].sort((left, right) => Number(hasPrice(right)) - Number(hasPrice(left)) ||
    compareObservedDesc(left.model.price?.observedAt ?? "", right.model.price?.observedAt ?? "") ||
    left.site.slug.localeCompare(right.site.slug) || left.model.routeModelId.localeCompare(right.model.routeModelId));
}

export type ModelCatalogSortMode = "sites_desc" | "input_asc" | "context_desc" | "observed_desc";

export function parseModelCatalogSortMode(value: string | string[] | undefined): ModelCatalogSortMode {
  return value === "input_asc" || value === "context_desc" || value === "observed_desc" ? value : "sites_desc";
}

export function sortModelCatalogItems<T extends {
  modelKey: string; displayName: string; siteCount: number; comparableCount: number;
  lowestInput?: { amount: number }; lowestOutput?: { amount: number };
  contextWindow?: number; latestObservedAt?: string;
  pricing?: DirectoryPriceSummary;
}>(items: T[], sortMode: ModelCatalogSortMode): T[] {
  return [...items].sort((left, right) => {
    let order = 0;
    if (sortMode === "input_asc") {
      const rank = (item: T) => item.pricing?.currentUsdInput !== undefined ? 0 : item.pricing?.outdatedUsdInput !== undefined ? 1 :
        item.pricing?.otherCurrencyInput !== undefined ? 2 : item.lowestInput ? 3 : 4;
      order = rank(left) - rank(right) ||
        compareNumber(left.pricing?.currentUsdInput ?? left.pricing?.outdatedUsdInput ?? left.pricing?.otherCurrencyInput ?? left.lowestInput?.amount,
          right.pricing?.currentUsdInput ?? right.pricing?.outdatedUsdInput ?? right.pricing?.otherCurrencyInput ?? right.lowestInput?.amount) ||
        compareNumber(left.lowestOutput?.amount, right.lowestOutput?.amount);
    }
    if (sortMode === "context_desc") order = (right.contextWindow ?? -Infinity) - (left.contextWindow ?? -Infinity);
    if (sortMode === "observed_desc") order = compareObservedDesc(left.latestObservedAt ?? "", right.latestObservedAt ?? "");
    if (sortMode === "sites_desc") order = right.siteCount - left.siteCount || right.comparableCount - left.comparableCount;
    return order || left.displayName.localeCompare(right.displayName) || left.modelKey.localeCompare(right.modelKey);
  });
}
