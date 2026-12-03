import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { modelTestIds } from "~/components/models/test-ids";
import en from "~/messages/en.json";
import zhCN from "~/messages/zh-cn.json";
import { curatedDirectoryRecords } from "~/server/directory/curated";
import { readModelComparison } from "~/server/directory/model-presentation";
import type { ModelOfferViewModel } from "~/view-models/models";

vi.mock("~/components/navigation/app-link", () => ({ AppLink: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock("~/components/directory/brand-mark", () => ({ BrandMark: () => <span>Brand</span> }));
vi.mock("~/components/directory/site-badges", () => ({ HubBadge: () => <span>Hub</span> }));
vi.mock("~/components/directory/copy-control", () => ({ CopyControl: () => <button>Copy</button> }));
vi.mock("~/features/directory/import-dialog", () => ({ DirectoryImportDialog: () => null }));
vi.mock("~/server/directory/model-presentation", () => ({ readModelComparison: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ locale, namespace }: { locale: "en" | "zh-cn"; namespace: "Models" | "Directory" }) =>
    createTranslator({ locale, messages: locale === "en" ? en : zhCN, namespace }),
}));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));

import ModelComparisonPage, { OfferRow } from "./page";

describe("model comparison page", () => {
  it.each([
    ["en", "Manually confirmed", "Evidence unknown"],
    ["zh-cn", "人工确认", "证据未知"],
  ] as const)("localizes confirmed and unknown evidence for both offer sections in %s", async (locale, confirmedLabel, unknownLabel) => {
    const unexpectedEvidence = "new_evidence_level" as NonNullable<ModelOfferViewModel["model"]["price"]>["evidenceLevel"];
    const makeOffers = (pricing: { billingUnit: "per_1m_tokens"; inputPer1M: number } | { billingUnit: "per_request"; requestFee: number }) => {
      const comparable = pricing.billingUnit === "per_1m_tokens";
      return (["manually_confirmed", unexpectedEvidence] as const).map((evidenceLevel, index): ModelOfferViewModel => ({
        site: curatedDirectoryRecords[0]!.site,
        comparable,
        age: "fresh",
        model: {
          modelKey: "example",
          displayName: "Example",
          family: "Example",
          capabilities: [],
          routeModelId: `${pricing.billingUnit}-${index}`,
          price: {
            ...pricing,
            currency: "USD",
            isComparableTokenPrice: comparable,
            observedAt: "2026-12-01T00:00:00.000Z",
            evidenceLevel,
          },
        },
      }));
    };
    const comparableOffers = makeOffers({ billingUnit: "per_1m_tokens", inputPer1M: 0.4 });
    const referenceOffers = makeOffers({ billingUnit: "per_request", requestFee: 0.02 });
    vi.mocked(readModelComparison).mockResolvedValue({
      offers: [...comparableOffers, ...referenceOffers],
      comparableOffers,
      referenceOffers,
      siteCount: 1,
      capabilities: [],
      currencies: [{ currency: "USD", offerCount: 2, siteCount: 1 }],
      primaryCurrency: "USD",
      generatedAt: "2026-12-02T00:00:00.000Z",
    });

    render(await ModelComparisonPage({
      params: Promise.resolve({ locale, modelKey: "example" }),
      searchParams: Promise.resolve({}),
    }));

    for (const sectionId of [modelTestIds.comparableSection, modelTestIds.referenceSection]) {
      const [confirmedRow, unknownRow] = within(screen.getByTestId(sectionId)).getAllByRole("article");
      expect(confirmedRow).toHaveTextContent(confirmedLabel);
      expect(unknownRow).toHaveTextContent(unknownLabel);
      expect(unknownRow).not.toHaveTextContent(unexpectedEvidence);
    }
  });
});

describe("model comparison offer row", () => {
  it("renders an em dash for an invalid observation date", () => {
    const site = {
      slug: "example",
      name: "Example",
      allApiHub: { supportStatus: "bookmark_only" },
    } as unknown as Parameters<typeof OfferRow>[0]["site"];
    const model = {
      modelKey: "model",
      routeModelId: "route-model",
      price: {
        currency: "USD",
        billingUnit: "per_1m_tokens",
        inputPer1M: 0.4,
        outputPer1M: 1.6,
        isComparableTokenPrice: true,
        observedAt: "not-a-date",
        evidenceLevel: "listed",
      },
    } as unknown as Parameters<typeof OfferRow>[0]["model"];

    render(<OfferRow site={site} model={model} age="fresh" locale="en" labels={{
      staleAging: ">30d", staleOutdated: "Outdated (>90d)", details: "Details", notComparable: "Not comparable",
      pricesUnavailable: "Prices unavailable", input: "Input", output: "Output", perRequestUnit: "/ request",
      billing: "per 1M tokens", evidence: "Listed", cacheRead: "Cache read", cacheWrite: "Cache write",
      requestFee: "Request fee", minimumRecharge: "Minimum recharge", copyRouteId: "Copy route ID", copiedRouteId: "Copied",
    }} />);

    expect(screen.getByRole("time")).toHaveTextContent("—");
  });
});
