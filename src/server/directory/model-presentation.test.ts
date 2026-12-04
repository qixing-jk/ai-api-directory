import { expect, it, vi } from "vitest";
import type { PublicDirectoryModelDto, PublicDirectorySiteDto } from "~/contracts/public/directory";
import type { RoutePriceHistory } from "~/domain/directory/price-history";
import { readPublishedObservationPriceHistory } from "~/server/observations/runtime-store";
import { loadPublicDirectory } from "~/server/directory/published-source";
import type { PublicDirectoryExportDto } from "~/contracts/public/directory";
import { curatedDirectoryRecords } from "./curated";
import { readModelCatalog, readModelComparison } from "./model-presentation";

vi.mock("server-only", () => ({}));
vi.mock("~/server/observations/runtime-store", () => ({
  readPublishedObservationPriceHistory: vi.fn(),
}));
vi.mock("~/server/directory/published-source", () => ({
  loadPublicDirectory: vi.fn(),
}));

const generatedAt = "2026-12-04T00:00:00.000Z";
const baseSite = curatedDirectoryRecords.find(({ site }) => site.slug === "openai")!.site;

function makeModel(
  modelKey: string,
  routeModelId: string,
  price?: PublicDirectoryModelDto["price"],
  contextWindow?: number,
): PublicDirectoryModelDto {
  return {
    modelKey,
    routeModelId,
    displayName: modelKey === "shared-model" ? "Shared Model" : modelKey,
    family: "Example family",
    capabilities: ["text"],
    ...(price ? { price } : {}),
    ...(contextWindow ? { contextWindow } : {}),
  };
}

function makeSite(
  slug: string,
  models: PublicDirectoryModelDto[],
  siteCategory: PublicDirectorySiteDto["siteCategory"] = "inference_platform",
): PublicDirectorySiteDto {
  return {
    ...baseSite,
    slug,
    name: slug,
    siteCategory,
    models,
  };
}

function setDirectory(sites: PublicDirectorySiteDto[]) {
  const directory: PublicDirectoryExportDto = {
    schemaVersion: "1",
    generatedAt,
    sites,
  };
  vi.mocked(loadPublicDirectory).mockResolvedValue({ directory, sources: new Map() });
}

it("uses the latest observation across all published offers for each catalog entry", async () => {
  const latest = "2026-12-01T20:00:00-05:00";
  setDirectory([makeSite("openai", [
    makeModel("example-model", "per-token", {
      currency: "USD", billingUnit: "per_1m_tokens", inputPer1M: 1,
      isComparableTokenPrice: true, observedAt: "2026-12-02T00:00:00.000Z", evidenceLevel: "listed",
    }),
    makeModel("example-model", "per-request", {
      currency: "CAD", billingUnit: "per_request", requestFee: 1,
      isComparableTokenPrice: false, observedAt: latest, evidenceLevel: "listed",
    }),
    makeModel("unpriced-model", "unpriced"),
  ])]);

  const { items } = await readModelCatalog();
  expect(items).toHaveLength(2);
  expect(items.find(({ modelKey }) => modelKey === "example-model")?.latestObservedAt).toBe(latest);
  expect(items.find(({ modelKey }) => modelKey === "unpriced-model")?.latestObservedAt).toBeUndefined();
});

