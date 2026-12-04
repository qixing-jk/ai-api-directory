import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";
import { SiteComparison } from "~/components/compare/site-comparison";
import { ModelCoverage } from "~/components/compare/model-coverage";
import { CompareMatrix } from "~/components/compare/compare-matrix";
import { compareFocusStorageKey } from "~/components/compare/compare-slots";
import { compareTestIds as ids } from "~/components/compare/test-ids";
import en from "~/messages/en.json";
import { readSiteComparisonContext } from "~/server/directory/site-comparison";

vi.mock("server-only", () => ({}));
vi.mock("~/i18n/navigation", () => ({
  Link: ({
    locale,
    href,
    ...props
  }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    locale: string;
    href:
      | string
      | {
          pathname: string;
          params?: { slug?: string; modelKey?: string };
          query?: Record<string, string>;
          hash?: string;
        };
  }) => {
    const path =
      typeof href === "string"
        ? href
        : href.pathname
            .replace("[slug]", href.params?.slug ?? "")
            .replace("[modelKey]", href.params?.modelKey ?? "");
    const query =
      typeof href === "string" || !href.query
        ? ""
        : `?${new URLSearchParams(href.query).toString()}`;
    return <a href={`/${locale}${path}${query}`} {...props} />;
  },
}));

async function renderWorkspace(search = "") {
  const context = await readSiteComparisonContext(
    "en",
    new URLSearchParams(search),
  );
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <SiteComparison context={context} locale="en" />
    </NextIntlClientProvider>,
  );
  return context;
}

