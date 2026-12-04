// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { publicDirectoryExportDtoSchema } from "~/contracts/public/directory";
import { GET } from "./route";
import { createDirectoryGetHandler } from "~/server/directory/http";

vi.mock("server-only", () => ({}));

describe("GET /api/directory", () => {
  it("serves versioned public JSON with path-preserving filtered entries", async () => {
    const response = await GET(
      new Request("https://directory.test/api/directory?slug=google-gemini"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    const directory = publicDirectoryExportDtoSchema.parse(
      await response.json(),
    );
    expect(directory.sites).toHaveLength(1);
    expect(directory.sites[0].apiBaseUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai",
    );
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("exports only official model providers and supports combined filters and empty matches", async () => {
    const all = await GET(new Request("https://directory.test/api/directory"));
    expect(all.status).toBe(200);
    expect(
      (await all.json()).sites.map((site: { slug: string }) => site.slug).sort(),
    ).toEqual([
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
    const filtered = await GET(
      new Request(
        "https://directory.test/api/directory?slug=openai&category=model_provider",
      ),
    );
    expect(
      (await filtered.json()).sites.map((site: { slug: string }) => site.slug),
    ).toEqual(["openai"]);
    for (const query of [
      "slug=no-such-service",
      "slug=openai&category=api_aggregator",
      "category=api_aggregator",
      "category=inference_platform",
    ]) {
      const response = await GET(
        new Request(`https://directory.test/api/directory?${query}`),
      );
      expect(response.status).toBe(200);
      expect((await response.json()).sites).toEqual([]);
    }
  });

  it.each(["openrouter", "siliconflow", "groq", "together-ai"])(
    "returns an empty public export for withdrawn service %s",
    async (slug) => {
      const response = await GET(
        new Request(`https://directory.test/api/directory?slug=${slug}`),
      );
      expect(response.status).toBe(200);
      expect((await response.json()).sites).toEqual([]);
    },
  );

  it.each([
    "category=invalid",
    "slug=",
    "slug=OpenAI",
    "slug=openai&slug=groq",
    "category=model_provider&category=api_aggregator",
    "token=secret",
  ])("rejects malformed or ambiguous filters: %s", async (query) => {
    const response = await GET(
      new Request(`https://directory.test/api/directory?${query}`),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_directory_query" });
  });

  it.each([
    () => {
      throw new Error("private source details");
    },
    () => [
      {
        publicationStatus: "published",
        site: { apiKey: "secret" },
        sources: [],
      },
    ],
  ])(
    "returns a bounded JSON error if the published source is unavailable or invalid",
    async (readSource) => {
      const response = await createDirectoryGetHandler(readSource)(
        new Request("https://directory.test/api/directory"),
      );
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "directory_unavailable" });
      expect(response.headers.get("cache-control")).toBe("no-store");
    },
  );
});
