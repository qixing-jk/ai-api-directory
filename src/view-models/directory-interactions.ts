import {
  filterDirectorySites,
  filterModelCatalogItems,
  type ModelOfferSortMode,
  sortDirectorySites,
  sortModelCatalogItems,
} from "~/domain/directory/model-pricing";
import {
  priceHistoryChange,
  type PriceHistoryResult,
  type PriceHistoryWindow,
} from "~/domain/directory/price-history";

export const directoryBrowserRules = {
  filter: filterDirectorySites,
  sort: sortDirectorySites,
};

export const modelCatalogBrowserRules = {
  filter: filterModelCatalogItems,
  sort: sortModelCatalogItems,
};

export function priceHistoryPointChange(previous: number, latest: number) {
  return priceHistoryChange(previous, latest);
}

export type { ModelOfferSortMode, PriceHistoryResult };
export type { PriceHistoryWindow };
