import { describe, expect, it } from "vitest";
import type { ObservationCandidateEntry } from "~/domain/observation/candidates";
import type { DirectoryProjectionRecord } from "~/server/db/mappers/public-projection";
import {
  appendPublishedPriceHistory,
  applyPriceHistoryBackfill,
  backfillApprovedPriceHistory,
  countPriceHistoryMismatches,
  rollbackPriceHistoryBackfill,
} from "./price-history";

const directory = [{
  site: {
    slug: "example",
    homepageUrl: "https://example.com",
    models: [{ modelKey: "model-a", routeModelId: "route-a", price: { currency: "USD", billingUnit: "per_1m_tokens", inputPer1M: 0.44, isComparableTokenPrice: true, observedAt: "2026-11-30T00:00:00.000Z" } }],
  },
}] as unknown as DirectoryProjectionRecord[];

const entry = (amount: number, observedAt: string) => ({
  kind: "price",
  payload: {
    siteKey: "example", routeModelId: "route-a", currency: "USD", billingUnit: "per_1m_tokens",
    inputPer1M: amount, isComparableTokenPrice: true, evidenceLevel: "listed", confidence: 0.9,
    observedAt,
  },
}) as unknown as ObservationCandidateEntry;

const batches = [
  { metadata: { batchId: "approved" }, entries: [entry(0.4, "2026-10-01T00:00:00.000Z"), entry(0.44, "2026-11-30T00:00:00.000Z")], review: { status: "approved", publication: { publishedAt: "2026-12-01T00:00:00.000Z" } } },
  { metadata: { batchId: "pending" }, entries: [entry(0.01, "2026-11-15T00:00:00.000Z")], review: null },
];

describe("published price-history backfill", () => {
  it("includes approved batches only, retries idempotently, and checks the current price", () => {
    const first = backfillApprovedPriceHistory(batches, directory);
    const second = backfillApprovedPriceHistory(batches, directory, first);
    expect(first.records[0]?.series[0]?.points.map(({ amount }) => amount)).toEqual([0.4, 0.44]);
    expect(second.records[0]?.series[0]?.points).toHaveLength(2);
    expect(second.version).toBe(first.version);
    expect(countPriceHistoryMismatches(second, directory)).toBe(0);
    const mismatchedDirectory = [{ ...directory[0], site: { ...directory[0].site, models: [{ ...directory[0].site.models![0], price: { ...directory[0].site.models![0].price!, inputPer1M: 0.45 } }] } }] as unknown as DirectoryProjectionRecord[];
    expect(countPriceHistoryMismatches(second, mismatchedDirectory)).toBe(1);
  });

  it("appends published points without mutating the original projection", () => {
    const original = backfillApprovedPriceHistory(batches.slice(0, 1), directory);
    const updatedDirectory = [{ ...directory[0], site: { ...directory[0].site, models: [{ ...directory[0].site.models![0], price: { ...directory[0].site.models![0].price!, inputPer1M: 0.5, observedAt: "2026-12-02T00:00:00.000Z" } }] } }] as unknown as DirectoryProjectionRecord[];
    const updated = appendPublishedPriceHistory([entry(0.5, "2026-12-02T00:00:00.000Z")], updatedDirectory, original);
    expect(original.records[0]?.series[0]?.points).toHaveLength(2);
    expect(updated.records[0]?.series[0]?.points).toHaveLength(3);
    expect(countPriceHistoryMismatches(updated, updatedDirectory)).toBe(0);
  });

  it("restores the pre-backfill snapshot while retaining later published batches", () => {
    const prior = backfillApprovedPriceHistory(batches.slice(0, 1), directory);
    const backfill = applyPriceHistoryBackfill(batches.slice(0, 1), directory, prior, "2026-12-03T00:00:00.000Z").projection;
    const later = { metadata: { batchId: "later" }, entries: [entry(0.5, "2026-12-02T00:00:00.000Z")], review: { status: "approved", publication: { publishedAt: "2026-12-02T00:00:00.000Z" } } };
    const restored = rollbackPriceHistoryBackfill([...batches.slice(0, 1), later], directory, backfill);
    expect(restored.records[0]?.series[0]?.points.map(({ amount }) => amount)).toEqual([0.4, 0.44, 0.5]);
    expect(restored.backfill).toBeUndefined();
  });

  it("resolves an aliased site key to the canonical published site for live writes and backfill", () => {
    const aliasEntries = [
      { kind: "site", payload: { siteKey: "example-alias", origin: "https://example.com/account" } },
      { kind: "model_route", payload: { siteKey: "example-alias", routeModelId: "route-a", canonicalModelKey: "model-a" } },
      { kind: "price", payload: { ...entry(0.44, "2026-11-30T00:00:00.000Z").payload, siteKey: "example-alias" } },
    ] as unknown as ObservationCandidateEntry[];
    const live = appendPublishedPriceHistory(aliasEntries, directory, { version: 0, records: [] });
    expect(live.records[0]).toMatchObject({ siteSlug: "example", modelKey: "model-a", routeModelId: "route-a" });
    expect(live.records[0]?.series[0]?.points.at(-1)?.amount).toBe(0.44);
    const backfilled = backfillApprovedPriceHistory([
      { metadata: { batchId: "alias" }, entries: aliasEntries, review: { status: "approved", publication: { publishedAt: "2026-12-01T00:00:00.000Z" } } },
    ], directory);
    expect(backfilled.records).toEqual(live.records);
  });

  it("retains a concurrently published current price when rolling back a stale backfill snapshot", () => {
    const backfill = applyPriceHistoryBackfill(batches.slice(0, 1), directory, { version: 0, records: [] }, "2026-12-03T00:00:00.000Z").projection;
    const concurrentPrice = { ...directory[0]!, site: { ...directory[0]!.site, models: [{
      ...directory[0]!.site.models![0]!,
      price: { ...directory[0]!.site.models![0]!.price!, inputPer1M: 0.5, observedAt: "2026-12-02T00:00:00.000Z" },
    }] } };
    const concurrent = appendPublishedPriceHistory(
      [entry(0.5, "2026-12-02T00:00:00.000Z")],
      [concurrentPrice] as unknown as DirectoryProjectionRecord[],
      backfill,
    );
    const restored = rollbackPriceHistoryBackfill(batches.slice(0, 1), [concurrentPrice] as unknown as DirectoryProjectionRecord[], concurrent);
    expect(restored.records[0]?.series[0]?.points.map(({ amount }) => amount)).toEqual([0.5]);
    expect(countPriceHistoryMismatches(restored, [concurrentPrice] as unknown as DirectoryProjectionRecord[])).toBe(0);
    expect(rollbackPriceHistoryBackfill(batches.slice(0, 1), [concurrentPrice] as unknown as DirectoryProjectionRecord[], restored)).toBe(restored);
  });
});
