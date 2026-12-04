import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { AdminObservationBatch, AdminObservationQueueResponse } from "~/contracts/admin/observation-queue";
import en from "~/messages/en.json";
import { AdminAuthGate, ReauthDialog } from "./admin-auth";
import { BatchReceipt, type ReceiptGroups } from "./batch-receipt";
import { BatchDecisionDock, BatchSelectionHeader, SelectionCheckbox } from "./batch-selection";
import { QueuePagination } from "./queue-pagination";
import { adminTestIds as ids } from "./test-ids";

function app(node: React.ReactNode) {
  return render(<NextIntlClientProvider locale="en" messages={en}>{node}</NextIntlClientProvider>);
}

const pagination: AdminObservationQueueResponse["pagination"] = {
  page: 5, pageSize: 20, totalPages: 7, hasNextPage: true, hasPrevPage: true,
};
const batch = (batchId: string, domain?: string) => ({
  batchId,
  display: { domain },
}) as AdminObservationBatch;

describe("admin review primitives", () => {
  it("renders pagination gaps and reports page and size actions", async () => {
    const onPage = vi.fn();
    const onSize = vi.fn();
    const user = userEvent.setup();
    app(<QueuePagination pagination={pagination} total={121} disabled={false} onPage={onPage} onSize={onSize} />);
    expect(screen.getAllByText("…")).toHaveLength(1);
    await user.click(screen.getByTestId(ids.paginationPrev));
    await user.click(screen.getByTestId(ids.paginationPage(7)));
    fireEvent.change(screen.getByTestId(ids.paginationSize), { target: { value: "50" } });
    expect(onPage.mock.calls).toEqual([[4], [7]]);
    expect(onSize).toHaveBeenCalledWith(50);
  });

  it("shows loading, configured and unconfigured auth gates with token visibility controls", async () => {
    const onCheck = vi.fn();
    const onSubmit = vi.fn();
    app(<AdminAuthGate configured={null} checking={false} loading={false} error="" onCheck={onCheck} onSubmit={onSubmit} />);
    expect(screen.getByRole("status")).toBeVisible();

    app(<AdminAuthGate configured={false} checking onCheck={onCheck} loading={false} error="Offline" onSubmit={onSubmit} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Offline");
    expect(screen.getByRole("button", { name: "Checking…" })).toBeDisabled();

    const user = userEvent.setup();
    app(<AdminAuthGate configured onCheck={onCheck} checking={false} loading={false} error="Bad token" onSubmit={onSubmit} />);
    const token = screen.getByTestId(ids.tokenInput);
    expect(token).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show token" }));
    expect(token).toHaveAttribute("type", "text");
    await user.type(token, " valid ");
    await user.click(screen.getByTestId(ids.authSubmit));
    expect(onSubmit).toHaveBeenCalledWith("valid");
  });

  it("preserves interrupted batch progress through reauthentication and allows exit", async () => {
    const onSubmit = vi.fn();
    const onExit = vi.fn();
    const user = userEvent.setup();
    app(<ReauthDialog progress={{ done: 2, remaining: 3 }} error="" loading={false} onSubmit={onSubmit} onExit={onExit} />);
    expect(screen.getByTestId(ids.reauthDialog)).toHaveTextContent("2 processed, 3 still pending");
    await user.type(screen.getByTestId(ids.reauthTokenInput), "replacement-token");
    await user.click(screen.getByTestId(ids.reauthSubmit));
    expect(onSubmit).toHaveBeenCalledWith("replacement-token");
    await user.click(screen.getByTestId(ids.reauthExit));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it("renders reconciliation controls for mixed batch outcomes", async () => {
    const onClose = vi.fn();
    const onRetry = vi.fn();
    const onFilter = vi.fn();
    const onReject = vi.fn();
    const onRefresh = vi.fn();
    const groups: ReceiptGroups = {
      completed: [{ batch: batch("done", "done.example"), code: 200 }],
      conflict: [{ batch: batch("conflict", "conflict.example"), code: 409 }],
      blocked: [{ batch: batch("blocked", "blocked.example"), code: 422 }],
      temporary: [{ batch: batch("unknown"), code: "unknown" }],
    };
    const user = userEvent.setup();
    app(<BatchReceipt groups={groups} decision="approve" disabled={false} pending onClose={onClose} onRetry={onRetry} onFilter={onFilter} onReject={onReject} onRefresh={onRefresh} filtering={false} />);
    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.getByTestId(ids.batchReceiptGroup("completed"))).toHaveTextContent("done.example");
    await user.click(screen.getByText("Reject this batch"));
    expect(onReject).toHaveBeenCalledWith([groups.blocked[0]!.batch]);
    await user.click(screen.getByTestId(ids.batchReceiptRetry));
    await user.click(screen.getByTestId(ids.batchReceiptFilterFailed));
    await user.click(screen.getByTestId(ids.batchReceiptRefresh));
    await user.click(screen.getByTestId(ids.batchReceiptClose));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(onFilter).toHaveBeenCalledOnce();
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("supports mixed and page-wide selection plus the bulk decision dock", async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    app(<><SelectionCheckbox checked={false} mixed aria-label="One selected" onToggle={onToggle} /><BatchSelectionHeader pageCount={5} pageSelected={5} selected={5} total={30} disabled={false} canSelectPage expanded={false} onPage={vi.fn()} onScope={vi.fn()} /><BatchDecisionDock selected={5} publishable={3} secretBlocked={1} otherPages={2} disabled={false} viewingSelected onApprove={vi.fn()} onReject={vi.fn()} onClear={vi.fn()} onView={vi.fn()} /></>);
    const checkbox = screen.getByRole("checkbox", { name: "One selected" });
    expect(checkbox).toHaveAttribute("aria-checked", "mixed");
    fireEvent.keyDown(checkbox, { key: " ", shiftKey: true });
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(screen.getByTestId(ids.selectAllFiltered)).toBeEnabled();
    await user.click(screen.getByTestId(ids.batchApproveOpen));
    expect(screen.getByTestId(ids.batchDock)).toHaveTextContent("2 on other pages");
  });
});
