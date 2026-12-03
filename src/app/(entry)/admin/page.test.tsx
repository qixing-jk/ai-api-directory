import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "~/messages/en.json";
import { adminTestIds as ids } from "~/components/admin/test-ids";
import AdminPage from "./page";

function mount() {
  return render(<NextIntlClientProvider locale="en" messages={en}><AdminPage /></NextIntlClientProvider>);
}

describe("admin review workspace", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ configured: true }))
      .mockResolvedValueOnce(Response.json({ batches: [], stats: { batches: { pending: 0, approved: 0, rejected: 0 } } })));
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

  it("reports a status network failure without claiming the server is unconfigured", async () => {
    vi.mocked(fetch).mockReset();
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("offline"));
    mount();
    expect(await screen.findByTestId("admin-auth-error")).toHaveTextContent("Verification is temporarily unavailable");
    expect(screen.queryByTestId("admin-unconfigured")).not.toBeInTheDocument();
  });
});
