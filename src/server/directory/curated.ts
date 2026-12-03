import type { PublicDirectorySiteDto } from "~/contracts/public/directory";

export type CuratedDirectoryRecord = {
  publicationStatus: "published" | "draft" | "withdrawn";
  sources: readonly string[];
  site: PublicDirectorySiteDto;
};

const updatedAt = "2026-12-01T00:00:00.000Z";
const bookmarkMetadata = {
  siteType: "unknown",
  supportStatus: "bookmark_only",
  defaultAuthType: "none",
} as const;

// Reviewed public documentation, not the synthetic observation import fixture.
// Sources and publication state stay server-side. See docs/public-directory.md.
export const curatedDirectoryRecords: readonly CuratedDirectoryRecord[] = [
  {
    publicationStatus: "published",
    sources: ["https://developers.openai.com/api/reference/overview"],
    site: {
      slug: "openai",
      name: "OpenAI",
      summary: "OpenAI's developer API for its language and multimodal models.",
      siteCategory: "model_provider",
      homepageUrl: "https://openai.com",
      consoleUrl: "https://platform.openai.com",
      apiBaseUrl: "https://api.openai.com/v1",
      verificationStatus: "official_docs",
      updatedAt,
      allApiHub: bookmarkMetadata,
    },
  },
  {
    publicationStatus: "published",
    sources: ["https://platform.claude.com/docs/en/api/overview"],
    site: {
      slug: "anthropic",
      name: "Anthropic",
      summary: "Anthropic's Claude API, including the native Messages API.",
      siteCategory: "model_provider",
      homepageUrl: "https://www.anthropic.com",
      consoleUrl: "https://platform.claude.com",
      apiBaseUrl: "https://api.anthropic.com/v1",
      verificationStatus: "official_docs",
      updatedAt,
      allApiHub: bookmarkMetadata,
    },
  },
  {
    publicationStatus: "published",
    sources: ["https://ai.google.dev/gemini-api/docs/openai"],
    site: {
      slug: "google-gemini",
      name: "Google Gemini",
      summary:
        "Google's Gemini API; this entry uses its documented OpenAI compatibility endpoint.",
      siteCategory: "model_provider",
      homepageUrl: "https://ai.google.dev",
      consoleUrl: "https://aistudio.google.com",
      apiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      verificationStatus: "official_docs",
      updatedAt,
      allApiHub: bookmarkMetadata,
    },
  },
  {
    publicationStatus: "published",
    sources: ["https://openrouter.ai/docs/quickstart"],
    site: {
      slug: "openrouter",
      name: "OpenRouter",
      summary: "A unified API for accessing models from multiple providers.",
      siteCategory: "api_aggregator",
      homepageUrl: "https://openrouter.ai",
      consoleUrl: "https://openrouter.ai/activity",
      apiBaseUrl: "https://openrouter.ai/api/v1",
      verificationStatus: "official_docs",
      updatedAt,
      allApiHub: { ...bookmarkMetadata, siteType: "openrouter" },
    },
  },
  {
    publicationStatus: "published",
    sources: ["https://api-docs.deepseek.com"],
    site: {
      slug: "deepseek",
      name: "DeepSeek",
      summary: "DeepSeek's model API with an OpenAI-compatible request format.",
      siteCategory: "model_provider",
      homepageUrl: "https://www.deepseek.com",
      consoleUrl: "https://platform.deepseek.com",
      apiBaseUrl: "https://api.deepseek.com",
      verificationStatus: "official_docs",
      updatedAt,
      allApiHub: bookmarkMetadata,
    },
  },
  {
    publicationStatus: "published",
    sources: ["https://docs.siliconflow.cn/docs/userguide/quickstart"],
    site: {
      slug: "siliconflow",
      name: "SiliconFlow",
      summary:
        "SiliconFlow's China platform for hosted model inference with an OpenAI-compatible API.",
      siteCategory: "inference_platform",
      homepageUrl: "https://www.siliconflow.cn",
      consoleUrl: "https://cloud.siliconflow.cn",
      apiBaseUrl: "https://api.siliconflow.cn/v1",
      verificationStatus: "official_docs",
      updatedAt,
      allApiHub: bookmarkMetadata,
    },
  },
  {
    publicationStatus: "published",
    sources: ["https://console.groq.com/docs/openai"],
    site: {
      slug: "groq",
      name: "Groq",
      summary:
        "GroqCloud hosts model inference through a documented OpenAI-compatible endpoint.",
      siteCategory: "inference_platform",
      homepageUrl: "https://groq.com",
      consoleUrl: "https://console.groq.com",
      apiBaseUrl: "https://api.groq.com/openai/v1",
      verificationStatus: "official_docs",
      updatedAt,
      allApiHub: bookmarkMetadata,
    },
  },
  {
    publicationStatus: "published",
    sources: ["https://docs.together.ai/docs/inference/openai-compatibility"],
    site: {
      slug: "together-ai",
      name: "Together AI",
      summary:
        "Together AI's hosted model inference API with OpenAI client compatibility.",
      siteCategory: "inference_platform",
      homepageUrl: "https://www.together.ai",
      consoleUrl: "https://api.together.ai",
      apiBaseUrl: "https://api.together.ai/v1",
      verificationStatus: "official_docs",
      updatedAt,
      allApiHub: bookmarkMetadata,
    },
  },
];
