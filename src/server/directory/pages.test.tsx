import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DirectoryBrowser } from "~/components/directory/directory-browser";
import { directoryTestIds as ids } from "~/components/directory/test-ids";
import { directoryCompareTestIds as compareIds } from "~/components/compare/test-ids";
import en from "~/messages/en.json";
import zhCN from "~/messages/zh-cn.json";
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
  useRouter: () => ({ refresh: vi.fn() }),
}));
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
    const hash = typeof href === "string" ? "" : href.hash ? `#${href.hash}` : "";
    return <a href={`/${locale}${path}${query}${hash}`} {...props} />;
  },
}));

describe("public directory presentation", () => {
  beforeEach(() => {
    navigation.query = "";
    window.history.replaceState(null, "", "/en");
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

  it("applies and removes mobile filters while keeping the URL query canonical", async () => {
    const user = userEvent.setup();
    const source = await readDirectoryViewModel("en");
    const model = { ...source, sites: source.sites.map((site, index) => index ? site : { ...site, capabilities: ["text"] }) };
    const capability = "text";
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={model} locale="en" />
      </NextIntlClientProvider>,
    );
    await user.click(screen.getByTestId(ids.drawerTrigger));
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.click(screen.getAllByTestId(ids.filterOptionFor("type", "inference_platform")).at(-1)!);
    await user.click(screen.getAllByTestId(ids.filterOptionFor("cap", capability)).at(-1)!);
    await user.click(screen.getByTestId(ids.filterApply));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    navigation.query = `type=inference_platform&cap=${capability}`;
    rerender(<NextIntlClientProvider locale="en" messages={en}><DirectoryBrowser model={model} locale="en" /></NextIntlClientProvider>);
    expect(screen.getByTestId(ids.removeFilter("type"))).toBeVisible();
    await user.click(screen.getByTestId(ids.removeFilter("type")));
    expect(new URLSearchParams(window.location.search).has("type")).toBe(false);
  });

  it("resets draft filters without changing the committed query until apply", async () => {
    navigation.query = "type=inference_platform&cap=text";
    const user = userEvent.setup();
    const source = await readDirectoryViewModel("en");
    const model = { ...source, sites: source.sites.map((site, index) => index ? site : { ...site, capabilities: ["text"] }) };
    const capability = "text";
    navigation.query = `type=inference_platform&cap=${capability}`;
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={model} locale="en" />
      </NextIntlClientProvider>,
    );
    await user.click(screen.getByTestId(ids.drawerTrigger));
    await user.click(screen.getByTestId(ids.filterReset));
    expect(screen.getByTestId(ids.filterOptionFor("type", "inference_platform"))).toHaveAttribute("aria-pressed", "false");
    expect(new URLSearchParams(window.location.search).get("type")).toBe("inference_platform");
    await user.click(screen.getByTestId(ids.filterApply));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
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

  it("renders published model prices on the site detail page", async () => {
    const model = await readSiteDetailViewModel("en", "openai");
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <SiteDetail
          model={{
            ...model!,
            models: [
              {
                modelKey: "gpt-4-1-mini",
                displayName: "GPT-4.1 mini",
                family: "GPT-4.1",
                routeModelId: "gpt-4.1-mini",
                capabilities: ["text", "vision"],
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
            ],
          }}
          locale="en"
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId(ids.models)).toBeVisible();
    expect(screen.getByText("GPT-4.1 mini")).toBeVisible();
    expect(screen.getByText(/\$0\.40/)).toBeVisible();
    expect(screen.getByText(/\$1\.60/)).toBeVisible();
    expect(screen.getAllByText("/ 1M tokens")).toHaveLength(2);
    expect(within(screen.getByTestId(ids.models)).getByRole("time")).toHaveAttribute(
      "datetime",
      "2026-12-01T00:00:00.000Z",
    );
  });

  it("localizes model capabilities and describes missing or incomparable prices", async () => {
    const model = await readSiteDetailViewModel("en", "openai");
    const baseModel = model!.models[0];
    render(
      <NextIntlClientProvider locale="zh-CN" messages={zhCN}>
        <SiteDetail
          model={{
            ...model!,
            models: [
              {
                ...baseModel,
                capabilities: ["text", "vision", "future_capability"],
                price: undefined,
              },
              {
                ...baseModel,
                modelKey: "request-priced",
                displayName: "Request priced",
                capabilities: [],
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
                ...baseModel,
                modelKey: "no-price-values",
                displayName: "Model with empty price values",
                capabilities: [],
                price: {
                  currency: "USD",
                  billingUnit: "ratio_multiplier",
                  isComparableTokenPrice: false,
                  observedAt: "2026-12-01T00:00:00.000Z",
                  evidenceLevel: "listed",
                },
              },
            ],
          }}
          locale="zh-cn"
        />
      </NextIntlClientProvider>,
    );

    const models = screen.getByTestId(ids.models);
    expect(models).toHaveTextContent("文本");
    expect(models).toHaveTextContent("视觉");
    expect(models).toHaveTextContent("future_capability");
    expect(within(models).getAllByText(/^暂无公开价格/)).toHaveLength(2);
    expect(models).toHaveTextContent("US$0.02 / 请求");
    expect(models).toHaveTextContent("不同站点不可直接比价");
    expect(within(models).getAllByRole("time")[0]).toHaveTextContent("2026年12月1日");
    expect(models.querySelectorAll("dl")).toHaveLength(1);
    expect(within(models).getByRole("heading", { name: "模型与价格" })).toBeVisible();
  });

  it("omits the models section when the site has no model data", async () => {
    const model = await readSiteDetailViewModel("en", "openai");
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <SiteDetail model={{ ...model!, models: [] }} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByTestId(ids.models)).not.toBeInTheDocument();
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


  it("enters site comparison mode with a URL-backed selection tray", async () => {
    navigation.query = "select=1&sites=openai,groq";
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={await readDirectoryViewModel("en")} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId(compareIds.toggle)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const tray = screen.getByTestId(compareIds.tray);
    expect(tray).toHaveTextContent("2/4 selected");
    expect(within(tray).getByTestId(compareIds.status)).toHaveTextContent(
      "Ready to compare 2 sites",
    );
    expect(
      within(tray).getByTestId(compareIds.submit).getAttribute("href"),
    ).toContain("/en/compare?sites=openai%2Cgroq");
    expect(screen.getByTestId(compareIds.selection("openai"))).toBeChecked();
    expect(screen.getByTestId(compareIds.selection("groq"))).toBeChecked();
    expect(screen.getByTestId(compareIds.selection("openai")).closest("label")).toBeTruthy();
  });

  it("disables unselected checkboxes once four sites are chosen", async () => {
    navigation.query = "select=1&sites=openai,groq,siliconflow,deepseek";
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={await readDirectoryViewModel("en")} locale="en" />
      </NextIntlClientProvider>,
    );
    const tray = screen.getByTestId(compareIds.tray);
    expect(tray).toHaveTextContent("4/4 selected");
    expect(screen.getByTestId(compareIds.maxHint)).toBeVisible();
    expect(screen.getByTestId(compareIds.selection("anthropic"))).toBeDisabled();
    expect(screen.getByTestId(compareIds.selection("openai"))).toBeEnabled();
  });

  it("warns when filters hide part of the selection and keeps the selection", async () => {
    navigation.query = "select=1&sites=openai,groq&q=groq";
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={await readDirectoryViewModel("en")} locale="en" />
      </NextIntlClientProvider>,
    );
    const notice = screen.getByTestId(compareIds.hiddenNotice);
    expect(notice).toHaveTextContent("1 selected site is hidden");
    expect(screen.getByTestId(compareIds.showSelected)).toBeVisible();
    expect(screen.getByTestId(compareIds.selection("groq"))).toBeChecked();
    expect(screen.getAllByTestId(ids.row)).toHaveLength(1);
  });

  it("adds a checkbox column to the table view only while selecting", async () => {
    navigation.query = "select=1&sites=openai&view=table";
    const model = await readDirectoryViewModel("en");
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={model} locale="en" />
      </NextIntlClientProvider>,
    );
    const table = screen.getByRole("table");
    expect(within(table).getByTestId(compareIds.selection("openai"))).toBeChecked();
    navigation.query = "view=table";
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryBrowser model={model} locale="en" />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByTestId(compareIds.selection("openai"))).not.toBeInTheDocument();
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
