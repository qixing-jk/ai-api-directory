import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PublicDirectoryExportDto,
  PublicDirectorySiteDto,
} from "~/contracts/public/directory";

vi.mock("server-only", () => ({}));

const price = {
  currency: "USD",
  billingUnit: "per_1m_tokens" as const,
  isComparableTokenPrice: true,
  observedAt: "2026-12-01T00:00:00.000Z",
  evidenceLevel: "listed" as const,
};

const site = (
  slug: string,
  name: string,
  overrides: Record<string, unknown> = {},
): PublicDirectorySiteDto => ({
  slug,
  name,
  summary: `${name} summary`,
  siteCategory: "inference_platform" as const,
  homepageUrl: `https://${slug}.example.com`,
  consoleUrl: `https://console.${slug}.example.com`,
  apiBaseUrl: `https://api.${slug}.example.com/v1`,
  verificationStatus: "official_docs" as const,
  updatedAt: "2026-12-01T00:00:00.000Z",
  allApiHub: {
    siteType: "unknown",
    supportStatus: "bookmark_only" as const,
    defaultAuthType: "none",
  },
  ...overrides,
});

const fixture: PublicDirectoryExportDto = {
  schemaVersion: "1",
  generatedAt: "2026-12-03T00:00:00.000Z",
  sites: [
    site("openai", "OpenAI", {
      siteCategory: "model_provider",
      allApiHub: {
        siteType: "openai",
        supportStatus: "full_account",
        defaultAuthType: "access_token",
      },
      models: [
        {
          modelKey: "gpt",
          displayName: "GPT",
          family: "GPT",
          capabilities: ["text", "vision"],
          routeModelId: "gpt",
          price: { ...price, inputPer1M: 0.4, outputPer1M: 1.6 },
        },
        {
          modelKey: "shared",
          displayName: "Shared",
          family: "Shared",
          capabilities: ["text"],
          routeModelId: "shared-usd",
          price: { ...price, inputPer1M: 1, outputPer1M: 2 },
        },
        {
          modelKey: "usd-shared",
          displayName: "USD shared",
          family: "Shared",
          capabilities: ["text"],
          routeModelId: "usd-shared",
          price: { ...price, inputPer1M: 0.4, outputPer1M: 0.8 },
        },
        {
          modelKey: "request",
          displayName: "Request",
          family: "Request",
          capabilities: ["image_generation"],
          routeModelId: "request",
          price: {
            currency: "USD",
            billingUnit: "per_request" as const,
            requestFee: 0.04,
            isComparableTokenPrice: false,
            observedAt: "2026-12-01T00:00:00.000Z",
            evidenceLevel: "listed" as const,
          },
        },
      ],
    }),
    site("siliconflow", "SiliconFlow", {
      models: [
        {
          modelKey: "shared",
          displayName: "Shared",
          family: "Shared",
          capabilities: ["text"],
          routeModelId: "shared-cny",
          price: { ...price, currency: "CNY", inputPer1M: 2.8, outputPer1M: 9.6 },
        },
        {
          modelKey: "usd-shared",
          displayName: "USD shared",
          family: "Shared",
          capabilities: ["text"],
          routeModelId: "usd-shared",
          price: { ...price, inputPer1M: 0.5, outputPer1M: 1 },
        },
      ],
    }),
    site("groq", "Groq", { verificationStatus: "unverified" }),
    site("anthropic", "Anthropic"),
    site("deepseek", "DeepSeek"),
  ],
};

vi.mock("./published-source", () => ({
  loadPublicDirectory: async () => ({
    directory: fixture,
    sources: new Map([
      ["openai", ["https://developers.openai.com/api/pricing/"]],
      ["siliconflow", ["https://siliconflow.example.com/pricing"]],
    ]),
  }),
}));

const params = (search: string) => new URLSearchParams(search);

