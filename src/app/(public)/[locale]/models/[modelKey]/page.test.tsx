import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { modelTestIds } from "~/components/models/test-ids";
import { ModelComparisonPanel } from "~/components/models/model-comparison-panel";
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
  getTranslations: async ({ locale, namespace }: { locale: "en" | "zh-cn"; namespace: "Models" | "Directory" | "PublicNav" }) =>
    createTranslator({ locale, messages: locale === "en" ? en : zhCN, namespace }),
}));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));

import ModelComparisonPage from "./page";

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

    const page = await ModelComparisonPage({
      params: Promise.resolve({ locale, modelKey: "example" }),
      searchParams: Promise.resolve({}),
    });
    render(
      <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : zhCN}>
        {page}
      </NextIntlClientProvider>,
    );

    for (const sectionId of [modelTestIds.comparableSection, modelTestIds.referenceSection]) {
      const [confirmedRow, unknownRow] = within(screen.getByTestId(sectionId)).getAllByRole("article");
      expect(confirmedRow).toHaveTextContent(confirmedLabel);
      expect(unknownRow).toHaveTextContent(unknownLabel);
      expect(unknownRow).not.toHaveTextContent(unexpectedEvidence);
    }
  });
});

describe("model comparison header", () => {
  it("filters unknown capability keys from the summary", async () => {
    const site = curatedDirectoryRecords[0]!.site;
    const offers: ModelOfferViewModel[] = [{
      site,
      comparable: true,
      age: "fresh",
      model: {
        modelKey: "example",
        displayName: "Example",
        family: "Example",
        capabilities: ["text"],
        routeModelId: "example-route",
        price: {
          currency: "USD",
          billingUnit: "per_1m_tokens",
          inputPer1M: 0.4,
          outputPer1M: 1.6,
          isComparableTokenPrice: true,
          observedAt: "2026-12-01T00:00:00.000Z",
          evidenceLevel: "listed",
        },
      },
    }];
    vi.mocked(readModelComparison).mockResolvedValue({
      offers,
      comparableOffers: offers,
      referenceOffers: [],
      siteCount: 1,
      capabilities: ["text", "unknown_capability"],
      currencies: [{ currency: "USD", offerCount: 1, siteCount: 1 }],
      primaryCurrency: "USD",
      generatedAt: "2026-12-02T00:00:00.000Z",
    });
    const page = await ModelComparisonPage({
      params: Promise.resolve({ locale: "en", modelKey: "example" }),
      searchParams: Promise.resolve({}),
    });
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        {page}
      </NextIntlClientProvider>,
    );
    const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(header).not.toHaveTextContent("unknown_capability");
    expect(header).toHaveTextContent("Text");
  });
});

describe("model comparison panel", () => {
  it("renders an em dash for an invalid observation date", () => {
    const site = curatedDirectoryRecords[0]!.site;
    const offers: ModelOfferViewModel[] = [{
      site,
      comparable: true,
      age: "fresh",
      model: {
        modelKey: "model",
        displayName: "Model",
        family: "Model",
        capabilities: [],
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
      },
    }];
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ModelComparisonPanel
          locale="en"
          siteCount={1}
          comparableOffers={offers}
          referenceOffers={[]}
          currencies={[{ currency: "USD", offerCount: 1, siteCount: 1 }]}
          primaryCurrency="USD"
          compareSlugs={[site.slug]}
          initialSort="input_asc"
          initialCurrency="USD"
          initialRange="90d"
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("time")).toHaveTextContent("—");
    expect(screen.queryByText("Invalid Date")).not.toBeInTheDocument();
  });

  it("filters currencies, restores all offers, changes ranges and sorts offers", async () => {
    const site = curatedDirectoryRecords[0]!.site;
    const makeOffer = (
      slug: string,
      currency: string,
      amount: number,
      age: ModelOfferViewModel["age"],
    ): ModelOfferViewModel => ({
      site: { ...site, slug },
      comparable: true,
      age,
      model: {
        modelKey: "model",
        displayName: "Model",
        family: "Model",
        capabilities: [],
        routeModelId: `${slug}-route`,
        price: {
          currency,
          billingUnit: "per_1m_tokens",
          inputPer1M: amount,
          outputPer1M: amount * 2,
          cacheReadPer1M: amount / 2,
          cacheWritePer1M: amount,
          isComparableTokenPrice: true,
          observedAt: "2026-12-01T00:00:00.000Z",
          evidenceLevel: "listed",
        },
      },
    });
    const offers = [
      makeOffer("usd-stale-low", "USD", 0.4, "outdated"),
      makeOffer("usd-fresh", "USD", 0.8, "fresh"),
      makeOffer("cny", "CNY", 2.8, "outdated"),
    ];
    const user = (await import("@testing-library/user-event")).default.setup();
    window.history.replaceState(null, "", "/en/models/model?keep=1");

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ModelComparisonPanel
          locale="en"
          siteCount={3}
          comparableOffers={offers}
          referenceOffers={[]}
          currencies={[
            { currency: "USD", offerCount: 2, siteCount: 2 },
            { currency: "CNY", offerCount: 1, siteCount: 1 },
          ]}
          primaryCurrency="USD"
          compareSlugs={[site.slug]}
          initialSort="input_asc"
          initialCurrency="USD"
          initialRange="90d"
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText(/in CNY hidden/)).toBeInTheDocument();
    expect(screen.queryByText("cny-route")).not.toBeInTheDocument();
    await user.click(screen.getByText("Show all currencies"));
    expect(screen.getByText("cny-route")).toBeVisible();
    expect(screen.getByText(/Lowest recent/)).toBeInTheDocument();
    await user.click(screen.getByTestId(modelTestIds.range("30d")));
    expect(screen.getByTestId(modelTestIds.range("30d"))).toHaveAttribute("aria-pressed", "true");
    expect(new URLSearchParams(window.location.search).get("range")).toBe("30d");
    await user.click(screen.getByTestId(modelTestIds.comparisonSort));
    await user.click(screen.getByTestId(modelTestIds.comparisonSortOption("output_asc")));
    expect(new URLSearchParams(window.location.search).get("sort")).toBe("output_asc");
    expect(new URLSearchParams(window.location.search).get("keep")).toBe("1");
  });
});
