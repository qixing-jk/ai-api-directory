import { expect, it } from "vitest";
import { modelFilterQuery, siteFilterQuery } from "~/contracts/public/directory-filters";
import { filterDirectorySites, filterModelCatalogItems, sortDirectorySites, sortModelCatalogItems, summarizeDirectoryPrices } from "./model-pricing";

const comparable = {
  billingUnit: "per_1m_tokens", isComparableTokenPrice: true, currency: "USD",
  observedAt: "2026-12-01T00:00:00Z", evidenceLevel: "listed",
} as const;
const referenceAt = "2026-12-02T00:00:00Z";
const price = (inputPer1M: number, currency = "USD", observedAt = comparable.observedAt as string) =>
  summarizeDirectoryPrices([{ ...comparable, inputPer1M, currency, observedAt }], referenceAt);

it("filters the lowest USD starting price with AND capabilities across a site", () => {
  const filters = siteFilterQuery.read(new URLSearchParams("cap=vision,function_calling&price=free"));
  const site = { searchText: "", category: "model_provider", hubSupport: "bookmark_only", capabilities: ["vision", "tools"] };
  const hits = filterDirectorySites([
    { ...site, slug: "unpriced", pricing: summarizeDirectoryPrices([], referenceAt) },
    { ...site, slug: "cny", pricing: price(0, "CNY") },
    { ...site, slug: "vision-only", pricing: price(0), capabilities: ["vision"] },
    { ...site, slug: "free", pricing: price(0) },
  ], filters);
  expect(hits.map(({ slug }) => slug)).toEqual(["free"]);
});

it("sorts sites by current USD, outdated USD, other currencies, reference prices and unpriced", () => {
  const site = { name: "Site", hubSupport: "bookmark_only", verification: "official_docs", updatedAt: "invalid", modelCount: 1, comparableModelCount: 1 } as const;
  const sites = [
    { ...site, slug: "unpriced", pricing: summarizeDirectoryPrices([], referenceAt) },
    { ...site, slug: "reference", pricing: summarizeDirectoryPrices([{ ...comparable, billingUnit: "per_request", requestFee: 1 }], referenceAt) },
    { ...site, slug: "other", pricing: price(0, "CNY") },
    { ...site, slug: "outdated", pricing: price(0, "USD", "2026-08-01") },
    { ...site, slug: "current", pricing: price(2) },
  ];
  expect(sortDirectorySites(sites, "price_asc").map(({ slug }) => slug))
    .toEqual(["current", "outdated", "other", "reference", "unpriced"]);
});

it("filters models by an inclusive minimum context and all selected capabilities", () => {
  const filters = modelFilterQuery.read(new URLSearchParams("cap=vision,tools&ctx=gte_128k&price=budget"));
  const model = { searchText: "", family: "Example", comparableCount: 1, capabilities: ["vision", "tools"], pricing: price(0.5) };
  const hits = filterModelCatalogItems([
    { ...model, modelKey: "2m", contextWindowMax: 2_000_000 },
    { ...model, modelKey: "128k", contextWindowMax: 128_000 },
    { ...model, modelKey: "unknown" },
    { ...model, modelKey: "single", contextWindowMax: 1_000_000, capabilities: ["tools"] },
    { ...model, modelKey: "cny", contextWindowMax: 128_000, pricing: price(0, "CNY") },
  ], filters);
  expect(hits.map(({ modelKey }) => modelKey)).toEqual(["2m", "128k"]);
});

it("matches price tiers against outdated comparable USD prices", () => {
  const filters = modelFilterQuery.read(new URLSearchParams("price=budget"));
  const outdated = {
    modelKey: "outdated",
    searchText: "outdated",
    family: "Example",
    capabilities: [],
    comparableCount: 1,
    pricing: price(0.4, "USD", "2026-08-01"),
  };
  expect(filterModelCatalogItems([outdated], filters)).toEqual([outdated]);
});

it.each([
  { tier: "free", expected: ["free"] },
  { tier: "budget", expected: ["free", "mixed", "mixed-freshness", "budget-limit"] },
  { tier: "standard", expected: ["standard-limit"] },
  { tier: "premium", expected: ["premium"] },
])("filters sites and models by their lowest comparable USD input in the $tier tier", ({ tier, expected }) => {
  const filters = new URLSearchParams({ price: tier });
  const rows = [
    { key: "free", pricing: price(0) },
    { key: "mixed", pricing: summarizeDirectoryPrices([
      { ...comparable, inputPer1M: 5 },
      { ...comparable, inputPer1M: 0.15 },
    ], referenceAt) },
    { key: "mixed-freshness", pricing: summarizeDirectoryPrices([
      { ...comparable, inputPer1M: 3 },
      { ...comparable, inputPer1M: 0.4, observedAt: "2026-08-01T00:00:00Z" },
    ], referenceAt) },
    { key: "budget-limit", pricing: price(0.5) },
    { key: "standard-limit", pricing: price(2) },
    { key: "premium", pricing: price(2.01) },
    { key: "other-currency", pricing: price(0, "CNY") },
    { key: "output-only", pricing: summarizeDirectoryPrices([{ ...comparable, outputPer1M: 0 }], referenceAt) },
  ];
  const sites = rows.map((row) => ({
    ...row, searchText: "", category: "model_provider", hubSupport: "bookmark_only", capabilities: [],
  }));
  const models = rows.map((row) => ({
    ...row, searchText: "", family: "Example", capabilities: [], comparableCount: 1,
  }));
  expect(filterDirectorySites(sites, siteFilterQuery.read(filters)).map(({ key }) => key)).toEqual(expected);
  expect(filterModelCatalogItems(models, modelFilterQuery.read(filters)).map(({ key }) => key)).toEqual(expected);
});

it("ranks a mixed-age model by its lowest current USD offer, ahead of stale and other currencies", () => {
  const model = { displayName: "Example", siteCount: 1, comparableCount: 1 };
  const mixed = summarizeDirectoryPrices([
    { ...comparable, inputPer1M: 0, observedAt: "2026-08-01" },
    { ...comparable, inputPer1M: 5 },
    { ...comparable, inputPer1M: 0.25, currency: "CNY" },
    { ...comparable, inputPer1M: 0.5, currency: "CNY" },
  ], referenceAt);
  expect(mixed.lowestComparableInput).toMatchObject({ amount: 5, currency: "USD", age: "fresh" });
  const sorted = sortModelCatalogItems([
    { ...model, modelKey: "other", pricing: price(0, "CNY") },
    { ...model, modelKey: "mixed", pricing: mixed },
    { ...model, modelKey: "stale", pricing: price(0, "USD", "2026-08-01") },
    { ...model, modelKey: "current", pricing: price(1) },
  ], "input_asc");
  expect(sorted.map(({ modelKey }) => modelKey)).toEqual(["current", "mixed", "stale", "other"]);
});
