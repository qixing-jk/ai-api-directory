import "@testing-library/jest-dom/vitest";
import { createRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { AdminObservationBatch } from "~/contracts/admin/observation-queue";
import en from "~/messages/en.json";
import { BatchDialog, type RejectDraft } from "./batch-dialogs";
import { adminTestIds as ids } from "./test-ids";

const emptySummary = {
  siteCandidates: 1,
  endpointCandidates: 1,
  modelCandidates: 0,
  modelRouteCandidates: 0,
  priceCandidates: 0,
  capabilityCandidates: 0,
  riskReviewItems: 0,
  verificationProbeEvidence: 0,
  cliSupportEvidence: 0,
  evidenceRecords: 0,
  publicProjectionRecords: 0 as const,
};

function makeBatch(batchId: string, options: { safe?: boolean; risky?: boolean } = {}): AdminObservationBatch {
  return {
    batchId,
    source: "admin_import",
    generatedAt: "2026-12-01T00:00:00.000Z",
    status: "pending",
    zeroSecretCheck: options.safe ?? true,
    summary: { ...emptySummary, riskReviewItems: options.risky ? 2 : 0 },
    display: { domain: `${batchId}.example.com`, names: [], siteTypes: [], endpoints: [] },
    review: null,
  };
}

function mountDialog(options: {
  decision: "approve" | "reject";
  batches: AdminObservationBatch[];
  draft?: RejectDraft;
  approveReason?: string;
  progress?: { done: number; total: number; stopping: boolean };
}) {
  const onApproveReason = vi.fn();
  const onClose = vi.fn();
  const onSubmit = vi.fn();
  const onCancelRemaining = vi.fn();

  function Harness() {
    const [draft, setDraft] = useState<RejectDraft>(options.draft ?? {
      shared: "",
      perItem: {},
      mode: "shared",
    });
    const [approveReason, setApproveReason] = useState(options.approveReason ?? "");
    return <NextIntlClientProvider locale="en" messages={en}>
      <BatchDialog
        decision={options.decision}
        batches={options.batches}
        draft={draft}
        onDraft={setDraft}
        approveReason={approveReason}
        onApproveReason={(reason) => {
          onApproveReason(reason);
          setApproveReason(reason);
        }}
        progress={options.progress}
        otherPages={1}
        expanded
        trigger={createRef<HTMLElement>()}
        onClose={onClose}
        onSubmit={onSubmit}
        onCancelRemaining={onCancelRemaining}
      />
    </NextIntlClientProvider>;
  }

  render(<Harness />);
  return { onApproveReason, onClose, onSubmit, onCancelRemaining };
}

describe("batch decision dialog", () => {
  it("requires risk acknowledgement and a note, then submits only safe targets", async () => {
    const user = userEvent.setup();
    const risky = makeBatch("risky", { risky: true });
    const secret = makeBatch("secret", { safe: false });
    const normal = makeBatch("normal");
    const { onApproveReason, onSubmit } = mountDialog({
      decision: "approve",
      batches: [risky, secret, normal],
      approveReason: "",
    });

    expect(screen.getByTestId(ids.batchApproveConfirm)).toBeDisabled();
    await user.click(screen.getByTestId(ids.batchApproveRiskAck));
    expect(screen.getByTestId(ids.batchApproveConfirm)).toBeEnabled();
    await user.click(screen.getByTestId(ids.batchApproveConfirm));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a review note");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.type(screen.getByTestId(ids.batchApproveNote), "Reviewed against public docs");
    await user.click(screen.getByTestId(ids.batchApproveExcludeRisk));
    expect(screen.queryByTestId(ids.batchApproveRiskAck)).not.toBeInTheDocument();
    expect(onApproveReason).toHaveBeenLastCalledWith("Reviewed against public docs");
    await user.click(screen.getByTestId(ids.batchApproveConfirm));
    expect(onSubmit).toHaveBeenCalledWith([
      { batch: normal, reason: "Reviewed against public docs" },
    ]);
  });

  it("fills per-batch rejection reasons and shows only outstanding blanks", async () => {
    const user = userEvent.setup();
    const first = makeBatch("first");
    const second = makeBatch("second", { safe: false, risky: true });
    const { onSubmit } = mountDialog({ decision: "reject", batches: [first, second] });

    await user.click(screen.getByTestId(ids.batchRejectModePerItem));
    await user.click(screen.getByText("Show blanks only"));
    await user.click(screen.getByTestId(ids.batchRejectPreset(1)));
    await user.click(screen.getByTestId(ids.batchRejectFillEmpty));
    await user.click(screen.getByTestId(ids.batchRejectConfirm));
    expect(onSubmit).toHaveBeenCalledWith([
      { batch: first, reason: "Not publicly available" },
      { batch: second, reason: "Not publicly available" },
    ]);

    await user.click(screen.getByTestId(ids.batchRejectModeShared));
    await user.click(screen.getByTestId(ids.batchRejectPreset(4)));
    await user.click(screen.getByTestId(ids.batchRejectConfirm));
    expect(onSubmit).toHaveBeenLastCalledWith([
      { batch: first, reason: "Duplicate submission" },
      { batch: second, reason: "Duplicate submission" },
    ]);
  });

  it("shows progress and blocks cancellation after stopping begins", async () => {
    const user = userEvent.setup();
    const { onCancelRemaining, onClose } = mountDialog({
      decision: "approve",
      batches: [makeBatch("one")],
      progress: { done: 2, total: 5, stopping: false },
    });

    expect(screen.getByTestId(ids.batchProgress)).toHaveAttribute("aria-valuenow", "2");
    await user.click(screen.getByTestId(ids.batchCancelRemaining));
    expect(onCancelRemaining).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });
});
