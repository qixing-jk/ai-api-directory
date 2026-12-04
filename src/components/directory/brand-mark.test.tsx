import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandMark } from "./brand-mark";

describe("BrandMark", () => {
  it("renders the self-hosted icon with a stable fallback when it fails", async () => {
    const { container } = render(<BrandMark slug="openai" name="OpenAI" />);

    const mark = container.firstElementChild;
    const image = container.querySelector("img");
    if (!image) throw new Error("BrandMark image was not rendered");

    expect(mark).toHaveClass("size-10");
    expect(image.getAttribute("src")).toMatch(/\/brand-marks\/openai\.webp$/);
    expect(image).toHaveAttribute("width", "64");
    expect(screen.getByText("OA")).toBeInTheDocument();
    expect(mark).toHaveClass("bg-white");

    fireEvent.load(image);

    await waitFor(() => expect(screen.queryByText("OA")).not.toBeInTheDocument());

    fireEvent.error(image);

    expect(image).not.toBeInTheDocument();
    expect(mark).toHaveClass("size-10");
    expect(mark).toHaveClass("from-surface-muted");
    expect(screen.getByText("OA")).toBeVisible();
  });

  it("uses a single-character fallback for compact marks and unknown sites", () => {
    const { container } = render(
      <BrandMark
        slug="unknown-site"
        name="Unknown Site"
        className="size-4 rounded-full border-0 text-[7px]"
        compact
      />,
    );

    expect(container.firstElementChild).toHaveClass("from-surface-muted");
    expect(screen.getByText("U")).toBeVisible();
    expect(document.querySelector("img")).toBeNull();
  });

  it("keeps compact official icons nearly full-bleed at 16 pixels", async () => {
    const { container } = render(
      <BrandMark
        slug="anthropic"
        name="Anthropic"
        className="size-4 rounded-full border-0 text-[7px]"
        compact
      />,
    );
    const mark = container.firstElementChild;
    const image = container.querySelector("img");

    expect(mark).toHaveClass("size-4", "rounded-full", "border-0");
    expect(image).toHaveClass("p-px");

    fireEvent.load(image!);

    await waitFor(() => expect(screen.queryByText("A")).not.toBeInTheDocument());
  });
});
