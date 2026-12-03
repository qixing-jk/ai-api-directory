import { expect, it, vi } from "vitest";
import { readPublishedObservationDirectory } from "~/server/observations/runtime-store";
import { curatedDirectoryRecords } from "./curated";
import { readModelCatalog } from "./model-presentation";

vi.mock("server-only", () => ({}));
vi.mock("~/server/observations/runtime-store", () => ({
  readPublishedObservationDirectory: vi.fn(),
}));

it("uses the latest observation across all published offers for each catalog entry", async () => {
  const openai = curatedDirectoryRecords.find(({ site }) => site.slug === "openai")!;
  const model = { modelKey: "example-model", displayName: "Example", family: "Example", capabilities: ["text"] };
  const latest = "2026-12-01T20:00:00-05:00";
  vi.mocked(readPublishedObservationDirectory).mockResolvedValue([
    {
      sources: [...openai.sources],
      site: {
        ...openai.site,
        models: [
          {
            ...model,
            routeModelId: "per-token",
            price: {
              currency: "USD",
              billingUnit: "per_1m_tokens",
              inputPer1M: 1,
              isComparableTokenPrice: true,
              observedAt: "2026-12-02T00:00:00.000Z",
              evidenceLevel: "listed",
            },
          },
          {
            ...model,
            routeModelId: "per-request",
            price: {
              currency: "CAD",
              billingUnit: "per_request",
              requestFee: 1,
              isComparableTokenPrice: false,
              observedAt: latest,
              evidenceLevel: "listed",
            },
          },
          { ...model, modelKey: "unpriced-model", routeModelId: "unpriced" },
        ],
      },
    },
  ]);

  const { items } = await readModelCatalog();
  expect(items).toHaveLength(2);
  expect(items.find(({ modelKey }) => modelKey === model.modelKey)?.latestObservedAt).toBe(latest);
  expect(items.find(({ modelKey }) => modelKey === "unpriced-model")?.latestObservedAt).toBeUndefined();
});
