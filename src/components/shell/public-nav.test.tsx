import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";
import { PublicNav } from "~/components/shell/public-nav";

const navigation = vi.hoisted(() => ({ pathname: "/compare" }));

vi.mock("~/i18n/navigation", () => ({
  usePathname: () => navigation.pathname,
}));
vi.mock("~/components/navigation/app-link", () => ({
  AppLink: ({
    href,
    locale,
    ...props
  }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    href: string;
    locale: string;
  }) => <a href={`/${locale}${href}`} {...props} />,
}));

const labels = {
  sites: "Sites",
  models: "Models",
  compare: "Compare",
  navigation: "Primary navigation",
};

describe("PublicNav", () => {
  it("marks Compare current on the comparison route", () => {
    navigation.pathname = "/compare";
    render(<PublicNav locale="en" labels={labels} />);
    expect(screen.getByRole("link", { name: "Compare" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Sites" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("marks Models current only on model routes", () => {
    navigation.pathname = "/models/[modelKey]";
    render(<PublicNav locale="en" labels={labels} />);
    expect(screen.getByRole("link", { name: "Models" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Sites" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("renders all three primary destinations on mobile too", () => {
    navigation.pathname = "/";
    render(<PublicNav locale="en" labels={labels} mobile />);
    expect(screen.getByRole("link", { name: "Sites" })).toHaveAttribute(
      "href",
      "/en/",
    );
    expect(screen.getByRole("link", { name: "Models" })).toHaveAttribute(
      "href",
      "/en/models",
    );
    expect(screen.getByRole("link", { name: "Compare" })).toHaveAttribute(
      "href",
      "/en/compare",
    );
  });
});
