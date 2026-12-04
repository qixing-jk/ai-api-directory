import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";
import { LocaleSwitcher } from "~/components/shell/locale-switcher";
import { shellTestIds } from "~/components/shell/test-ids";

vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => (key: string) =>
    `${namespace}.${key}`,
}));

vi.mock("~/components/navigation/app-link", () => ({
  AppLink: ({
    href,
    locale,
    ...props
  }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    href: string | { pathname: string; query?: Record<string, string> };
    locale: string;
  }) => <a href={`/${locale}${typeof href === "string" ? href : `${href.pathname}?${new URLSearchParams(href.query).toString()}`}`} {...props} />,
}));

const navigation = vi.hoisted(() => ({
  pathname: "/models",
  search: "q=GPT-4.1",
}));

vi.mock("~/i18n/navigation", () => ({
  usePathname: () => navigation.pathname,
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

describe("LocaleSwitcher", () => {
  it("exposes stable selectors for the trigger and locale options", async () => {
    const user = userEvent.setup();
    render(<LocaleSwitcher currentLocale="zh-cn" />);

    expect(
      screen
        .getByTestId(shellTestIds.localeMenuTrigger)
        .getAttribute("aria-label"),
    ).toBe("PublicNav.language: 简体中文");

    await user.click(screen.getByTestId(shellTestIds.localeMenuTrigger));

    expect(screen.getByText("PublicNav.language")).toBeTruthy();
    expect(
      screen
        .getByTestId(shellTestIds.localeMenuOption("zh-cn"))
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(
      screen
        .getByTestId(shellTestIds.localeMenuOption("en"))
        .getAttribute("href"),
    ).toBe("/en/models?q=GPT-4.1");
  });

  it("opens without hiding page content from assistive technology", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <main data-testid="page-content">Page content</main>
        <LocaleSwitcher currentLocale="en" />
      </div>,
    );

    await user.click(screen.getByTestId(shellTestIds.localeMenuTrigger));
    expect(await screen.findByRole("menu")).toBeTruthy();
    // A navigation menu must not apply aria-hidden to the page: doing so while
    // the page is still hydrating mutates server-rendered nodes and triggers a
    // hydration mismatch.
    expect(
      screen.getByTestId("page-content").closest('[aria-hidden="true"]'),
    ).toBeNull();
    expect(document.querySelector('[data-aria-hidden="true"]')).toBeNull();
  });

  it("keeps the comparison path and query when switching languages", async () => {
    navigation.pathname = "/compare";
    navigation.search = "sites=openai,groq&diff=1";
    const user = userEvent.setup();
    render(<LocaleSwitcher currentLocale="en" />);
    await user.click(screen.getByTestId(shellTestIds.localeMenuTrigger));
    expect(
      screen
        .getByTestId(shellTestIds.localeMenuOption("zh-cn"))
        .getAttribute("href"),
    ).toBe("/zh-cn/compare?sites=openai%2Cgroq&diff=1");
    navigation.pathname = "/models";
    navigation.search = "q=GPT-4.1";
  });
});
