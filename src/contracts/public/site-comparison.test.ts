import { describe, expect, it } from "vitest";
import {
  MAX_COMPARISON_SITES,
  MIN_COMPARISON_SITES,
  readSiteComparisonQuery,
  readSiteSelectionQuery,
  writeSiteComparisonQuery,
  writeSiteSelectionQuery,
} from "./site-comparison";

const published = new Set(["openai", "groq", "siliconflow", "together-ai", "deepseek"]);
const isPublished = (slug: string) => published.has(slug);

describe("site comparison query", () => {
  it("keeps the documented bounds", () => {
    expect(MIN_COMPARISON_SITES).toBe(2);
    expect(MAX_COMPARISON_SITES).toBe(4);
  });

  it("reads, deduplicates, and preserves the order of published slugs", () => {
    const query = readSiteComparisonQuery(
      new URLSearchParams("sites=groq,openai,groq,siliconflow"),
      isPublished,
    );
    expect(query.slugs).toEqual(["groq", "openai", "siliconflow"]);
    expect(query.ignoredCount).toBe(0);
    expect(query.truncatedCount).toBe(0);
  });

  it("counts unpublished slugs and truncates to the maximum", () => {
    const query = readSiteComparisonQuery(
      new URLSearchParams(
        "sites=openai,ghost,groq,siliconflow,together-ai,deepseek,phantom",
      ),
      isPublished,
    );
    expect(query.slugs).toEqual(["openai", "groq", "siliconflow", "together-ai"]);
    expect(query.ignoredCount).toBe(2);
    expect(query.truncatedCount).toBe(1);
  });

  it("ignores blank and repeated tokens before normalization", () => {
    const query = readSiteComparisonQuery(
      new URLSearchParams("sites=,openai,, openai ,groq,"),
      isPublished,
    );
    expect(query.slugs).toEqual(["openai", "groq"]);
    expect(query.ignoredCount).toBe(0);
  });

  it("defaults to all models and no differences filter", () => {
    const query = readSiteComparisonQuery(new URLSearchParams(), isPublished);
    expect(query.differencesOnly).toBe(false);
    expect(query.models).toBe("all");
    expect(query.slugs).toEqual([]);
  });

  it("reads documentation filters", () => {
    const query = readSiteComparisonQuery(
      new URLSearchParams("sites=openai,groq&diff=1&models=shared"),
      isPublished,
    );
    expect(query.differencesOnly).toBe(true);
    expect(query.models).toBe("shared");
  });

  it("treats models=all and unknown model filters as the default", () => {
    expect(
      readSiteComparisonQuery(
        new URLSearchParams("models=all"),
        isPublished,
      ).models,
    ).toBe("all");
    expect(
      readSiteComparisonQuery(
        new URLSearchParams("models=whatever"),
        isPublished,
      ).models,
    ).toBe("all");
  });

  it("writes normalized slugs while preserving unrelated parameters", () => {
    const params = new URLSearchParams("utm_source=mail&lang=en");
    const written = writeSiteComparisonQuery(params, {
      slugs: ["openai", "groq"],
      differencesOnly: true,
      models: "shared",
    });
    expect(written.get("sites")).toBe("openai,groq");
    expect(written.get("diff")).toBe("1");
    expect(written.get("models")).toBe("shared");
    expect(written.get("utm_source")).toBe("mail");
    expect(written.get("lang")).toBe("en");
  });

  it("removes comparison parameters when they are empty", () => {
    const written = writeSiteComparisonQuery(
      new URLSearchParams("sites=openai&diff=1&models=shared&q=groq"),
      { slugs: [], differencesOnly: false, models: "all" },
    );
    expect(written.has("sites")).toBe(false);
    expect(written.has("diff")).toBe(false);
    expect(written.has("models")).toBe(false);
    expect(written.get("q")).toBe("groq");
  });

  it("round-trips a written comparison URL", () => {
    const written = writeSiteComparisonQuery(new URLSearchParams(), {
      slugs: ["groq", "openai"],
      differencesOnly: false,
      models: "all",
    });
    expect(readSiteComparisonQuery(written, isPublished).slugs).toEqual([
      "groq",
      "openai",
    ]);
  });
});

describe("directory site selection query", () => {
  it("enters selection mode from select or sites", () => {
    expect(readSiteSelectionQuery(new URLSearchParams(), isPublished).selecting).toBe(false);
    expect(readSiteSelectionQuery(new URLSearchParams("select=1"), isPublished).selecting).toBe(true);
    expect(readSiteSelectionQuery(new URLSearchParams("sites=openai"), isPublished).selecting).toBe(true);
  });

  it("normalizes the selection against published slugs", () => {
    const selection = readSiteSelectionQuery(
      new URLSearchParams("select=1&sites=groq,ghost,groq,openai"),
      isPublished,
    );
    expect(selection.slugs).toEqual(["groq", "openai"]);
    expect(selection.ignoredCount).toBe(1);
    expect(selection.selecting).toBe(true);
  });

  it("writes selection without touching directory filters", () => {
    const written = writeSiteSelectionQuery(
      new URLSearchParams("q=groq&type=inference_platform&sort=updated_desc&view=table"),
      { slugs: ["openai", "groq"], selecting: true },
    );
    expect(written.get("sites")).toBe("openai,groq");
    expect(written.get("select")).toBe("1");
    expect(written.get("q")).toBe("groq");
    expect(written.get("type")).toBe("inference_platform");
    expect(written.get("sort")).toBe("updated_desc");
    expect(written.get("view")).toBe("table");
  });

  it("clears selection keys when exiting selection mode", () => {
    const written = writeSiteSelectionQuery(
      new URLSearchParams("select=1&sites=openai,groq&q=groq"),
      { slugs: [], selecting: false },
    );
    expect(written.has("select")).toBe(false);
    expect(written.has("sites")).toBe(false);
    expect(written.get("q")).toBe("groq");
  });

  it("keeps selection mode without sites when only clearing the tray", () => {
    const written = writeSiteSelectionQuery(
      new URLSearchParams("select=1&sites=openai"),
      { slugs: [], selecting: true },
    );
    expect(written.get("select")).toBe("1");
    expect(written.has("sites")).toBe(false);
  });
});
