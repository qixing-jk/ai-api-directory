import type { PublicDirectoryModelDto } from "~/contracts/public/directory";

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
}>(items: T[], sortMode: ModelCatalogSortMode): T[] {
  return [...items].sort((left, right) => {
    let order = 0;
    if (sortMode === "input_asc") {
      order = compareNumber(left.lowestInput?.amount, right.lowestInput?.amount) ||
        compareNumber(left.lowestOutput?.amount, right.lowestOutput?.amount);
    }
    if (sortMode === "context_desc") order = (right.contextWindow ?? -Infinity) - (left.contextWindow ?? -Infinity);
    if (sortMode === "observed_desc") order = compareObservedDesc(left.latestObservedAt ?? "", right.latestObservedAt ?? "");
    if (sortMode === "sites_desc") order = right.siteCount - left.siteCount || right.comparableCount - left.comparableCount;
    return order || left.displayName.localeCompare(right.displayName) || left.modelKey.localeCompare(right.modelKey);
  });
}
