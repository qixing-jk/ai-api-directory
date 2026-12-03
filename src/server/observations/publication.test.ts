import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ObservationPublicationError } from "~/domain/observation/review";
import {
  rebuildDirectoryProjection,
  type DirectoryProjectionSnapshot,
} from "./publication";

const model = {
  canonicalModelKey: "gpt-4-1-mini",
  displayName: "GPT-4.1 mini",
  family: "GPT-4.1",
  creator: "OpenAI",
  contextWindow: 1000000,
  aliases: [],
  capabilities: ["text", "vision"],
  evidenceLevel: "listed",
  confidence: 0.9,
  observedAt: "2026-12-01T00:00:00.000Z",
} as const;

const route = {
  siteKey: "openai",
  endpointKey: "openai-api",
  canonicalModelKey: model.canonicalModelKey,
  routeModelId: "gpt-4.1-mini",
  providerType: "openai_compatible",
  factLevel: "listed",
  modelListSource: "official_docs",
  evidenceLevel: "listed",
  confidence: 0.9,
  observedAt: model.observedAt,
} as const;

const price = {
  siteKey: "openai",
  routeModelId: route.routeModelId,
  currency: "USD",
  billingUnit: "per_1m_tokens",
  inputPer1M: 0.4,
  outputPer1M: 1.6,
  isComparableTokenPrice: true,
  evidenceLevel: "listed",
  confidence: 0.9,
  observedAt: model.observedAt,
  source: "Official pricing",
} as const;

function rebuild(
  entries: readonly unknown[],
  current: DirectoryProjectionSnapshot = { version: 0, records: [] },
) {
  return rebuildDirectoryProjection(
    "e29f12c6-c40f-4db3-8d5a-4695c289d928",
    entries as never,
    current,
    "2026-12-02T00:00:00.000Z",
  );
}

describe("public model observation projection", () => {
  it("publishes reviewed route and price data onto an existing seed site", () => {
    const projection = rebuild([
      { kind: "model", payload: model },
      { kind: "model_route", payload: route },
      { kind: "price", payload: price },
    ]);
    expect(projection.version).toBe(1);
    expect(projection.records.find(({ site }) => site.slug === "openai")?.site)
      .toMatchObject({
        updatedAt: "2026-12-02T00:00:00.000Z",
        models: [
          {
            modelKey: "gpt-4-1-mini",
            displayName: "GPT-4.1 mini",
            contextWindow: 1000000,
            routeModelId: "gpt-4.1-mini",
            price: { inputPer1M: 0.4, outputPer1M: 1.6 },
          },
        ],
      });
  });

  it("rejects model routes for sites absent from the published catalogue", () => {
    expect(() =>
      rebuild([{ kind: "model_route", payload: { ...route, siteKey: "unknown-site" } }]),
    ).toThrow(ObservationPublicationError);
  });

  it("updates a matching route in place and keeps the newest price only", () => {
    const initial = rebuild([
      { kind: "model", payload: model },
      { kind: "model_route", payload: route },
      { kind: "price", payload: price },
    ]);
    const updated = rebuild(
      [
        {
          kind: "price",
          payload: {
            ...price,
            inputPer1M: 0.3,
            observedAt: "2026-12-02T12:00:00.000Z",
          },
        },
      ],
      initial,
    );
    const openai = updated.records.find(({ site }) => site.slug === "openai");
    expect(openai?.site.models).toHaveLength(1);
    expect(openai?.site.models?.[0].price?.inputPer1M).toBe(0.3);
    expect(openai?.site.updatedAt).toBe("2026-12-02T00:00:00.000Z");
  });

  it("replaces a model observation for the same model and route key", () => {
    const initial = rebuild([
      { kind: "model", payload: model },
      { kind: "model_route", payload: route },
    ]);
    const updated = rebuild(
      [
        {
          kind: "model",
          payload: { ...model, displayName: "GPT-4.1 mini revised" },
        },
        { kind: "model_route", payload: route },
      ],
      initial,
    );
    const published = updated.records.find(({ site }) => site.slug === "openai")?.site.models;
    expect(published).toHaveLength(1);
    expect(published?.[0].displayName).toBe("GPT-4.1 mini revised");
  });

  it("rejects private values before they can enter the public DTO", () => {
    expect(() =>
      rebuild([
        { kind: "model", payload: { ...model, displayName: "Bearer abc123" } },
        { kind: "model_route", payload: route },
      ]),
    ).toThrow(ObservationPublicationError);
  });
});
