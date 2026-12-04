import { beforeEach, describe, expect, it, vi } from "vitest";
import { curatedDirectoryRecords } from "./curated";

const { readPublishedObservationDirectory } = vi.hoisted(() => ({
  readPublishedObservationDirectory: vi.fn(),
}));

vi.mock("~/server/observations/runtime-store", () => ({
  readPublishedObservationDirectory,
}));
vi.mock("server-only", () => ({}));

import { readPublishedDirectorySource } from "./published-source";

describe("published directory source", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("keeps curated review fields while retaining projected models", async () => {
    const curated = curatedDirectoryRecords.find(
      ({ site }) => site.slug === "openai",
    )!;
    const projectedModels = [
      {
        modelKey: "openai-example",
        displayName: "Example",
        family: "example",
        capabilities: ["text_generation"],
        routeModelId: "example",
      },
    ];
    readPublishedObservationDirectory.mockResolvedValue([
      {
        publicationStatus: "published",
        sources: ["https://openai.com"],
        site: {
          ...curated.site,
          name: "Projected OpenAI",
          summary: "Projected hostname summary",
          homepageUrl: "https://observation.example.com",
          consoleUrl: "https://openai.com",
          apiBaseUrl: "https://observation.example.com/v1",
          siteCategory: "api_gateway",
          verificationStatus: "unverified",
          allApiHub: {
            siteType: "unverified-adapter",
            supportStatus: "unknown",
            defaultAuthType: "access_token",
          },
          models: projectedModels,
        },
      },
      {
        publicationStatus: "published",
        sources: ["https://openrouter.ai"],
        site: {
          slug: "openrouter",
          name: "Projected OpenRouter",
          summary: "Projected summary",
          siteCategory: "api_aggregator",
          homepageUrl: "https://openrouter.ai",
          consoleUrl: "https://openrouter.ai",
          apiBaseUrl: "https://openrouter.ai/api/v1",
          verificationStatus: "unverified",
          updatedAt: "2026-12-04T00:00:00.000Z",
          allApiHub: {
            siteType: "openrouter",
            supportStatus: "bookmark_only",
            defaultAuthType: "none",
          },
        },
      },
    ]);

    const records = await readPublishedDirectorySource();
    const openai = records.find(({ site }) => site.slug === "openai")!;
    const openrouter = records.find(({ site }) => site.slug === "openrouter")!;

    expect(openai.site).toEqual({ ...curated.site, models: projectedModels });
    expect(openai.sources).toContain(curated.sources[0]);
    expect(openai.publicationStatus).toBe("published");
    expect(openrouter.publicationStatus).toBe("withdrawn");
  });

  it("retains published projected records without curated entries", async () => {
    const projectedRecord = {
      publicationStatus: "published",
      sources: ["https://example.com/docs"],
      site: { slug: "example", name: "Example" },
    };
    readPublishedObservationDirectory.mockResolvedValue([projectedRecord]);

    await expect(readPublishedDirectorySource()).resolves.toContainEqual({
      ...projectedRecord,
      publicationStatus: "published",
    });
  });
});
