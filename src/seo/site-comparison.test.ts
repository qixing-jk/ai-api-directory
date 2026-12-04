import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildComparisonMetadata, comparePath } from "./site-comparison";

describe("comparison metadata", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined);
    vi.stubEnv("SITE_URL", undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("canonicalizes to the bare locale path and stays out of the index", () => {
    const metadata = buildComparisonMetadata({
      localeCode: "en",
      title: "Compare OpenAI, Groq | AI API Directory",
      description: "Compare endpoints and prices.",
    });
    expect(comparePath()).toBe("/compare");
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates).toEqual({
      canonical: "/en/compare",
      languages: {},
    });
    expect(metadata.openGraph?.url).toBe(
      "http://localhost:3000/en/compare",
    );
  });

  it("keeps the Chinese canonical localized", () => {
    const metadata = buildComparisonMetadata({
      localeCode: "zh-cn",
      title: "对比 OpenAI、Groq｜AI API Directory",
      description: "并排对比端点与价格。",
    });
    expect(metadata.alternates).toEqual({
      canonical: "/zh-cn/compare",
      languages: {},
    });
  });
});
