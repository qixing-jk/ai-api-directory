import type { PublicDirectorySiteDto } from "~/contracts/public/directory";

export type ModelOfferViewModel = {
  site: PublicDirectorySiteDto;
  model: NonNullable<PublicDirectorySiteDto["models"]>[number];
  comparable: boolean;
  age: "fresh" | "aging" | "outdated";
  priceHistory?: import("~/domain/directory/price-history").PriceHistoryResult;
};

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
