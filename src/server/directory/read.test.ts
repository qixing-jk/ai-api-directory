import { describe, expect, it } from "vitest";
import { publicDirectoryExportDtoSchema } from "~/contracts/public/directory";
import { readPublicDirectory } from "./read";
import { curatedDirectoryRecords } from "./curated";

describe("curated public directory", () => {
  it("reads all nineteen official model providers through the public contract", () => {
    const directory = readPublicDirectory();
    expect(publicDirectoryExportDtoSchema.safeParse(directory).success).toBe(
      true,
    );
    expect(directory.sites.map((site) => site.slug).sort()).toEqual([
      "ai21",
      "aliyun-bailian",
      "anthropic",
      "baichuan",
      "baidu-qianfan",
      "cohere",
      "deepseek",
      "google-gemini",
      "hunyuan",
      "iflytek-spark",
      "minimax",
      "mistral",
      "openai",
      "reka",
      "sensenova",
      "stepfun",
      "volcengine-ark",
      "xai",
      "zhipu",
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
      directory.sites.find((site) => site.slug === "google-gemini")?.apiBaseUrl,
    ).toBe("https://generativelanguage.googleapis.com/v1beta/openai");
    expect(
      directory.sites.every(
        (site) =>
          !site.summary.includes(new URL(site.homepageUrl).hostname) &&
          site.consoleUrl !== site.homepageUrl &&
          curatedDirectoryRecords
            .find((record) => record.site.slug === site.slug)
            ?.sources.some((source) => source !== site.homepageUrl),
      ),
    ).toBe(true);
  });

  it("filters by slug and category together without broadening empty results", () => {
    expect(
      readPublicDirectory({ slug: "openai" }).sites.map(
        (site) => site.slug,
      ),
    ).toEqual(["openai"]);
    expect(
      readPublicDirectory({ slug: "openai", category: "model_provider" }).sites.map(
        (site) => site.slug,
      ),
    ).toEqual(["openai"]);
    expect(
      readPublicDirectory({ slug: "openai", category: "api_aggregator" })
        .sites,
    ).toEqual([]);
    expect(readPublicDirectory({ slug: "missing-provider" }).sites).toEqual([]);
  });

  it.each(["openrouter", "siliconflow", "groq", "together-ai"])(
    "excludes withdrawn service %s from filtered exports",
    (slug) => {
      expect(readPublicDirectory({ slug }).sites).toEqual([]);
    },
  );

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
