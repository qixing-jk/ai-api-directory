import type { PublicDirectorySiteDto } from "~/contracts/public/directory";

export type ModelOfferSortRanks = {
  input: number;
  output: number;
  blended: number;
  observed: number;
};

export type ModelOfferViewModel = {
  site: PublicDirectorySiteDto;
  model: NonNullable<PublicDirectorySiteDto["models"]>[number];
  comparable: boolean;
  age: "fresh" | "aging" | "outdated";
  priceHistory?: import("~/domain/directory/price-history").PriceHistoryResult;
  priceHistoryByRange?: Record<
    "30d" | "90d" | "all",
    import("~/domain/directory/price-history").PriceHistoryResult
  >;
  sortRanks?: ModelOfferSortRanks;
};

export type ModelCatalogOfferViewModel = {
  siteSlug: string;
  siteName: string;
  category: string;
  routeModelId: string;
  currency?: string;
  inputPer1M?: number;
  outputPer1M?: number;
  observedAt?: string;
  comparable: boolean;
  age: "fresh" | "aging" | "outdated";
};

export type ModelCatalogReason =
  | "per_request"
  | "non_standard"
  | "no_public_price";

export type ModelCatalogItemViewModel = {
  modelKey: string;
  displayName: string;
  family: string;
  capabilities: string[];
  siteCount: number;
  comparableCount: number;
  routeCount: number;
  extraCurrencies: string[];
  contextWindowMin?: number;
  contextWindowMax?: number;
  inputRange?: { min: number; max: number; currency: string };
  outputRange?: { min: number; max: number; currency: string };
  lowestInput?: { amount: number; currency: string; age?: "fresh" | "aging" | "outdated" };
  lowestOutput?: { amount: number; currency: string };
  contextWindow?: number;
  latestObservedAt?: string;
  searchText: string;
  pricing: import("~/domain/directory/model-pricing").DirectoryPriceSummary;
  offers: ModelCatalogOfferViewModel[];
  reason?: ModelCatalogReason;
};

export type ModelComparisonCurrencyViewModel = {
  currency: string;
  offerCount: number;
  siteCount: number;
  lowestInput?: number;
  lowestOutput?: number;
  latestObservedAt?: string;
};

export type ModelComparisonViewModel = {
  offers: ModelOfferViewModel[];
  comparableOffers: ModelOfferViewModel[];
  referenceOffers: ModelOfferViewModel[];
  currencies: ModelComparisonCurrencyViewModel[];
  primaryCurrency?: string;
  siteCount: number;
  contextWindowMin?: number;
  contextWindowMax?: number;
  capabilities: string[];
  generatedAt: string;
};