describe("site comparison workspace", () => {
  it("starts with empty slots, presets and no matrix", async () => {
    await renderWorkspace();
    expect(screen.getByTestId(ids.workspaceEmpty)).toBeVisible();
    expect(screen.getByTestId(ids.slotPickerTrigger(0))).toBeVisible();
    expect(screen.getByTestId(ids.slotPickerTrigger(1))).toBeVisible();
    expect(screen.getByTestId(ids.slotSearch(0))).toHaveFocus();
    expect(screen.queryByTestId(ids.desktopMatrix)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Compare sites",
    );
  });

  it("renders one column of real data plus a guide for a single site", async () => {
    const context = await renderWorkspace("sites=openai");
    expect(context.view?.sites).toHaveLength(1);
    expect(screen.getByTestId(ids.oneSiteGuide)).toBeVisible();
    expect(screen.getByTestId(ids.slotPickerTrigger(1))).toBeVisible();
    expect(screen.getByTestId(ids.slotSearch(1))).toHaveFocus();
    const desktop = screen.getByTestId(ids.desktopMatrix);
    expect(within(desktop).getByTestId(ids.siteColumn("openai"))).toBeVisible();
    expect(
      desktop.querySelector('img[src*="/brand-marks/openai.webp"]'),
    ).not.toBeNull();
    expect(within(desktop).getAllByRole("row").length).toBeGreaterThan(10);
    expect(screen.getByTestId(ids.summary)).toHaveTextContent("1/4");
    const suggestion = document.querySelector<HTMLAnchorElement>(
      '[data-testid^="site-compare-suggestion-"]',
    );
    expect(suggestion).not.toBeNull();
    expect(suggestion!.getAttribute("href")).toContain("sites=openai");
  });

  it("auto-focuses the next empty slot, filters it and shows hub compatibility", async () => {
    const user = userEvent.setup();
    await renderWorkspace("sites=openai");
    const search = screen.getByTestId(ids.slotSearch(1));
    expect(search).toHaveFocus();
    await user.type(search, "deepseek");
    const option = screen.getByTestId(ids.slotOption(1, "deepseek"));
    expect(option).toHaveAttribute(
      "href",
      expect.stringContaining("sites=openai%2Cdeepseek"),
    );
    expect(within(option).getByText("Bookmark only")).toBeVisible();
    expect(screen.queryByTestId(ids.slotOption(1, "openai"))).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId(ids.slotPickerPanel(1))).not.toBeInTheDocument();
  });

  it("offers swap, reorder and remove actions on each filled slot", async () => {
    await renderWorkspace("sites=openai,deepseek,anthropic");
    expect(screen.getByTestId(ids.slotSwap(0))).toBeVisible();
    expect(screen.getByTestId(ids.slotRemove(1))).toHaveAttribute(
      "href",
      expect.stringContaining("sites=openai%2Canthropic"),
    );
    expect(screen.getByTestId(ids.slotMoveRight(0))).toHaveAttribute(
      "href",
      expect.stringContaining("sites=deepseek%2Copenai%2Canthropic"),
    );
    expect(screen.getByTestId(ids.slotMoveLeft(0))).toBeDisabled();
    expect(screen.getByTestId(ids.slotMoveRight(2))).toBeDisabled();
  });

  it("restores focus after slot changes and treats unavailable session storage as optional", async () => {
    await renderWorkspace("sites=openai,deepseek");
    fireEvent.click(screen.getByTestId(ids.slotMoveRight(0)));
    expect(sessionStorage.getItem(compareFocusStorageKey)).toBe(ids.slot(1));

    fireEvent.click(screen.getByTestId(ids.slotRemove(1)));
    expect(sessionStorage.getItem(compareFocusStorageKey)).toBe(ids.slot(0));

    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is unavailable");
    });
    expect(() => fireEvent.click(screen.getByTestId(ids.slotRemove(0)))).not.toThrow();
    setItem.mockRestore();
  });

  it("renders desktop and mobile matrices and toggles differences only", async () => {
    await renderWorkspace("sites=openai,deepseek");
    const desktop = screen.getByTestId(ids.desktopMatrix);
    const mobile = screen.getByTestId(ids.mobileMatrix);
    expect(desktop).toHaveClass("hidden", "md:block");
    expect(mobile).toHaveClass("md:hidden");
    expect(
      within(desktop).getByRole("rowheader", { name: /Website/ }),
    ).toBeVisible();
    const diff = screen.getByTestId(ids.diffToggle);
    expect(diff).toHaveAttribute("aria-checked", "false");
    expect(diff).toHaveAttribute("href", expect.stringContaining("diff=1"));
  });

  it("hides identical rows and collapses fully identical groups when differences only is on", async () => {
    await renderWorkspace("sites=openai,deepseek&diff=1");
    const desktop = screen.getByTestId(ids.desktopMatrix);
    expect(
      within(desktop).queryByRole("rowheader", { name: /All API Hub support/ }),
    ).not.toBeInTheDocument();
    expect(
      within(desktop).getByRole("rowheader", { name: /Website/ }),
    ).toBeVisible();
    expect(screen.getByTestId(ids.diffToggle)).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByTestId(ids.diffHidden)).toHaveTextContent("hidden");
  });

  it("filters model coverage in place", async () => {
    const user = userEvent.setup();
    const coverage = {
      sites: [
        { slug: "openai", name: "OpenAI", hasModels: true },
        { slug: "groq", name: "Groq", hasModels: true },
      ],
      notices: { sitesWithoutModels: [] },
      coverage: {
        filter: "all",
        totalModels: 2,
        sharedModels: 1,
        uniqueModels: 1,
        initialCount: 60,
        rows: [
          {
            modelKey: "mixed-currency-model",
            displayName: "Mixed currency model",
            family: "Mixed",
            coveredSiteCount: 2,
            cells: [
              { offered: true, primary: "$0.40 in", secondary: "$1.60 out", unitLabel: "/ 1M" },
              { offered: true, primary: "CNY 2.80 in", secondary: "CNY 9.60 out", unitLabel: "/ 1M" },
            ],
          },
          {
            modelKey: "other-model",
            displayName: "Other model",
            family: "Other",
            coveredSiteCount: 1,
            cells: [{ offered: true, primary: "$1.00 in" }, { offered: false, notOfferedLabel: "Not offered" }],
          },
        ],
      },
    } as unknown as Parameters<typeof ModelCoverage>[0]["view"];
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ModelCoverage view={coverage} locale="en" />
      </NextIntlClientProvider>,
    );
    const section = screen.getByTestId(ids.coverageSection);
    expect(
      section.querySelector('img[src*="/brand-marks/openai.webp"]'),
    ).not.toBeNull();
    expect(within(section).getAllByTestId(ids.coverageRow)).toHaveLength(4);
    const search = within(section).getByTestId(ids.coverageSearch);
    await user.type(search, "mixed-currency-model");
    expect(within(section).getAllByTestId(ids.coverageRow)).toHaveLength(2);
    expect(within(section).getAllByText("Mixed currency model").length).toBeGreaterThan(0);
    await user.clear(search);
    await user.type(search, "no-such-model");
    expect(within(section).getByText("No matching models")).toBeVisible();
  });

  it("collapses fully identical groups and expands them on demand", async () => {
    const user = userEvent.setup();
    const view = {
      sites: [
        {
          slug: "openai",
          name: "OpenAI",
          hostname: "openai.com",
          hubSupport: "bookmark_only",
          verification: "official_docs",
          endpoints: [{ kind: "homepage", url: "https://openai.com" }],
        },
        {
          slug: "groq",
          name: "Groq",
          hostname: "groq.com",
          hubSupport: "bookmark_only",
          verification: "official_docs",
          endpoints: [{ kind: "homepage", url: "https://groq.com" }],
        },
      ],
      sections: [
        {
          key: "verification",
          title: "Verification",
          sameRowCount: 1,
          notes: [],
          rows: [
            {
              key: "reviewed",
              label: "Last reviewed",
              same: true,
              values: [{ display: "2026-12-01" }, { display: "2026-12-01" }],
            },
          ],
        },
      ],
    } as unknown as Parameters<typeof CompareMatrix>[0]["view"];
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CompareMatrix view={view} locale="en" differencesOnly />
      </NextIntlClientProvider>,
    );
    const collapsed = screen.getAllByTestId(ids.collapsedGroup("verification"));
    expect(collapsed).toHaveLength(2);
    expect(screen.queryByRole("rowheader", { name: /Last reviewed/ })).not.toBeInTheDocument();
    await user.click(collapsed[0]!);
    expect(screen.getByRole("rowheader", { name: /Last reviewed/ })).toBeVisible();
  });

  it("shows the empty coverage state when the selected sites publish no models", async () => {
    await renderWorkspace("sites=openai,deepseek");
    const coverage = screen.getByTestId(ids.coverageSection);
    expect(within(coverage).getByTestId(ids.empty)).toBeVisible();
    expect(
      within(coverage).getByText("OpenAI has no published models."),
    ).toBeVisible();
  });
});
