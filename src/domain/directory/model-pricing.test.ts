import { describe, expect, it } from "vitest";
import { classifyObservationFreshness, isDirectlyComparableOffer, isValidObservationDate, parseModelCatalogSortMode, selectPrimaryCurrency, sortComparableOffers, sortModelCatalogItems, sortReferenceOffers } from "./model-pricing";

describe("model pricing rules", () => {
  it("only treats explicitly comparable per-million token prices as comparable", () => {
    expect(isDirectlyComparableOffer({ billingUnit: "per_1m_tokens", isComparableTokenPrice: true })).toBe(false);
    expect(isDirectlyComparableOffer({ billingUnit: "per_request", isComparableTokenPrice: true })).toBe(false);
    expect(isDirectlyComparableOffer({ billingUnit: "per_1m_tokens", isComparableTokenPrice: false })).toBe(false);
    expect(isDirectlyComparableOffer({ billingUnit: "per_1m_tokens", isComparableTokenPrice: true, inputPer1M: 0 })).toBe(true);
    expect(isDirectlyComparableOffer({ billingUnit: "per_1m_tokens", isComparableTokenPrice: true, outputPer1M: 0 })).toBe(true);
  });

  it("classifies freshness relative to the generated directory timestamp", () => {
    expect(classifyObservationFreshness("2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z")).toBe("fresh");
    expect(classifyObservationFreshness("2026-10-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z")).toBe("aging");
    expect(classifyObservationFreshness("2026-08-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z")).toBe("outdated");
    expect(classifyObservationFreshness("invalid", "2026-12-02T00:00:00.000Z")).toBe("fresh");
  });

  it("validates observation timestamps before display formatting", () => {
    expect(isValidObservationDate("2026-12-01T00:00:00.000Z")).toBe(true);
    expect(isValidObservationDate("not-a-date")).toBe(false);
  });

  it("selects the most represented currency and prefers USD on ties", () => {
    expect(selectPrimaryCurrency(["CNY", "USD", "CNY"])).toBe("CNY");
    expect(selectPrimaryCurrency(["CNY", "USD"])).toBe("USD");
    expect(selectPrimaryCurrency([])).toBeUndefined();
  });

  it("sorts offers by input, output, blended price, or observation date with stable ties", () => {
    const offers = [
      { site: { slug: "b" }, model: { routeModelId: "b-route", price: { inputPer1M: 2, outputPer1M: 1, observedAt: "2026-12-01" } } },
      { site: { slug: "a" }, model: { routeModelId: "a-route", price: { inputPer1M: 1, outputPer1M: 8, observedAt: "2026-11-01" } } },
    ];
    expect(sortComparableOffers(offers, "input_asc").map(({ site }) => site.slug)).toEqual(["a", "b"]);
    expect(sortComparableOffers(offers, "output_asc").map(({ site }) => site.slug)).toEqual(["b", "a"]);
    expect(sortComparableOffers(offers, "blended_asc").map(({ site }) => site.slug)).toEqual(["b", "a"]);
    expect(sortComparableOffers(offers, "observed_desc").map(({ site }) => site.slug)).toEqual(["b", "a"]);
  });

  it("applies the specified offer tie-breakers and ranks partial blended prices after full prices", () => {
    const offers = [
      { site: { slug: "z" }, model: { routeModelId: "z", price: { inputPer1M: 1, outputPer1M: 2, observedAt: "2026-11-01", evidenceLevel: "listed" } } },
      { site: { slug: "b" }, model: { routeModelId: "b", price: { inputPer1M: 1, outputPer1M: 2, observedAt: "2026-12-01", evidenceLevel: "tested" } } },
      { site: { slug: "a" }, model: { routeModelId: "a", price: { inputPer1M: 1, outputPer1M: 2, observedAt: "2026-12-01", evidenceLevel: "manually_confirmed" } } },
      { site: { slug: "c" }, model: { routeModelId: "c", price: { inputPer1M: 1, observedAt: "2026-12-02", evidenceLevel: "claimed" } } },
    ];
    expect(sortComparableOffers(offers, "input_asc").map(({ site }) => site.slug)).toEqual(["a", "b", "z", "c"]);
    expect(sortComparableOffers(offers, "blended_asc").map(({ site }) => site.slug)).toEqual(["a", "b", "z", "c"]);
  });

  it("sorts offers by recency, then input price, then site slug for tied observations", () => {
    const tied = { inputPer1M: 2, observedAt: "2026-12-01", evidenceLevel: "listed" };
    const offers = [
      { site: { slug: "zulu" }, model: { routeModelId: "zulu", price: { ...tied, evidenceLevel: "tested" } } },
      { site: { slug: "alpha" }, model: { routeModelId: "alpha-second", price: tied } },
      { site: { slug: "alpha" }, model: { routeModelId: "alpha", price: tied } },
      { site: { slug: "recent" }, model: { routeModelId: "recent", price: { ...tied, inputPer1M: 3, observedAt: "2026-12-02" } } },
      { site: { slug: "cheaper" }, model: { routeModelId: "cheaper", price: { ...tied, inputPer1M: 1 } } },
      { site: { slug: "old" }, model: { routeModelId: "old", price: { ...tied, inputPer1M: 0, observedAt: "2026-11-01" } } },
    ];
    expect(sortComparableOffers(offers, "observed_desc").map(({ model }) => model.routeModelId))
      .toEqual(["recent", "cheaper", "alpha-second", "alpha", "zulu", "old"]);
  });

  it("parses catalog sort safely and orders catalog items deterministically", () => {
    expect(parseModelCatalogSortMode("input_asc")).toBe("input_asc");
    expect(parseModelCatalogSortMode("invalid")).toBe("sites_desc");
    const items = [
      { modelKey: "b", displayName: "B", siteCount: 1, comparableCount: 1, lowestInput: { amount: 0.4, currency: "USD" }, lowestOutput: { amount: 2, currency: "USD" }, contextWindow: 100, latestObservedAt: "2026-12-01" },
      { modelKey: "a", displayName: "A", siteCount: 2, comparableCount: 1, lowestInput: { amount: 0.2, currency: "USD" }, lowestOutput: { amount: 3, currency: "USD" }, contextWindow: 200, latestObservedAt: "2026-11-01" },
    ];
    expect(sortModelCatalogItems(items, "input_asc").map(({ modelKey }) => modelKey)).toEqual(["a", "b"]);
    expect(sortModelCatalogItems(items, "sites_desc").map(({ modelKey }) => modelKey)).toEqual(["a", "b"]);
  });

  it("breaks catalog input price ties by output price, display name, and model key", () => {
    const counts = { siteCount: 1, comparableCount: 1 };
    const tiedInput = { ...counts, lowestInput: { amount: 2 } };
    const items = [
      { ...tiedInput, modelKey: "higher-output", displayName: "A", lowestOutput: { amount: 4 } },
      { ...tiedInput, modelKey: "missing-output", displayName: "A" },
      { ...tiedInput, modelKey: "same-name-b", displayName: "B", lowestOutput: { amount: 1 } },
      { ...tiedInput, modelKey: "same-name-a", displayName: "B", lowestOutput: { amount: 1 } },
      { ...tiedInput, modelKey: "later-name", displayName: "C", lowestOutput: { amount: 1 } },
      { ...counts, modelKey: "lower-input", displayName: "Z", lowestInput: { amount: 1 }, lowestOutput: { amount: 5 } },
      { ...counts, modelKey: "unpriced", displayName: "A" },
    ];
    expect(sortModelCatalogItems(items, "input_asc").map(({ modelKey }) => modelKey))
      .toEqual(["lower-input", "same-name-a", "same-name-b", "later-name", "higher-output", "missing-output", "unpriced"]);
  });

  it("sorts known catalog context windows largest first and leaves unknown windows last", () => {
    const counts = { siteCount: 1, comparableCount: 1 };
    const items = [
      { ...counts, modelKey: "unknown-b", displayName: "B" },
      { ...counts, modelKey: "small", displayName: "C", contextWindow: 32_768 },
      { ...counts, modelKey: "large", displayName: "D", contextWindow: 1_000_000 },
      { ...counts, modelKey: "unknown-a", displayName: "A" },
    ];
    expect(sortModelCatalogItems(items, "context_desc").map(({ modelKey }) => modelKey))
      .toEqual(["large", "small", "unknown-a", "unknown-b"]);
  });

  it("sorts catalog observations newest first and leaves missing or invalid dates last", () => {
    const counts = { siteCount: 1, comparableCount: 1 };
    const items = [
      { ...counts, modelKey: "invalid", displayName: "B", latestObservedAt: "yesterday" },
      { ...counts, modelKey: "older", displayName: "C", latestObservedAt: "2026-12-02T00:00:00.000Z" },
      { ...counts, modelKey: "newer", displayName: "D", latestObservedAt: "2026-12-01T20:00:00-05:00" },
      { ...counts, modelKey: "missing", displayName: "A" },
    ];
    expect(sortModelCatalogItems(items, "observed_desc").map(({ modelKey }) => modelKey))
      .toEqual(["newer", "older", "missing", "invalid"]);
  });

  it("orders reference offers with priced rows and recent observations first", () => {
    const offers = [
      { site: { slug: "a" }, model: { routeModelId: "free", price: undefined } },
      { site: { slug: "b" }, model: { routeModelId: "old", price: { requestFee: 1, observedAt: "2026-11-01" } } },
      { site: { slug: "a" }, model: { routeModelId: "recent", price: { requestFee: 1, observedAt: "2026-12-01" } } },
    ];
    expect(sortReferenceOffers(offers).map(({ model }) => model.routeModelId)).toEqual(["recent", "old", "free"]);
  });
});
