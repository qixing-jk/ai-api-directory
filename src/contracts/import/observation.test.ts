import { describe, expect, it } from "vitest";
import { developmentObservationBatch } from "./fixtures/development";
import { observationBatchSchema } from "./observation";

describe("observation privacy boundary", () => {
  it("bounds the number of observations before building a persistence plan", () => {
    const payload = {
      ...developmentObservationBatch,
      observations: Array.from(
        { length: 501 },
        () => developmentObservationBatch.observations[0],
      ),
    };
    expect(observationBatchSchema.safeParse(payload).success).toBe(false);
  });
  it.each([
    "sk-test-secret",
    "Debug: Bearer abc123",
    "Cookie: session=private",
    "access_token=private",
    "https://provider.example/sk-test-secret",
    "https://provider.example/%73%6b%2dtest-secret",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature",
  ])("rejects credential patterns in otherwise permitted text: %s", (value) => {
    const payload = structuredClone(developmentObservationBatch);
    payload.producer.productName = value;
    expect(observationBatchSchema.safeParse(payload).success).toBe(false);
  });
});
