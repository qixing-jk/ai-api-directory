import { describe, expect, it } from "vitest";
import type { PublicDirectoryModelDto } from "~/contracts/public/directory";
import { buildModelCoverage, summarizeSitePricing } from "./site-comparison";

type Price = NonNullable<PublicDirectoryModelDto["price"]>;

const referenceAt = "2026-12-03T00:00:00.000Z";

function price(overrides: Partial<Price> = {}): Price {
  return {
    currency: "USD",
    billingUnit: "per_1m_tokens",
    inputPer1M: 1,
    outputPer1M: 2,
    isComparableTokenPrice: true,
    observedAt: "2026-12-01T00:00:00.000Z",
    evidenceLevel: "listed",
    ...overrides,
  };
}

function model(
  modelKey: string,
  modelPrice?: Price,
  overrides: Partial<PublicDirectoryModelDto> = {},
): PublicDirectoryModelDto {
  return {
    modelKey,
    displayName: modelKey.toUpperCase(),
    family: "Family",
    routeModelId: `${modelKey}-route`,
    capabilities: ["text"],
    price: modelPrice,
    ...overrides,
  };
}

describe("summarizeSitePricing", () => {
  it("orders observations by instant across timezone offsets", () => {
    const summary = summarizeSitePricing(
      [
        model("utc", price({ observedAt: "2026-12-01T22:00:00Z" })),
        model("offset", price({ observedAt: "2026-12-02T00:30:00+04:00" })),
      ],
      referenceAt,
    );
    expect(summary.latestObservedAt).toBe("2026-12-01T22:00:00Z");
  });

  it("aggregates ranges only inside the primary comparable currency", () => {
    const summary = summarizeSitePricing(
      [
        model("a", price({ inputPer1M: 0.4, outputPer1M: 1.6 })),
        model("b", price({ inputPer1M: 0.8, outputPer1M: 2.4 })),
        model("c", price({ currency: "CNY", inputPer1M: 2.8, outputPer1M: 9.6 })),
      ],
      referenceAt,
    );
    expect(summary.primaryCurrency).toBe("USD");
    expect(summary.inputRange).toEqual({ currency: "USD", min: 0.4, max: 0.8 });
    expect(summary.outputRange).toEqual({ currency: "USD", min: 1.6, max: 2.4 });
    expect(summary.extraCurrencies).toEqual([{ currency: "CNY", offerCount: 1 }]);
    expect(summary.comparableOfferCount).toBe(3);
    expect(summary.hasAnyPrice).toBe(true);
    expect(summary.hasReferencePriceOnly).toBe(false);
  });

  it("reuses the directory's USD-first lowest comparable input", () => {
    const summary = summarizeSitePricing(
      [
        model("a", price({ currency: "CNY", inputPer1M: 1.05 })),
        model("b", price({ currency: "CNY", inputPer1M: 1.5 })),
        model("c", price({ inputPer1M: 0.15 })),
      ],
      referenceAt,
    );
    expect(summary.primaryCurrency).toBe("CNY");
    expect(summary.lowestInput).toMatchObject({
      amount: 0.15,
      currency: "USD",
      age: "fresh",
    });
  });

  it("keeps non-comparable prices out of ranges and the lowest input", () => {
    const summary = summarizeSitePricing(
      [
        model("request", price({
          billingUnit: "per_request",
          inputPer1M: undefined,
          outputPer1M: undefined,
          requestFee: 0.04,
          isComparableTokenPrice: false,
        })),
        model("ratio", price({
          billingUnit: "ratio_multiplier",
          inputPer1M: 0.9,
          outputPer1M: undefined,
          isComparableTokenPrice: false,
        })),
      ],
      referenceAt,
    );
    expect(summary.comparableOfferCount).toBe(0);
    expect(summary.inputRange).toBeUndefined();
    expect(summary.lowestInput).toBeUndefined();
    expect(summary.hasReferencePriceOnly).toBe(true);
    expect(summary.hasAnyPrice).toBe(true);
  });

  it("does not let a missing input end distort the input range", () => {
    const summary = summarizeSitePricing(
      [
        model("a", price({ inputPer1M: 3, outputPer1M: 6 })),
        model("b", price({ inputPer1M: undefined, outputPer1M: 1 })),
      ],
      referenceAt,
    );
    expect(summary.inputRange).toEqual({ currency: "USD", min: 3, max: 3 });
    expect(summary.outputRange).toEqual({ currency: "USD", min: 1, max: 6 });
  });

  it("reports observed freshness and the latest observation", () => {
    const summary = summarizeSitePricing(
      [
        model("stale", price({
          inputPer1M: 0.5,
          observedAt: "2026-08-01T00:00:00.000Z",
        })),
      ],
      referenceAt,
    );
    expect(summary.lowestInput?.age).toBe("outdated");
    expect(summary.latestObservedAt).toBe("2026-08-01T00:00:00.000Z");
  });

  it("returns an empty summary without models", () => {
    const summary = summarizeSitePricing([], referenceAt);
    expect(summary.primaryCurrency).toBeUndefined();
    expect(summary.inputRange).toBeUndefined();
    expect(summary.comparableOfferCount).toBe(0);
    expect(summary.hasAnyPrice).toBe(false);
    expect(summary.latestObservedAt).toBeUndefined();
  });
});