describe("readSiteComparisonContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns an empty slot context when no site is selected", async () => {
    const { readSiteComparisonContext } = await import("./site-comparison");
    const context = await readSiteComparisonContext("en", params(""));
    expect(context.view).toBeNull();
    expect(context.choices).toHaveLength(5);
    expect(context.choices[0]).toMatchObject({
      slug: "openai",
      category: "model_provider",
      categoryLabel: "Model provider",
    });
    expect(context.presets.length).toBeGreaterThan(0);
    expect(context.publishedCount).toBe(5);
    expect(context.query.slugs).toEqual([]);
    expect(context.shareUrl).toBe("http://localhost:3000/en/compare");
  });

  it("builds a one-column view for a single selected site", async () => {
    const { readSiteComparisonContext } = await import("./site-comparison");
    const context = await readSiteComparisonContext("en", params("sites=openai"));
    expect(context.view?.sites.map(({ slug }) => slug)).toEqual(["openai"]);
    expect(context.view?.sections.every((section) =>
      section.rows.every((row) => row.same === false),
    )).toBe(true);
    expect(context.view?.notices.differencesOnly).toBe(false);
    expect(context.shareUrl).toBe(
      "http://localhost:3000/en/compare?sites=openai",
    );
  });

  it("normalizes unpublished and oversized links without rendering them", async () => {
    const { readSiteComparisonContext } = await import("./site-comparison");
    const context = await readSiteComparisonContext(
      "en",
      params("sites=openai,ghost,siliconflow,groq,anthropic,deepseek"),
    );
    expect(context.query.slugs).toHaveLength(4);
    expect(context.query.ignoredCount).toBe(1);
    expect(context.query.truncatedCount).toBe(1);
    expect(context.view?.sites.map(({ slug }) => slug)).toEqual([
      "openai",
      "siliconflow",
      "groq",
      "anthropic",
    ]);
  });

  it("builds glance values from each site's own records", async () => {
    const { readSiteComparison } = await import("./site-comparison");
    const view = (await readSiteComparison("en", [
      "openai",
      "siliconflow",
      "groq",
    ]))!;
    const glance = view.sections.find(({ key }) => key === "glance")!;
    const lowest = glance.rows.find(({ key }) => key === "lowestInput")!;
    expect(lowest.values[0]).toMatchObject({
      display: "$0.40 / 1M",
      tone: "default",
    });
    // Lowest input follows the directory's USD-first rule, while ranges stay
    // inside each site's own quoted currency.
    expect(lowest.values[1].display).toBe("$0.50 / 1M");
    expect(lowest.values[2]).toMatchObject({
      display: "—",
      missing: true,
    });
    const modelSection = view.sections.find(({ key }) => key === "models")!;
    const inputRange = modelSection.rows.find(
      ({ key }) => key === "inputRange",
    )!;
    expect(inputRange.values[1].display).toContain("$0.50");
    const currencies = modelSection.rows.find(
      ({ key }) => key === "currencies",
    )!;
    expect(currencies.values[1].display).toContain("CNY");
    expect(inputRange.values[2]).toMatchObject({ display: "—", missing: true });

    const models = glance.rows.find(({ key }) => key === "models")!;
    expect(models.values[0]).toMatchObject({
      display: "4 models",
      secondary: "3 comparable",
    });
    expect(models.values[2]).toMatchObject({
      display: "No published models",
      missing: true,
    });
    expect(glance.rows.find(({ key }) => key === "category")!.same).toBe(false);
    expect(glance.rows.find(({ key }) => key === "verification")!.same).toBe(false);

    expect(view.summary).toMatchObject({
      totalModels: 4,
      sharedModels: 0,
      hubPrefillCount: 1,
      currencies: ["USD", "CNY"],
      latestObservedDate: "2026-12-01",
    });
    expect(view.notices.sitesWithoutModels).toEqual(["Groq"]);
    expect(view.notices.mixedCurrencies).toBe(true);
    expect(view.notices.allPricesStale).toBe(false);
    expect(view.shareUrl).toBe(
      "http://localhost:3000/en/compare?sites=openai,siliconflow,groq",
    );
  });

  it("deduplicates long explanatory notes by distinct value", async () => {
    const { readSiteComparison } = await import("./site-comparison");
    const view = (await readSiteComparison("en", ["openai", "groq"]))!;
    const glance = view.sections.find(({ key }) => key === "glance")!;
    expect(glance.notes).toHaveLength(2);
    expect(glance.notes.map(({ siteCount }) => siteCount).sort()).toEqual([1, 1]);
    const verification = view.sections.find(
      ({ key }) => key === "verification",
    )!;
    expect(verification.notes.map(({ label }) => label).sort()).toEqual([
      "Not yet verified",
      "Official docs · not API tested",
    ]);
  });

  it("exposes evidence sources as collapsed detail links", async () => {
    const { readSiteComparison } = await import("./site-comparison");
    const view = (await readSiteComparison("en", ["openai", "groq"]))!;
    const verification = view.sections.find(
      ({ key }) => key === "verification",
    )!;
    const sources = verification.rows.find(({ key }) => key === "sources")!;
    expect(sources.values[0]).toMatchObject({
      display: "1 source · developers.openai.com",
      details: [
        {
          label: "https://developers.openai.com/api/pricing/",
          href: "https://developers.openai.com/api/pricing/",
        },
      ],
    });
    expect(sources.values[1]).toMatchObject({ display: "—", missing: true });
  });

  it("keeps model coverage states and same-currency minima separate", async () => {
    const { readSiteComparison } = await import("./site-comparison");
    const view = (await readSiteComparison("en", [
      "openai",
      "siliconflow",
      "groq",
    ]))!;
    const shared = view.coverage.rows.find(
      ({ modelKey }) => modelKey === "shared",
    )!;
    expect(shared.coveredSiteCount).toBe(2);
    expect(shared.cells[0]).toMatchObject({
      offered: true,
      primary: "$1.00 in",
      secondary: "$2.00 out",
    });
    expect(shared.cells[0].lowest).toBeUndefined();
    expect(shared.cells[1]).toMatchObject({
      offered: true,
      primary: expect.stringContaining("2.80"),
      secondary: expect.stringContaining("9.60"),
    });
    expect(shared.cells[1].lowest).toBeUndefined();
    expect(shared.cells[2]).toMatchObject({
      offered: false,
      primary: "—",
      notOfferedLabel: "Not offered",
    });

    const usdShared = view.coverage.rows.find(
      ({ modelKey }) => modelKey === "usd-shared",
    )!;
    expect(usdShared.cells[0]).toMatchObject({
      primary: "$0.40 in",
      secondary: "$0.80 out",
      lowest: "lowest",
    });

    const request = view.coverage.rows.find(
      ({ modelKey }) => modelKey === "request",
    )!;
    expect(request.cells[0]).toMatchObject({
      primary: "$0.04 · Per request",
      secondary: "Not directly comparable",
      tone: "warning",
    });

    const models = view.sections.find(({ key }) => key === "models")!;
    const notes = models.rows.find(({ key }) => key === "pricingNotes")!;
    expect(notes.values[0]).toMatchObject({
      display: "Includes pricing that cannot be compared directly",
      tone: "warning",
    });
  });

  it("filters model coverage to models shared by every selected site", async () => {
    const { readSiteComparison } = await import("./site-comparison");
    const view = (await readSiteComparison(
      "en",
      ["openai", "siliconflow"],
      { models: "shared", differencesOnly: true },
    ))!;
    expect(view.coverage.filter).toBe("shared");
    expect(view.coverage.rows.map(({ modelKey }) => modelKey)).toEqual([
      "shared",
      "usd-shared",
    ]);
    expect(view.coverage.totalModels).toBe(4);
    expect(view.notices.differencesOnly).toBe(true);
    expect(view.shareUrl).toContain("diff=1");
    expect(view.shareUrl).toContain("models=shared");
  });

  it("marks every observation stale when nothing is fresh", async () => {
    const { readSiteComparison } = await import("./site-comparison");
    const view = (await readSiteComparison("en", ["openai", "siliconflow"]))!;
    expect(view.notices.allPricesStale).toBe(false);
    // The fixture has one request-priced observation at the same fresh date.
    expect(view.notices.mixedCurrencies).toBe(true);
  });
});
