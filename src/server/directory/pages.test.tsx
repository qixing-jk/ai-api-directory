import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DirectoryBrowser } from "~/components/directory/directory-browser";
import { directoryTestIds as ids } from "~/components/directory/test-ids";
import en from "~/messages/en.json";
import type { AnchorHTMLAttributes } from "react";
import { readDirectoryViewModel } from "./presentation";
import { readSiteDetailViewModel } from "./presentation";
import { SiteDetail } from "~/components/directory/site-detail";
import PublicError from "~/app/(public)/[locale]/error";
import userEvent from "@testing-library/user-event";

vi.mock("server-only", () => ({}));
const navigation = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(navigation.query),
  usePathname: () => "/en",
}));
vi.mock("~/i18n/navigation", () => ({
  Link: ({
    locale,
    href,
    ...props
  }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    locale: string;
    href:
      string | { pathname: string; params: { slug: string }; hash?: string };
  }) => (
    <a
      href={`/${locale}${typeof href === "string" ? href : href.pathname.replace("[slug]", href.params.slug)}`}
      {...props}
    />
  ),
}));

describe("public directory presentation", () => {
  beforeEach(() => {
    navigation.query = "";
  });
  it("renders the eight published services with honest verification and compatibility", async () => {
    const model = await readDirectoryViewModel("en");
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={model} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByTestId(ids.row)).toHaveLength(8);
    expect(screen.getByTestId(ids.detail("openai"))).toHaveAttribute(
      "href",
      "/en/sites/openai",
    );
    expect(screen.getByTestId(ids.detail("groq"))).toBeVisible();
    expect(
      within(screen.getByTestId(ids.results)).getAllByText("Bookmark only"),
    ).toHaveLength(8);
    expect(screen.getAllByText("Official docs · not API tested")).toHaveLength(
      8,
    );
  });

  it("combines keyword, category and Hub filters from the URL", async () => {
    navigation.query = "q=GROQ&type=inference_platform&hub=bookmark_only";
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser
          model={await readDirectoryViewModel("en")}
          locale="en"
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByTestId(ids.row)).toHaveLength(1);
    expect(screen.getByTestId(ids.detail("groq"))).toBeVisible();
    expect(screen.getByTestId(ids.search)).toHaveValue("GROQ");
  });

  it("shows the same filtered services in comparison view with their API paths", async () => {
    navigation.query = "q=groq&view=table";
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser
          model={await readDirectoryViewModel("en")}
          locale="en"
        />
      </NextIntlClientProvider>,
    );
    const table = screen.getByRole("table");
    expect(within(table).getAllByTestId(ids.row)).toHaveLength(1);
    expect(within(table).getByTestId(ids.detail("groq"))).toBeVisible();
    expect(
      within(table).getByText("https://api.groq.com/openai/v1"),
    ).toBeVisible();
    expect(screen.getByRole("tab", { selected: true })).toHaveAttribute(
      "data-testid",
      ids.view("table"),
    );
  });

  it("distinguishes an empty filter from an unpublished directory", async () => {
    navigation.query = "hub=full_account";
    const model = await readDirectoryViewModel("en");
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={model} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.queryAllByTestId(ids.row)).toHaveLength(0);
    expect(screen.getByTestId(ids.clear)).toBeVisible();
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={{ ...model, sites: [] }} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByTestId(ids.clear)).not.toBeInTheDocument();
    expect(screen.getByTestId(ids.retry)).toBeVisible();
  });

  it("accepts a complete public homepage URL as a search keyword", async () => {
    navigation.query = "q=https%3A%2F%2Fopenai.com";
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser
          model={await readDirectoryViewModel("en")}
          locale="en"
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByTestId(ids.row)).toHaveLength(1);
    expect(screen.getByTestId(ids.detail("openai"))).toBeVisible();
  });

  it("shows full endpoint paths, reviewed sources and a single-site export on detail", async () => {
    const model = await readSiteDetailViewModel("en", "groq");
    expect(model).toBeDefined();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <SiteDetail model={model!} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId(ids.endpoint("api"))).toHaveAttribute(
      "href",
      "https://api.groq.com/openai/v1",
    );
    expect(
      screen.getByRole("link", { name: /console.groq.com\/docs\/openai/ }),
    ).toBeVisible();
    expect(JSON.parse(model!.importJson)).toMatchObject({
      schemaVersion: "1",
      sites: [{ slug: "groq", apiBaseUrl: "https://api.groq.com/openai/v1" }],
    });
    expect(await readSiteDetailViewModel("en", "unpublished-site")).toBeNull();
  });

  it("shows protocol evidence separately from recorded All API Hub support", async () => {
    const model = await readSiteDetailViewModel("en", "openrouter");
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <SiteDetail model={model!} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId(ids.protocol)).toHaveTextContent(
      "OpenAI-compatible",
    );
    const matrix = within(screen.getByTestId(ids.integration));
    expect(matrix.getByText("openrouter")).toBeVisible();
    expect(matrix.getByText("none")).toBeVisible();
    expect(matrix.getByText("Bookmark only")).toBeVisible();
    expect(
      within(screen.getByTestId(ids.ledger)).getByRole("time"),
    ).toHaveAttribute("datetime", "2026-12-01T00:00:00.000Z");
  });

  it("offers retry after a data error without exposing internal error details", async () => {
    const reset = vi.fn();
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <PublicError
          error={Object.assign(new Error("SQL secret unpublished-site"), {
            digest: "private-id",
          })}
          reset={reset}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId(ids.unavailable)).toBeVisible();
    expect(
      screen.queryByText(/SQL|private-id|unpublished-site/),
    ).not.toBeInTheDocument();
    await user.click(screen.getByTestId(ids.retry));
    expect(reset).toHaveBeenCalledOnce();
  });
});