describe("buildModelCoverage", () => {
  const sites = (...entries: Array<[string, PublicDirectoryModelDto[]]>) =>
    entries.map(([slug, models]) => ({ slug, models }));

  it("marks a same-model same-currency minimum across two sites", () => {
    const coverage = buildModelCoverage(
      sites(
        ["a", [model("gpt", price({ inputPer1M: 1, outputPer1M: 2 }))]],
        ["b", [model("gpt", price({ inputPer1M: 0.8, outputPer1M: 1.6 }))]],
      ),
      referenceAt,
    );
    expect(coverage.totalModels).toBe(1);
    expect(coverage.sharedModels).toBe(1);
    expect(coverage.uniqueModels).toBe(0);
    expect(coverage.rows[0]!.cells[0]!.lowest).toBeUndefined();
    expect(coverage.rows[0]!.cells[1]!.lowest).toBe("lowest");
    expect(coverage.rows[0]!.coveredSiteCount).toBe(2);
  });

  it("never marks a lowest price across currencies", () => {
    const coverage = buildModelCoverage(
      sites(
        ["a", [model("gpt", price({ currency: "USD", inputPer1M: 1 }))]],
        ["b", [model("gpt", price({ currency: "CNY", inputPer1M: 8 }))]],
      ),
      referenceAt,
    );
    expect(coverage.currencies).toEqual(["USD", "CNY"]);
    expect(coverage.rows[0]!.cells.every((cell) => cell.lowest === undefined)).toBe(true);
  });

  it("requires at least two sites before declaring a lowest price", () => {
    const coverage = buildModelCoverage(
      sites(["a", [model("gpt", price({ inputPer1M: 1 }))]], ["b", []]),
      referenceAt,
    );
    expect(coverage.rows[0]!.cells[0]!.lowest).toBeUndefined();
    expect(coverage.sharedModels).toBe(0);
    expect(coverage.uniqueModels).toBe(1);
  });

  it("keeps offered, unpriced, and non-comparable states distinct", () => {
    const coverage = buildModelCoverage(
      sites(
        [
          "a",
          [
            model("gpt", price({ inputPer1M: 1 })),
            model("request", price({
              billingUnit: "per_request",
              inputPer1M: undefined,
              outputPer1M: undefined,
              requestFee: 0.04,
              isComparableTokenPrice: false,
            })),
            model("empty", price({
              inputPer1M: undefined,
              outputPer1M: undefined,
            })),
          ],
        ],
        ["b", []],
      ),
      referenceAt,
    );
    const byKey = new Map(coverage.rows.map((row) => [row.modelKey, row]));
    expect(byKey.get("gpt")!.cells[0]!.status).toBe("comparable");
    expect(byKey.get("gpt")!.cells[1]!.status).toBe("none");
    expect(byKey.get("request")!.cells[0]!.status).toBe("nonComparable");
    expect(byKey.get("request")!.cells[0]!.billingUnit).toBe("per_request");
    expect(byKey.get("request")!.cells[0]!.requestFee).toBe(0.04);
    expect(byKey.get("empty")!.cells[0]!.status).toBe("unpriced");
  });

  it("aggregates routes per site and uses the cheapest route", () => {
    const coverage = buildModelCoverage(
      sites(
        [
          "a",
          [
            model("gpt", price({ inputPer1M: 1, outputPer1M: 2 })),
            model("gpt", price({ inputPer1M: 0.6, outputPer1M: 1.2 }), {
              routeModelId: "gpt-cheap",
            }),
          ],
        ],
        ["b", [model("gpt", price({ inputPer1M: 0.9 }))]],
      ),
      referenceAt,
    );
    const cell = coverage.rows[0]!.cells[0]!;
    expect(cell.routeCount).toBe(2);
    expect(cell.inputPer1M).toBe(0.6);
    expect(cell.lowest).toBe("lowest");
  });

  it("labels stale minima and still marks the cheapest fresh offer", () => {
    const coverage = buildModelCoverage(
      sites(
        [
          "a",
          [model("gpt", price({ inputPer1M: 1, observedAt: "2026-08-01T00:00:00.000Z" }))],
        ],
        [
          "b",
          [model("gpt", price({ inputPer1M: 2, observedAt: "2026-12-01T00:00:00.000Z" }))],
        ],
      ),
      referenceAt,
    );
    expect(coverage.rows[0]!.cells[0]!.lowest).toBe("lowestStale");
    expect(coverage.rows[0]!.cells[1]!.lowest).toBe("lowestRecent");
    expect(coverage.rows[0]!.cells[0]!.freshness).toBe("outdated");
  });

  it("sorts rows by coverage, display name, and key", () => {
    const coverage = buildModelCoverage(
      sites(
        ["a", [model("zebra", price()), model("beta", price(), { displayName: "Beta" })]],
        ["b", [model("beta", price(), { displayName: "Beta" })]],
      ),
      referenceAt,
    );
    expect(coverage.rows.map(({ modelKey }) => modelKey)).toEqual(["beta", "zebra"]);
  });

  it("orders currencies by frequency, then USD, then alphabetically", () => {
    const coverage = buildModelCoverage(
      sites(
        ["a", [
          model("a", price({ currency: "CNY" })),
          model("b", price({ currency: "CNY" })),
          model("c", price({ currency: "USD" })),
          model("d", price({ currency: "EUR" })),
        ]],
        ["b", []],
      ),
      referenceAt,
    );
    expect(coverage.currencies).toEqual(["CNY", "USD", "EUR"]);
  });
});
