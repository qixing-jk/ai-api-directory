import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { readAdminQueueFilters } from "~/contracts/admin/observation-queue";
import en from "~/messages/en.json";
import { QueueFilterBar, QueueSelect } from "./queue-filter-bar";
import { adminTestIds as ids } from "./test-ids";

function mount(
  options: { query?: string; disabled?: boolean } = {},
) {
  const onChange = vi.fn();
  const onReset = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <QueueFilterBar
        filters={readAdminQueueFilters(new URLSearchParams(options.query))}
        disabled={options.disabled ?? false}
        onChange={onChange}
        onReset={onReset}
      />
    </NextIntlClientProvider>,
  );
  return { onChange, onReset };
}

describe("admin queue filter bar", () => {
  it("submits search and removes active filters through stable controls", async () => {
    const user = userEvent.setup();
    const { onChange } = mount({ query: "kind=site&source=admin_import&range=7d&q=old" });

    await user.clear(screen.getByTestId(ids.searchInput));
    await user.type(screen.getByTestId(ids.searchInput), "  provider  ");
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenLastCalledWith({ q: "provider" }, true);

    await user.click(screen.getByTestId(ids.activeFilterChip("site")));
    expect(onChange).toHaveBeenLastCalledWith({
      q: "provider",
      kind: [],
    });
    await user.click(screen.getByTestId(ids.filterClearAll));
    expect(screen.getByTestId(ids.searchInput)).toHaveValue("");
  });

  it("applies drawer drafts, supports reset, and updates its active filter selection", async () => {
    const user = userEvent.setup();
    const { onChange } = mount({ query: "source=admin_import&kind=site" });

    await user.click(screen.getByTestId(ids.filterDrawerTrigger));
    const kind = screen.getByTestId(`${ids.filterKind}-site`);
    const drawer = screen.getByRole("dialog");
    expect(kind).toHaveAttribute("aria-pressed", "true");
    await user.click(kind);
    await user.selectOptions(within(drawer).getByTestId(ids.filterRange), "7d");
    await user.selectOptions(within(drawer).getByTestId(ids.paginationSize), "50");
    await user.click(screen.getByRole("button", { name: "Show results" }));
    expect(onChange).toHaveBeenLastCalledWith({
      q: "",
      kind: [],
      source: "admin_import",
      range: "7d",
      risk: "all",
      sort: "newest",
      pageSize: 50,
    });

    await user.click(screen.getByTestId(ids.filterDrawerTrigger));
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await user.click(screen.getByRole("button", { name: "Show results" }));
    expect(onChange).toHaveBeenLastCalledWith({
      q: "",
      kind: [],
      source: "all",
      range: "all",
      risk: "all",
      sort: "newest",
      pageSize: 20,
    });
  });

  it("focuses search with the slash shortcut and ignores typing contexts or disabled state", () => {
    mount();
    const search = screen.getByTestId(ids.searchInput);
    fireEvent.keyDown(window, { key: "/" });
    expect(search).toHaveFocus();

    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    fireEvent.keyDown(input, { key: "/" });
    expect(document.activeElement).toBe(input);
    input.remove();

    const { unmount } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <QueueFilterBar
          filters={readAdminQueueFilters(new URLSearchParams())}
          disabled
          onChange={vi.fn()}
          onReset={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    const disabledSearch = screen.getAllByTestId(ids.searchInput)[1]!;
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).not.toBe(disabledSearch);
    unmount();
  });

  it("ignores select values that are not represented by an option", () => {
    const onChange = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <QueueSelect
          label="Limit"
          value="20"
          testId="limit-select"
          options={[["20", "20"], ["50", "50"]] as const}
          onChange={onChange}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.change(screen.getByTestId("limit-select"), { target: { value: "invalid" } });
    expect(onChange).not.toHaveBeenCalled();
  });
});
