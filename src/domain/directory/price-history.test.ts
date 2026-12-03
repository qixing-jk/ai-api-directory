import { describe, expect, it } from "vitest";
import { buildPriceHistory } from "./price-history";

const current = {
  currency: "USD",
  billingUnit: "per_1m_tokens",
  inputPer1M: 0.44,
  observedAt: "2026-11-30T00:00:00.000Z",
};

describe("buildPriceHistory", () => {
  it("summarizes a directly comparable series and guards the current price", () => {
    const result = buildPriceHistory(
      [
        { ...current, inputPer1M: 0.35, observedAt: "2026-09-16T00:00:00.000Z" },
        { ...current, inputPer1M: 0.4, observedAt: "2026-10-10T00:00:00.000Z" },
        current,
      ],
      current,
      "90d",
      "2026-12-03T00:00:00.000Z",
    );
    expect(result.status).toBe("available");
    expect(result.direction).toBe("up");
    expect(result.percentChange).toBeCloseTo(10);
    expect(result.points).toHaveLength(3);
  });

  it("does not merge currency changes or show a misleading current mismatch", () => {
    const points = [
      { ...current, currency: "CNY", inputPer1M: 1.2, observedAt: "2026-09-06T00:00:00.000Z" },
      { ...current, inputPer1M: 0.4, observedAt: "2026-10-10T00:00:00.000Z" },
      current,
    ];
    expect(buildPriceHistory(points, current, "all", "2026-12-03T00:00:00.000Z").currencyChanged).toBe(true);
    expect(buildPriceHistory(points, { ...current, inputPer1M: 0.5 }, "all", "2026-12-03T00:00:00.000Z").status).toBe("price_mismatch");
  });

  it("distinguishes single points, empty windows, and non-chartable prices", () => {
    expect(buildPriceHistory([current], current, "90d", "2026-12-03T00:00:00.000Z").status).toBe("single");
    const old = { ...current, observedAt: "2026-10-30T00:00:00.000Z" };
    expect(buildPriceHistory([old], old, "30d", "2026-12-03T00:00:00.000Z").status).toBe("empty");
    expect(buildPriceHistory([{ ...current, billingUnit: "ratio_multiplier" }], { ...current, billingUnit: "ratio_multiplier" }, "all", "2026-12-03T00:00:00.000Z").status).toBe("not_chartable");
  });

  it("ignores invalid and future observations when determining a trend and change notices", () => {
    const valid = [{ ...current, inputPer1M: 0.4, observedAt: "2026-11-01T00:00:00.000Z" }, current];
    const referenceAt = "2026-12-03T00:00:00.000Z";
    const invalid = [
      { ...current, currency: "CNY", observedAt: "invalid" },
      { ...current, billingUnit: "per_request", observedAt: "2026-12-04T00:00:00.000Z" },
      { ...current, currency: "EUR", inputPer1M: NaN, observedAt: "2026-12-02T00:00:00.000Z" },
    ];
    const expected = buildPriceHistory(valid, current, "all", referenceAt);
    expect(buildPriceHistory([...valid, ...invalid], current, "all", referenceAt)).toEqual(expected);

    const changed = buildPriceHistory([
      ...valid,
      { ...current, currency: "CNY", observedAt: "2026-10-01T00:00:00.000Z" },
      { ...current, billingUnit: "per_request", inputPer1M: undefined, requestFee: 3, observedAt: "2026-10-02T00:00:00.000Z" },
    ], current, "all", referenceAt);
    expect(changed).toMatchObject({ currencyChanged: true, unitChanged: true, points: expected.points });
  });

  it("keeps comparability series separate and lets wider windows reveal earlier matching prices", () => {
    const price = { ...current, isComparableTokenPrice: true };
    const observations = [
      price,
      { ...price, isComparableTokenPrice: false, observedAt: "2026-11-29T00:00:00.000Z", inputPer1M: 0.1 },
      { ...price, observedAt: "2026-08-01T00:00:00.000Z", inputPer1M: 0.4 },
    ];
    const referenceAt = "2026-12-03T00:00:00.000Z";
    expect(buildPriceHistory(observations, price, "30d", referenceAt)).toMatchObject({
      status: "single",
      hasTrend: true,
      points: [{ amount: 0.44 }],
    });
    expect(buildPriceHistory(observations, price, "all", referenceAt)).toMatchObject({
      status: "available",
      points: [{ amount: 0.4 }, { amount: 0.44 }],
    });
  });

  it("keeps metadata-only prices quiet and allows checking the output metric independently", () => {
    const metadataOnly = { ...current, inputPer1M: undefined };
    const referenceAt = "2026-12-03T00:00:00.000Z";
    expect(buildPriceHistory([], metadataOnly, "all", referenceAt)).toMatchObject({ status: "unavailable" });
    const price = { ...current, outputPer1M: 1.76 };
    expect(buildPriceHistory([
      { ...price, outputPer1M: 1.6, observedAt: "2026-11-01T00:00:00.000Z" },
      price,
    ], price, "all", referenceAt, "outputPer1M")).toMatchObject({
      metric: "outputPer1M",
      points: [{ amount: 1.6 }, { amount: 1.76 }],
    });
  });
});
