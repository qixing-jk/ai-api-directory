import { describe, expect, it } from "vitest";
import {
  publicDirectoryExportDtoSchema,
  publicDirectorySiteDtoSchema,
} from "./directory";

const site = {
  slug: "openrouter",
  name: "OpenRouter",
  summary: "A unified API for models from multiple providers.",
  siteCategory: "api_aggregator",
  homepageUrl: "https://openrouter.ai",
  consoleUrl: "https://openrouter.ai/activity",
  apiBaseUrl: "https://openrouter.ai/api/v1",
  verificationStatus: "official_docs",
  updatedAt: "2026-12-01T00:00:00.000Z",
  allApiHub: {
    siteType: "openrouter",
    supportStatus: "bookmark_only",
    defaultAuthType: "none",
  },
};

const model = {
  modelKey: "openai-gpt-4-1-mini",
  displayName: "GPT-4.1 mini",
  family: "GPT-4.1",
  capabilities: ["text", "vision"],
  routeModelId: "gpt-4.1-mini",
  price: {
    currency: "USD",
    billingUnit: "per_1m_tokens",
    inputPer1M: 0.4,
    outputPer1M: 1.6,
    isComparableTokenPrice: true,
    observedAt: "2026-12-01T00:00:00.000Z",
    evidenceLevel: "listed",
  },
};

describe("public site directory contract", () => {
  it("exports complete sites with independent integration metadata and API paths", () => {
    const result = publicDirectoryExportDtoSchema.parse({
      schemaVersion: "1",
      generatedAt: "2026-12-01T01:00:00.000Z",
      sites: [site],
    });
    expect(result.sites[0]).toEqual(site);
    expect(
      publicDirectorySiteDtoSchema.parse({
        ...site,
        apiBaseUrl: "https://api.openai.com/v1/",
      }).apiBaseUrl,
    ).toBe("https://api.openai.com/v1");
  });

  it("accepts public model and price observations while preserving schema version 1", () => {
    const result = publicDirectoryExportDtoSchema.parse({
      schemaVersion: "1",
      generatedAt: "2026-12-01T01:00:00.000Z",
      sites: [{ ...site, models: [model] }],
    });
    expect(result.sites[0].models).toEqual([model]);
    expect(publicDirectorySiteDtoSchema.parse(site).models).toBeUndefined();
  });

  it.each([
    { ...model, routeModelId: "  " },
    { ...model, capabilities: ["x".repeat(101)] },
    { ...model, secretKey: "private" },
    { ...model, price: { ...model.price, internalAccountId: "private" } },
    { ...model, price: { ...model.price, observedAt: "yesterday" } },
    { ...model, price: { ...model.price, currency: "US" } },
    { ...model, contextWindow: 0 },
  ])("rejects invalid or private model data: %j", (invalidModel) => {
    expect(
      publicDirectorySiteDtoSchema.safeParse({
        ...site,
        models: [invalidModel],
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate model routes", () => {
    expect(
      publicDirectorySiteDtoSchema.safeParse({
        ...site,
        models: [model, model],
      }).success,
    ).toBe(false);
  });

  it("preserves case-sensitive extension adapter identifiers independently of business taxonomy", () => {
    expect(
      publicDirectorySiteDtoSchema.parse({
        ...site,
        allApiHub: {
          siteType: "AIHubMix",
          supportStatus: "full_account",
          defaultAuthType: "access_token",
        },
      }).allApiHub.siteType,
    ).toBe("AIHubMix");
  });

  it.each([
    { slug: "synthetic-relay" },
    { name: " Synthetic Relay " },
    { homepageUrl: "https://synthetic-relay.example.com" },
    { apiBaseUrl: "https://api.example.org/v1" },
    { consoleUrl: "https://console.example.invalid" },
  ])("rejects development fixtures from public sites: %j", (override) => {
    expect(
      publicDirectorySiteDtoSchema.safeParse({ ...site, ...override }).success,
    ).toBe(false);
  });

  it.each(Object.keys(site))("requires %s", (field) => {
    const incomplete: Record<string, unknown> = { ...site };
    delete incomplete[field];
    expect(publicDirectorySiteDtoSchema.safeParse(incomplete).success).toBe(
      false,
    );
  });

  it.each(["siteType", "supportStatus", "defaultAuthType"])(
    "requires allApiHub.%s",
    (field) => {
      const incomplete: Record<string, unknown> = { ...site.allApiHub };
      delete incomplete[field];
      expect(
        publicDirectorySiteDtoSchema.safeParse({
          ...site,
          allApiHub: incomplete,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "http://api.openai.com/v1",
    "https://user:password@api.openai.com/v1",
    "https://api.openai.com/v1?key=secret",
    "https://api.openai.com/v1#secret",
    "https://localhost/v1",
    "https://10.0.0.1/v1",
    "https://api.openai.com/keys/secret",
  ])("rejects unsafe export URLs: %s", (apiBaseUrl) => {
    expect(
      publicDirectorySiteDtoSchema.safeParse({ ...site, apiBaseUrl }).success,
    ).toBe(false);
  });

  it("rejects private fields, unknown integration claims, unsupported versions, and duplicate slugs", () => {
    expect(
      publicDirectorySiteDtoSchema.safeParse({ ...site, apiKey: "secret" })
        .success,
    ).toBe(false);
    expect(
      publicDirectorySiteDtoSchema.safeParse({
        ...site,
        allApiHub: { ...site.allApiHub, supportStatus: "supported" },
      }).success,
    ).toBe(false);
    expect(
      publicDirectoryExportDtoSchema.safeParse({
        schemaVersion: "2",
        generatedAt: site.updatedAt,
        sites: [],
      }).success,
    ).toBe(false);
    expect(
      publicDirectoryExportDtoSchema.safeParse({
        schemaVersion: "1",
        generatedAt: site.updatedAt,
        sites: [site, site],
      }).success,
    ).toBe(false);
  });
});
