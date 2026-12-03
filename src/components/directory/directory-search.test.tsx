import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "~/messages/en.json";
import { DirectorySearch } from "./directory-search";
import { directoryTestIds as ids } from "./test-ids";

function mount(onSearch = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <DirectorySearch query="initial" onSearch={onSearch} />
    </NextIntlClientProvider>,
  );
  return onSearch;
}

afterEach(() => vi.useRealTimers());

describe("directory search", () => {
  it("debounces trimmed input, submits immediately and clears on Escape", () => {
    vi.useFakeTimers();
    const onSearch = mount();
    const search = screen.getByTestId(ids.search);

    fireEvent.change(search, { target: { value: "  groq  " } });
    act(() => vi.advanceTimersByTime(249));
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onSearch).toHaveBeenLastCalledWith("groq", true);

    fireEvent.change(search, { target: { value: "  openai  " } });
    fireEvent.submit(search.closest("form")!);
    expect(onSearch).toHaveBeenLastCalledWith("openai");
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledTimes(2);

    fireEvent.change(search, { target: { value: "discard" } });
    fireEvent.keyDown(search, { key: "Escape" });
    expect(search).not.toHaveFocus();
    expect(onSearch).toHaveBeenLastCalledWith("");
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledTimes(3);
  });

  it("supports slash and command shortcuts only outside editing and open dialogs", () => {
    mount();
    const search = screen.getByTestId(ids.search);
    const dispatch = (target: EventTarget, init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
      target.dispatchEvent(event);
      return event;
    };

    expect(dispatch(window, { key: "/" }).defaultPrevented).toBe(true);
    expect(search).toHaveFocus();
    search.blur();
    expect(dispatch(window, { key: "k", ctrlKey: true }).defaultPrevented).toBe(true);
    search.blur();
    expect(dispatch(window, { key: "k", metaKey: true }).defaultPrevented).toBe(true);

    const input = document.createElement("input");
    document.body.append(input);
    expect(dispatch(input, { key: "/" }).defaultPrevented).toBe(false);
    input.remove();
    expect(dispatch(window, { key: "/", altKey: true }).defaultPrevented).toBe(false);
    expect(dispatch(window, { key: "/", isComposing: true }).defaultPrevented).toBe(false);
    expect(dispatch(window, { key: "x", ctrlKey: true }).defaultPrevented).toBe(false);

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-state", "open");
    document.body.append(dialog);
    expect(dispatch(window, { key: "/" }).defaultPrevented).toBe(false);
    dialog.remove();
  });
});
