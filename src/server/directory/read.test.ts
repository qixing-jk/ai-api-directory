import { describe, expect, it } from "vitest";
import { publicDirectoryExportDtoSchema } from "~/contracts/public/directory";
import { readPublicDirectory } from "./read";
import { curatedDirectoryRecords } from "./curated";

describe("curated public directory", () => {
  it("reads eight documented real services through the public contract", () => {
    const directory = readPublicDirectory();
    expect(publicDirectoryExportDtoSchema.safeParse(directory).success).toBe(
      true,
    );
    expect(directory.sites.map((site) => site.slug).sort()).toEqual([
      "anthropic",
      "deepseek",
      "google-gemini",
      "groq",
      "openai",
      "openrouter",
      "siliconflow",
      "together-ai",
    ]);
    expect(
      directory.sites.every(
        (site) => site.verificationStatus === "official_docs",
      ),
    ).toBe(true);
    expect(JSON.stringify(directory)).not.toMatch(
      /synthetic|apiKey|adminNotes|sources|publicationStatus/i,
    );
    expect(
      directory.sites.find((site) => site.slug === "groq")?.apiBaseUrl,
    ).toBe("https://api.groq.com/openai/v1");
  });

  it("filters by slug and category together without broadening empty results", () => {
    expect(
      readPublicDirectory({ slug: "openrouter" }).sites.map(
        (site) => site.slug,
      ),
    ).toEqual(["openrouter"]);
    expect(
      readPublicDirectory({ category: "api_aggregator" }).sites.map(
        (site) => site.slug,
      ),
    ).toEqual(["openrouter"]);
    expect(
      readPublicDirectory({ slug: "openrouter", category: "model_provider" })
        .sites,
    ).toEqual([]);
    expect(readPublicDirectory({ slug: "missing-provider" }).sites).toEqual([]);
  });

  it("only publishes validated published records and detaches output from source data", () => {
    const source = [
      curatedDirectoryRecords[0],
      {
        publicationStatus: "draft",
        sources: [],
        site: { summary: "unpublished" },
      },
      {
        publicationStatus: "withdrawn",
        sources: [],
        site: { summary: "withdrawn" },
      },
    ];
    const directory = readPublicDirectory({}, source);
    expect(directory.sites.map((site) => site.slug)).toEqual(["openai"]);
    directory.sites[0].name = "changed by caller";
    expect(readPublicDirectory({}, source).sites[0].name).toBe("OpenAI");
  });

  it("rejects corrupt published records, missing evidence and synthetic data even when filtered out", () => {
    const record = curatedDirectoryRecords[0];
    for (const brokenRecord of [
      {
        ...record,
        site: { ...record.site, apiBaseUrl: "https://localhost/v1" },
      },
      { ...record, site: { ...record.site, name: "Synthetic Relay" } },
      { ...record, site: { ...record.site, token: "secret" } },
      { ...record, sources: [] },
    ]) {
      expect(() =>
        readPublicDirectory({ slug: "missing-provider" }, [brokenRecord]),
      ).toThrow();
    }
    expect(() => readPublicDirectory({}, [record, record])).toThrow();
  });
});
