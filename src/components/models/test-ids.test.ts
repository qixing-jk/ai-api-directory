import { describe, expect, it } from "vitest";
import { modelTestIds } from "./test-ids";

describe("model interaction test IDs", () => {
  it("keeps dynamic selector names stable for catalog and comparison actions", () => {
    expect(modelTestIds.removeFilter("family")).toBe("model-remove-family");
    expect(modelTestIds.familyOption("example")).toBe("model-family-example");
    expect(modelTestIds.capabilityOption("vision")).toBe("model-cap-vision");
    expect(modelTestIds.priceOption("free")).toBe("model-price-free");
    expect(modelTestIds.contextOption("gte_128k")).toBe("model-ctx-gte_128k");
    expect(modelTestIds.comparisonSortOption("output_asc")).toBe("model-comparison-sort-output_asc");
    expect(modelTestIds.range("90d")).toBe("model-range-90d");
    expect(modelTestIds.observations("openai", "route/model")).toBe("model-observations-openai-route%2Fmodel");
    expect(modelTestIds.currency("USD")).toBe("model-currency-USD");
    expect(modelTestIds.import("openai", "route/model")).toBe("model-import-openai-route%2Fmodel");
    expect(modelTestIds.routeCopy("openai", "route/model")).toBe("model-route-copy-openai-route%2Fmodel");
  });
});
