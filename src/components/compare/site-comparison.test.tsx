import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";
import { SiteComparison } from "~/components/compare/site-comparison";
import { SiteComparisonPicker } from "~/components/compare/compare-picker";
import { compareTestIds as ids } from "~/components/compare/test-ids";
import en from "~/messages/en.json";
import {
  readSiteComparison,
  readSiteComparisonContext,
} from "~/server/directory/site-comparison";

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

async function renderComparison(
  slugs: string[],
  differencesOnly = false,
) {
  const view = (await readSiteComparison("en", slugs, { differencesOnly }))!;
  const context = await readSiteComparisonContext(
    "en",
    new URLSearchParams(`sites=${slugs.join(",")}${differencesOnly ? "&diff=1" : ""}`),
  );
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <SiteComparison
        view={view}
        choices={context.choices}
        locale="en"
      />
    </NextIntlClientProvider>,
  );
  return view;
}

describe("site comparison page", () => {
  it("renders one desktop table and one mobile list from the same view model", async () => {
    const view = await renderComparison(["openai", "groq"]);
    const desktop = screen.getByTestId(ids.desktopMatrix);
    const mobile = screen.getByTestId(ids.mobileMatrix);
    expect(desktop).toHaveClass("hidden", "md:block");
    expect(mobile).toHaveClass("md:hidden");
    expect(
      within(desktop).getByTestId(ids.siteColumn("openai")),
    ).toHaveTextContent("OpenAI");
    expect(within(desktop).getAllByRole("row").length).toBeGreaterThan(10);
    expect(
      within(mobile).getByRole("heading", { name: "At a glance" }),
    ).toBeVisible();
    expect(view.sections).toHaveLength(4);
    expect(screen.getByTestId(ids.summary)).toHaveTextContent("0/0");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Compare sites",
    );
  });

  it("hides rows that are identical for every site when differences only is on", async () => {
    await renderComparison(["openai", "groq"], true);
    const desktop = screen.getByTestId(ids.desktopMatrix);
    expect(
      within(desktop).queryByRole("rowheader", { name: /All API Hub support/ }),
    ).not.toBeInTheDocument();
    expect(
      within(desktop).getByRole("rowheader", { name: /Website/ }),
    ).toBeVisible();
    expect(
      screen.getByTestId(ids.diffToggle).closest("a"),
    ).toHaveAttribute("aria-current", "true");
  });

  it("shows the empty coverage state when the selected sites publish no models", async () => {
    await renderComparison(["openai", "groq"]);
    const coverage = screen.getByTestId(ids.coverageSection);
    expect(within(coverage).getByTestId(ids.empty)).toBeVisible();
    expect(
      within(coverage).getByText("OpenAI has no published models."),
    ).toBeVisible();
  });

  it("renders an actionable picker with one selected site", async () => {
    const context = await readSiteComparisonContext(
      "en",
      new URLSearchParams("sites=groq"),
    );
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <SiteComparisonPicker context={context} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId(ids.picker)).toBeVisible();
    expect(screen.getByTestId(ids.pickerOption("groq"))).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId(ids.pickerSubmit)).toBeDisabled();
    expect(
      screen.getByText("One site selected. Choose one more to start comparing."),
    ).toBeVisible();
  });
});
