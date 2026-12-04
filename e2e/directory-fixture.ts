import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

const price = {
  currency: "USD",
  billingUnit: "per_1m_tokens",
  inputPer1M: 0.4,
  outputPer1M: 1.6,
  isComparableTokenPrice: true,
  observedAt: "2026-12-01T00:00:00.000Z",
  evidenceLevel: "listed",
};

export const directoryFixture = {
  batchId: "27777777-7777-4777-8777-777777777777",
  review: {
    status: "approved",
    reviewer: "e2e-fixture",
    reviewedAt: "2026-12-02T00:00:00.000Z",
    reason: "Reviewed public model pricing fixture",
    publication: {
      reviewer: "e2e-fixture",
      publishedAt: "2026-12-02T00:00:00.000Z",
    },
  },
  projection: {
    version: 1,
    records: [
      {
        site: {
          slug: "openai",
          name: "OpenAI",
          summary: "OpenAI's developer API for its language and multimodal models.",
          siteCategory: "model_provider",
          homepageUrl: "https://openai.com",
          consoleUrl: "https://platform.openai.com",
          apiBaseUrl: "https://api.openai.com/v1",
          verificationStatus: "official_docs",
          updatedAt: "2026-12-02T00:00:00.000Z",
          allApiHub: {
            siteType: "unknown",
            supportStatus: "bookmark_only",
            defaultAuthType: "none",
          },
          models: [
            {
              modelKey: "gpt-4-1-mini",
              displayName: "GPT-4.1 mini",
              family: "GPT-4.1",
              contextWindow: 1000000,
              capabilities: ["text", "vision"],
              routeModelId: "gpt-4.1-mini",
              price,
            },
            {
              modelKey: "gpt-4-1-mini",
              displayName: "GPT-4.1 mini",
              family: "GPT-4.1",
              contextWindow: 1000000,
              capabilities: ["text", "vision"],
              routeModelId: "gpt-4.1-mini-fast",
              price: { ...price, inputPer1M: 0.8, outputPer1M: 2.4, observedAt: "2026-12-02T00:00:00.000Z" },
            },
            {
              modelKey: "gpt-no-price",
              displayName: "Model without published price",
              family: "GPT-4.1",
              capabilities: ["text", "unknown_capability"],
              routeModelId: "gpt-without-price",
            },
            {
              modelKey: "request-priced",
              displayName: "Request-priced model",
              family: "GPT-4.1",
              capabilities: ["audio"],
              routeModelId: "gpt-request-priced",
              price: {
                currency: "USD",
                billingUnit: "per_request",
                requestFee: 0.02,
                isComparableTokenPrice: false,
                observedAt: "2026-12-01T00:00:00.000Z",
                evidenceLevel: "listed",
              },
            },
            {
              modelKey: "mixed-currency-model",
              displayName: "Mixed currency model",
              family: "GPT-4.1",
              capabilities: ["text"],
              routeModelId: "mixed-currency-usd",
              price: { ...price, outputPer1M: 1.4 },
            },
            {
              modelKey: "not-directly-comparable",
              displayName: "Non-comparable token price",
              family: "GPT-4.1",
              capabilities: ["text"],
              routeModelId: "gpt-4.1-custom-price",
              price: { ...price, inputPer1M: 0.25, isComparableTokenPrice: false },
            },
            {
              modelKey: "aging-observation",
              displayName: "Aging observation model",
              family: "GPT-4.1",
              contextWindow: 32768,
              capabilities: ["text"],
              routeModelId: "aging-model",
              price: { ...price, outputPer1M: 1.3, observedAt: "2026-10-15T00:00:00.000Z" },
            },
            {
              modelKey: "outdated-observation",
              displayName: "Outdated observation model",
              family: "GPT-4.1",
              capabilities: ["text"],
              routeModelId: "outdated-model",
              price: { ...price, observedAt: "2026-08-01T00:00:00.000Z" },
            },
            {
              modelKey: "empty-price-fields",
              displayName: "Empty public price fields",
              family: "GPT-4.1",
              capabilities: ["text"],
              routeModelId: "empty-price-fields",
              price: {
                currency: "USD",
                billingUnit: "per_1m_tokens",
                isComparableTokenPrice: true,
                observedAt: "2026-12-01T00:00:00.000Z",
                evidenceLevel: "listed",
              },
            },
          ],
        },
        sources: ["https://developers.openai.com/api/pricing/"],
      },
      {
        site: {
          slug: "google-gemini",
          name: "Google Gemini",
          summary: "Google Gemini model API.",
          siteCategory: "model_provider",
          homepageUrl: "https://ai.google.dev",
          consoleUrl: "https://aistudio.google.com",
          apiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
          verificationStatus: "official_docs",
          updatedAt: "2026-12-02T00:00:00.000Z",
          allApiHub: { siteType: "google-gemini", supportStatus: "bookmark_only", defaultAuthType: "access_token" },
          models: [{
            modelKey: "mixed-currency-model",
            displayName: "Mixed currency model",
            family: "GPT-4.1",
            capabilities: ["text"],
            routeModelId: "mixed-currency-cny",
            price: { ...price, currency: "CNY", inputPer1M: 2.8, outputPer1M: 9.6 },
          }],
        },
        sources: ["https://ai.google.dev/pricing"],
      },
    ],
  },
};

/**
 * Writes the reviewed directory fixture that the local observation store reads.
 * Every e2e worker writes identical content, so a concurrently installed file
 * is treated as success instead of a failure.
 */
export async function writeDirectoryFixture() {
  const reviewDirectory = join(
    process.cwd(),
    "playwright-report",
    "phase2-models",
    "observation-store",
    "reviews",
  );
  await mkdir(reviewDirectory, { recursive: true });
  const fixturePath = join(reviewDirectory, "1.json");
  const temporary = join(reviewDirectory, `1.${process.pid}.tmp`);
  await writeFile(temporary, JSON.stringify(directoryFixture, null, 2), "utf8");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await rename(temporary, fixturePath);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EPERM" && code !== "EBUSY" && code !== "EEXIST") throw error;
      try {
        JSON.parse(await readFile(fixturePath, "utf8"));
        await unlink(temporary).catch(() => undefined);
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
      }
    }
  }
}
