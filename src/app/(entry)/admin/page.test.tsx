import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "~/messages/en.json";
import { adminTestIds as ids } from "~/components/admin/test-ids";
import AdminPage from "./page";

function mount() {
  return render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC"><AdminPage /></NextIntlClientProvider>);
}

describe("admin review workspace", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, "", "/admin");
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ configured: true }))
      .mockResolvedValueOnce(Response.json({ batches: [], stats: { batches: { pending: 0, approved: 0, rejected: 0 } } })));
  });

  it("keeps and applies a search typed just before switching review tabs", async () => {
    const emptyQueue = { batches: [], stats: { batches: { pending: 0, approved: 0, rejected: 0 } } };
    vi.mocked(fetch).mockImplementation(async () => Response.json(emptyQueue));
    localStorage.setItem("admin-review-token", "valid");
    mount();
    const search = await screen.findByTestId(ids.searchInput);
    vi.useFakeTimers();
    try {
      fireEvent.change(search, { target: { value: "demo" } });
      expect(new URLSearchParams(window.location.search).has("q")).toBe(false);

      await act(async () => {
        fireEvent.keyDown(screen.getByTestId(ids.tabApproved), { key: "Enter" });
      });
      expect(screen.getByTestId(ids.tabApproved)).toHaveAttribute("aria-selected", "true");
      expect(screen.getByTestId(ids.searchInput)).toHaveValue("demo");

      await act(() => vi.advanceTimersByTimeAsync(300));
      const params = new URLSearchParams(window.location.search);
      expect(params.get("status")).toBe("approved");
      expect(params.get("q")).toBe("demo");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the review queue behind a token gate and reports invalid credentials", async () => {
    vi.mocked(fetch).mockReset();
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ configured: true }))
      .mockResolvedValueOnce(Response.json({ error: "admin_access_denied" }, { status: 403 }));
    const user = userEvent.setup();
    mount();
    await user.type(await screen.findByLabelText("Access token"), "wrong-token");
    await user.click(screen.getByTestId("admin-auth-submit"));
    expect(await screen.findByTestId("admin-auth-error")).toHaveTextContent("Access token is invalid");
    expect(screen.queryByText("Candidate review queue")).not.toBeInTheDocument();
  });

  it("shows server configuration state and pending queue empty state", async () => {
    vi.mocked(fetch).mockReset();
    vi.mocked(fetch).mockResolvedValue(Response.json({ configured: false }));
    mount();
    expect(await screen.findByTestId("admin-unconfigured")).toHaveTextContent("Admin login is not enabled");
    vi.mocked(fetch).mockReset();
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ configured: true }))
      .mockResolvedValueOnce(Response.json({ batches: [], stats: { batches: { pending: 0, approved: 0, rejected: 0 } } }));
    localStorage.setItem("admin-review-token", "valid");
    mount();
    expect(await screen.findByText("No pending candidate batches")).toBeVisible();
  });

  it("recovers from a network failure during login", async () => {
    vi.mocked(fetch).mockReset();
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ configured: true }))
      .mockRejectedValueOnce(new TypeError("offline"));
    const user = userEvent.setup();
    mount();
    await user.type(await screen.findByLabelText("Access token"), "offline-token");
    await user.click(screen.getByTestId("admin-auth-submit"));
    expect(await screen.findByTestId("admin-auth-error")).toHaveTextContent("Verification is temporarily unavailable");
    expect(screen.getByTestId("admin-auth-submit")).toBeEnabled();
  });

  it("keeps rejection reason and shows a failed decision inside the dialog", async () => {
    vi.mocked(fetch).mockReset();
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ configured: true }))
      .mockResolvedValueOnce(Response.json({ batches: [{
        batchId: "batch-1", source: "test", generatedAt: "2026-12-01T00:00:00Z", status: "pending",
        review: null, summary: { riskReviewItems: 0 }, zeroSecretCheck: true,
        entries: [{ kind: "site", payload: { origin: "https://example.com", displayName: "Example" } }],
      }], stats: { batches: { pending: 1, approved: 0, rejected: 0 } } }))
      .mockRejectedValueOnce(new TypeError("offline"));
    const user = userEvent.setup();
    mount();
    await user.type(await screen.findByLabelText("Access token"), "valid-token");
    await user.click(screen.getByTestId(ids.authSubmit));
    await user.click(await screen.findByTestId(ids.rejectButton("batch-1")));
    const reason = screen.getByTestId("admin-reject-reason");
    await user.type(reason, "Needs more evidence");
    await user.click(screen.getByTestId("admin-reject-confirm"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Could not submit the review");
    expect(reason).toHaveValue("Needs more evidence");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps a conflicting single review in the queue and explains the stale decision", async () => {
    const batch = {
      batchId: "conflicting-batch", source: "admin_import", generatedAt: "2026-12-01T00:00:00Z", status: "pending",
      zeroSecretCheck: true, review: null, summary: { riskReviewItems: 0 },
      display: { domain: "example.com", names: ["Example"], siteTypes: ["aggregator"], endpoints: [] },
      entries: [{ kind: "site", payload: { origin: "https://example.com", displayName: "Example" } }],
    };
    vi.mocked(fetch).mockReset().mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/admin/status") return Response.json({ configured: true });
      if (url.endsWith("/decision")) return Response.json({ error: "observation_conflict" }, { status: 409 });
      return Response.json({ batches: [batch], stats: { batches: { pending: 1, approved: 0, rejected: 0 }, filteredTotal: 1 } });
    });
    localStorage.setItem("admin-review-token", "valid");
    const user = userEvent.setup();
    mount();

    await user.click(await screen.findByTestId(ids.approveButton(batch.batchId)));

    expect(await screen.findByRole("status")).toHaveTextContent("This batch changed state");
    expect(screen.getByTestId(ids.batchCard(batch.batchId))).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reports a status network failure without claiming the server is unconfigured", async () => {
    vi.mocked(fetch).mockReset();
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("offline"));
    mount();
    expect(await screen.findByTestId("admin-auth-error")).toHaveTextContent("Verification is temporarily unavailable");
    expect(screen.queryByTestId("admin-unconfigured")).not.toBeInTheDocument();
  });

  it("dismisses the receipt while the reviewed tab is still loading", async () => {
    const batchId = "reviewed-batch";
    const stats = { batches: { pending: 1, approved: 0, rejected: 0 } };
    vi.mocked(fetch).mockReset()
      .mockResolvedValueOnce(Response.json({ configured: true }))
      .mockResolvedValueOnce(Response.json({ stats, batches: [{
        batchId, status: "pending", source: "admin_import", generatedAt: "2026-12-01T00:00:00Z",
        zeroSecretCheck: true, review: null, summary: {}, entries: [],
      }] }))
      .mockResolvedValueOnce(Response.json({ results: [{ batchId, ok: true, status: "rejected" }] }))
      .mockResolvedValueOnce(Response.json({ stats, batches: [] }))
      .mockImplementationOnce(() => new Promise<Response>(() => {}));
    const user = userEvent.setup();
    localStorage.setItem("admin-review-token", "valid");
    mount();
    await user.click(await screen.findByTestId(ids.batchCheckbox(batchId)));
    await user.click(screen.getByTestId(ids.batchRejectOpen));
    await user.type(screen.getByTestId(ids.batchRejectSharedInput), "Duplicate");
    await user.click(screen.getByTestId(ids.batchRejectConfirm));
    await screen.findByTestId(ids.batchReceipt);
    await user.click(screen.getByTestId(ids.tabRejected));
    await user.click(screen.getByTestId(ids.batchReceiptClose));
    expect(screen.queryByTestId(ids.batchReceipt)).not.toBeInTheDocument();
  });

  it("approves a selected batch and reports the confirmed receipt", async () => {
    const batchId = "approved-batch";
    const queue = {
      batches: [{
        batchId, source: "admin_import", generatedAt: "2026-12-01T00:00:00Z", status: "pending",
        zeroSecretCheck: true, review: null, summary: { riskReviewItems: 0 },
        display: { domain: "example.com", names: ["Example"], siteTypes: ["model_provider"], endpoints: [] },
        entries: [{ kind: "site", payload: { origin: "https://example.com", displayName: "Example" } }],
      }],
      stats: { batches: { pending: 1, approved: 0, rejected: 0 }, filteredTotal: 1 },
    };
    let submitted = false;
    vi.mocked(fetch).mockReset().mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/admin/status") return Response.json({ configured: true });
      if (url.includes("/batch-decision")) {
        submitted = true;
        return Response.json({ results: [{ batchId, ok: true, statusCode: 200 }] });
      }
      return Response.json(submitted ? { ...queue, batches: [] } : queue);
    });
    localStorage.setItem("admin-review-token", "valid");
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByTestId(ids.batchCheckbox(batchId)));
    await user.click(screen.getByTestId(ids.batchApproveOpen));
    await user.click(screen.getByTestId(ids.batchApproveConfirm));
    expect(await screen.findByTestId(ids.batchReceipt)).toHaveTextContent("Published 1 batches");
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/batch-decision"), expect.objectContaining({ method: "POST" }));
  });

  it("publishes a reviewed selection and reports its completed batch result", async () => {
    const batchId = "bulk-approved-batch";
    const batch = {
      batchId, source: "admin_import", generatedAt: "2026-12-01T00:00:00Z", status: "pending",
      zeroSecretCheck: true, review: null, summary: { riskReviewItems: 0 },
      display: { domain: "example.com", names: ["Example"], siteTypes: ["aggregator"], endpoints: [] },
      entries: [{ kind: "site", payload: { origin: "https://example.com", displayName: "Example" } }],
    };
    let published = false;
    vi.mocked(fetch).mockReset().mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/admin/status") return Response.json({ configured: true });
      if (url.includes("/batch-decision")) {
        published = true;
        return Response.json({ results: [{ batchId, ok: true, statusCode: 200 }] });
      }
      return Response.json({
        batches: published ? [] : [batch],
        stats: { batches: { pending: published ? 0 : 1, approved: published ? 1 : 0, rejected: 0 }, filteredTotal: published ? 0 : 1 },
      });
    });
    localStorage.setItem("admin-review-token", "valid");
    const user = userEvent.setup();
    mount();

    await user.click(await screen.findByTestId(ids.batchCheckbox(batchId)));
    await user.click(screen.getByTestId(ids.batchApproveOpen));
    await user.click(screen.getByTestId(ids.batchApproveConfirm));

    expect(await screen.findByTestId(ids.batchReceipt)).toHaveTextContent("Published 1 batches");
    expect(screen.getByTestId(ids.batchReceiptGroup("completed"))).toHaveTextContent("example.com");
    expect(screen.queryByTestId(ids.batchDock)).not.toBeInTheDocument();
  });

  it("previews the filtered review scope before selecting batches across pages", async () => {
    const batches = ["scope-batch-1", "scope-batch-2"].map((batchId) => ({
      batchId, source: "admin_import", generatedAt: "2026-12-01T00:00:00Z", status: "pending",
      zeroSecretCheck: true, review: null, summary: { riskReviewItems: 0 },
      display: { domain: `${batchId}.example`, names: [batchId], siteTypes: ["aggregator"], endpoints: [] },
      entries: [{ kind: "site", payload: { origin: `https://${batchId}.example`, displayName: batchId } }],
    }));
    const response = (items: typeof batches) => ({
      batches: items,
      stats: { batches: { pending: 2, approved: 0, rejected: 0 }, filteredTotal: 2 },
      pagination: { page: 1, pageSize: 20, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      matchingSelection: items.map(({ batchId }) => batchId),
    });
    vi.mocked(fetch).mockReset().mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/admin/status") return Response.json({ configured: true });
      if (url.includes("pageSize=50")) return Response.json(response(batches));
      return Response.json(response(batches.slice(0, 1)));
    });
    localStorage.setItem("admin-review-token", "valid");
    const user = userEvent.setup();
    mount();

    await user.click(await screen.findByTestId(ids.selectAllPage));
    await user.click(await screen.findByTestId(ids.selectAllFiltered));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Select the first 2 of 2 matching batches");
    await user.click(screen.getByTestId(ids.selectFilteredConfirm));

    expect(await screen.findByTestId(ids.batchCheckbox(batches[0].batchId))).toBeChecked();
    expect(screen.getByTestId(ids.batchDock)).toHaveTextContent("2");
  });
});
