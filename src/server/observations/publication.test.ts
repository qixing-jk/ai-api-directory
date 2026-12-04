import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ObservationPublicationError } from "~/domain/observation/review";
import {
  rebuildDirectoryProjection,
  resolvePublishedBatchSiteSlugAliases,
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
const endpoint = {
  siteKey: "openai",
  endpointKey: "openai-docs",
  endpointKind: "docs",
  origin: "https://openai.com/",
  publicUrl: "https://openai.com/docs",
  confidence: 0.9,
  observedAt: model.observedAt,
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

  it("rejects endpoint credentials and ambiguous newest primary URLs", () => {
    expect(() => rebuild([
      { kind: "endpoint", payload: { ...endpoint, publicUrl: "https://openai.com/?token=secret" } },
    ])).toThrow(ObservationPublicationError);

    expect(() => rebuild([
      { kind: "endpoint", payload: { ...endpoint, endpointKind: "api", publicUrl: "https://openai.com/v1/first" } },
      { kind: "endpoint", payload: { ...endpoint, endpointKey: "openai-api-alt", endpointKind: "api", publicUrl: "https://openai.com/v1/second" } },
    ])).toThrow(ObservationPublicationError);
  });

  it("applies legacy site aliases in publication order and preserves stable same-origin slugs", () => {
    const aliased = rebuild([
      { kind: "site", payload: { siteKey: "openai-legacy", origin: "https://openai.com/", displayName: "OpenAI legacy", siteType: "model_provider", category: "model_access", confidence: 0.9, observedAt: model.observedAt } },
    ]);
    expect(aliased.records).toHaveLength(1);
    expect(aliased.records[0]?.site.slug).toBe("openai");

    const batches = [
      { metadata: { batchId: "later" }, entries: [{ kind: "site", payload: { siteKey: "openai-renamed", origin: "https://openai.com", displayName: "OpenAI renamed", siteType: "model_provider", category: "model_access", confidence: 0.9, observedAt: model.observedAt } }], review: { status: "approved", publication: { publishedAt: "2026-12-03T00:00:00.000Z" } } },
      { metadata: { batchId: "earlier" }, entries: [{ kind: "site", payload: { siteKey: "openai-old", origin: "https://openai.com", displayName: "OpenAI old", siteType: "model_provider", category: "model_access", confidence: 0.9, observedAt: model.observedAt } }], review: { status: "approved", publication: { publishedAt: "2026-12-02T00:00:00.000Z" } } },
      { metadata: { batchId: "pending" }, entries: [], review: { status: "pending", publication: null } },
    ] as never;
    const published = resolvePublishedBatchSiteSlugAliases(batches);
    expect(published.map(({ metadata, siteSlugAliases }) => [metadata?.batchId, siteSlugAliases])).toEqual([
      ["earlier", { "openai-old": "openai" }],
      ["later", { "openai-renamed": "openai" }],
    ]);
  });
});
