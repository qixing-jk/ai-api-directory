import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "~/messages/en.json";
import { CopyControl } from "./copy-control";
import { directoryTestIds as ids } from "./test-ids";

describe("copy public JSON", () => {
  it("copies the exact supplied payload and confirms completion", async () => {
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CopyControl kind="json" text={'{"sites":[]}'} testId={ids.copyJson} />
      </NextIntlClientProvider>,
    );
    await user.click(screen.getByTestId(ids.copyJson));
    expect(await navigator.clipboard.readText()).toBe('{"sites":[]}');
    expect(screen.getByRole("status")).toHaveTextContent("Import JSON copied");
  });
  it("selects a manual copy field when clipboard permission is denied", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("private clipboard exception"),
    );
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CopyControl kind="json" text={'{"sites":[]}'} testId={ids.copyJson} />
      </NextIntlClientProvider>,
    );
    await user.click(screen.getByTestId(ids.copyJson));
    const field = screen.getByTestId(ids.manualCopy) as HTMLTextAreaElement;
    expect(field).toHaveValue('{"sites":[]}');
    expect(field).toHaveFocus();
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(12);
    expect(
      screen.queryByText("private clipboard exception"),
    ).not.toBeInTheDocument();
  });
});