it("groups catalog offers and explains unpriced or incomparable models", async () => {
  setDirectory([
    makeSite("openai", [
      makeModel("shared-model", "provider", {
        currency: "USD", billingUnit: "per_1m_tokens", inputPer1M: 2,
        isComparableTokenPrice: true, observedAt: generatedAt, evidenceLevel: "listed",
      }, 128000),
      makeModel("request-model", "request", {
        currency: "USD", billingUnit: "per_request", requestFee: 0.5,
        isComparableTokenPrice: false, observedAt: generatedAt, evidenceLevel: "listed",
      }),
      makeModel("unpriced-model", "unpriced"),
    ], "model_provider"),
    makeSite("groq", [
      makeModel("shared-model", "inference", {
        currency: "CAD", billingUnit: "per_1m_tokens", outputPer1M: 4,
        isComparableTokenPrice: true, observedAt: "2026-12-03T00:00:00.000Z", evidenceLevel: "listed",
      }, 64000),
      makeModel("special-model", "special", {
        currency: "USD", billingUnit: "ratio_multiplier", isComparableTokenPrice: false,
        observedAt: generatedAt, evidenceLevel: "listed",
      }),
    ]),
  ]);

  const { items, generatedAt: resultGeneratedAt } = await readModelCatalog();
  const shared = items.find(({ modelKey }) => modelKey === "shared-model")!;
  expect(resultGeneratedAt).toBe(generatedAt);
  expect(shared.displayName).toBe("Shared Model");
  expect(shared.siteCount).toBe(2);
  expect(shared.routeCount).toBe(2);
  expect(shared.extraCurrencies).toEqual(["CAD"]);
  expect(shared.contextWindowMin).toBe(64000);
  expect(shared.contextWindowMax).toBe(128000);
  expect(shared.inputRange).toEqual({ min: 2, max: 2, currency: "USD" });
  expect(shared.outputRange).toBeUndefined();
  expect(shared.offers.map(({ comparable }) => comparable)).toEqual([true, true]);
  expect(items.find(({ modelKey }) => modelKey === "request-model")?.reason).toBe("per_request");
  expect(items.find(({ modelKey }) => modelKey === "special-model")?.reason).toBe("non_standard");
  expect(items.find(({ modelKey }) => modelKey === "unpriced-model")?.reason).toBe("no_public_price");
});

it("builds comparison ranks, currency groups, reference offers, and range-specific histories", async () => {
  const openaiPrice: NonNullable<PublicDirectoryModelDto["price"]> = {
    currency: "USD", billingUnit: "per_1m_tokens", inputPer1M: 1, outputPer1M: 3,
    isComparableTokenPrice: true, observedAt: generatedAt, evidenceLevel: "listed",
  };
  const cadPrice: NonNullable<PublicDirectoryModelDto["price"]> = {
    currency: "CAD", billingUnit: "per_1m_tokens", inputPer1M: 2,
    isComparableTokenPrice: true, observedAt: generatedAt, evidenceLevel: "listed",
  };
  const requestPrice: NonNullable<PublicDirectoryModelDto["price"]> = {
    currency: "USD", billingUnit: "per_request", requestFee: 1,
    isComparableTokenPrice: false, observedAt: generatedAt, evidenceLevel: "listed",
  };
  setDirectory([
    makeSite("openai", [makeModel("shared-model", "usd", openaiPrice, 128000)], "model_provider"),
    makeSite("groq", [makeModel("shared-model", "cad", cadPrice, 64000)]),
    makeSite("siliconflow", [makeModel("shared-model", "request", requestPrice)]),
  ]);
  const history: RoutePriceHistory[] = [{
    siteSlug: "openai", modelKey: "shared-model", routeModelId: "usd", quality: "ok",
    series: [{
      currency: "USD", billingUnit: "per_1m_tokens", metric: "inputPer1M",
      crossSiteComparable: true, totalPoints: 1, downsampled: false,
      points: [{ observedAt: generatedAt, amount: 1, evidenceLevel: "listed" }],
    }],
  }];
  vi.mocked(readPublishedObservationPriceHistory).mockResolvedValue(history);

  expect(await readModelComparison("missing-model")).toBeNull();
  const comparison = await readModelComparison("shared-model", "observed_desc", "30d");
  expect(comparison).not.toBeNull();
  expect(comparison!.currencies.map(({ currency }) => currency)).toEqual(["USD", "CAD"]);
  expect(comparison!.primaryCurrency).toBe("USD");
  expect(comparison!.siteCount).toBe(3);
  expect(comparison!.contextWindowMin).toBe(64000);
  expect(comparison!.contextWindowMax).toBe(128000);
  expect(comparison!.comparableOffers).toHaveLength(2);
  expect(comparison!.referenceOffers).toHaveLength(1);
  expect(comparison!.offers.find(({ site }) => site.slug === "openai")?.priceHistory?.status).toBe("single");
  expect(comparison!.offers.find(({ site }) => site.slug === "openai")?.priceHistoryByRange?.all.status).toBe("single");
  expect(comparison!.offers.find(({ site }) => site.slug === "groq")?.priceHistory?.status).toBe("unavailable");
  expect(comparison!.capabilities).toEqual(["text"]);
});
