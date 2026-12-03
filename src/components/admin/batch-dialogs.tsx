import { useTranslations } from "next-intl";
import { useState, type FormEvent, type RefObject } from "react";
import {
  maxAdminReasonLength, type AdminObservationBatch,
} from "~/contracts/admin/observation-queue";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { adminTestIds as ids } from "./test-ids";

type Drafts = Record<string, string>;
export type RejectDraft = { shared: string; perItem: Drafts; mode: "shared" | "perItem" };
type Decision = "approve" | "reject";
type Progress = { done: number; total: number; stopping: boolean };

const reasonClass = "block w-full rounded-md border bg-transparent p-2 text-sm focus-visible:outline-2 focus-visible:outline-focus aria-invalid:border-danger";

export function BatchDialog({ decision, batches, draft, onDraft, approveReason, onApproveReason, progress, otherPages, expanded, trigger, onClose, onSubmit, onCancelRemaining }: {
  decision: Decision;
  batches: AdminObservationBatch[];
  draft: RejectDraft;
  onDraft: (draft: RejectDraft) => void;
  approveReason: string;
  onApproveReason: (reason: string) => void;
  progress?: Progress;
  otherPages: number;
  expanded: boolean;
  trigger: RefObject<HTMLElement | null>;
  onClose: () => void;
  onSubmit: (items: { batch: AdminObservationBatch; reason: string }[]) => void;
  onCancelRemaining: () => void;
}) {
  const t = useTranslations("Admin");
  const [excludeRisk, setExcludeRisk] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [blankIds, setBlankIds] = useState<Set<string> | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [fillReason, setFillReason] = useState("");
  const approval = decision === "approve";
  const safe = batches.filter((batch) => batch.zeroSecretCheck);
  const risky = safe.filter((batch) => batch.summary.riskReviewItems > 0);
  const targets = approval ? excludeRisk ? safe.filter((batch) => !batch.summary.riskReviewItems) : safe : batches;
  const mode = draft.mode;
  const shared = draft.shared;
  const presets = t.raw("rejectDialog.presets") as string[];
  const valueFor = (batchId: string) => draft.perItem[batchId] ?? shared;
  const missing = targets.filter(({ batchId }) => !valueFor(batchId).trim());
  const shown = blankIds ? targets.filter(({ batchId }) => blankIds.has(batchId)) : targets;
  const chooseReason = (reason: string) => {
    if (mode === "shared") onDraft({ ...draft, shared: reason });
    else setFillReason(reason);
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (progress || !targets.length || (approval && risky.length && !excludeRisk && !acknowledged)) return;
    const items = targets.map((batch) => ({
      batch,
      reason: (approval ? approveReason : mode === "shared" ? shared : valueFor(batch.batchId)).trim(),
    }));
    const firstMissing = items.find(({ reason }) => !reason || reason.length > maxAdminReasonLength);
    if (firstMissing) {
      setInvalid(true);
      setBlankIds(null);
      requestAnimationFrame(() => document.getElementById(approval
        ? ids.batchApproveNote
        : mode === "shared" ? ids.batchRejectSharedInput : ids.batchRejectItemInput(firstMissing.batch.batchId))?.focus());
      return;
    }
    onSubmit(items);
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !progress) onClose(); }}>
    <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-xl sm:p-6"
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        trigger.current?.focus();
      }}
      onEscapeKeyDown={(event) => { if (progress) event.preventDefault(); }}
      onInteractOutside={(event) => { if (progress) event.preventDefault(); }}>
      <DialogTitle>{t(approval ? "batch.approveDialog.title" : "batch.rejectDialog.title")}</DialogTitle>
      <DialogDescription>{t(approval ? "batch.approveDialog.scope" : "batch.rejectDialog.scope", { count: progress?.total ?? targets.length })}
        {otherPages > 0 && <> · {t("selection.otherPagesNote", { count: otherPages })}</>}
        {expanded && <> · {t("selection.filteredScope")}</>}
      </DialogDescription>
      {progress ? <BatchProgress progress={progress} onCancel={onCancelRemaining} /> : <form className="space-y-4" onSubmit={submit}>
        {approval ? <>
          <div className="rounded-md bg-surface-muted p-3 font-mono text-xs tabular-nums">{t("queue.contents", targets.reduce(
            (counts, { summary }) => ({
              sites: counts.sites + summary.siteCandidates,
              endpoints: counts.endpoints + summary.endpointCandidates,
              models: counts.models + summary.modelCandidates + summary.modelRouteCandidates,
              prices: counts.prices + summary.priceCandidates,
            }), { sites: 0, endpoints: 0, models: 0, prices: 0 },
          ))}</div>
          {safe.length < batches.length && <p className="rounded-md border border-danger/25 bg-danger/5 p-3 text-danger">
            {t("batch.approveDialog.skipped", { count: batches.length - safe.length })}</p>}
          {risky.length > 0 && <div className="space-y-2 rounded-md border border-warning/30 bg-warning/8 p-3">
            <p>{excludeRisk ? t("batch.approveDialog.excluded", { remaining: targets.length }) :
              t("batch.approveDialog.risk", { batches: risky.length, items: risky.reduce((sum, batch) => sum + batch.summary.riskReviewItems, 0) })}</p>
            <Button type="button" variant="outline" size="sm" data-testid={ids.batchApproveExcludeRisk} onClick={() => {
              setExcludeRisk(!excludeRisk);
              setAcknowledged(false);
            }}>
              {t(excludeRisk ? "batch.approveDialog.restore" : "batch.approveDialog.exclude", { count: risky.length })}
            </Button>
            {!excludeRisk && <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 accent-primary" data-testid={ids.batchApproveRiskAck}
                checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
              {t("batch.approveDialog.acknowledge")}
            </label>}
          </div>}
          <ul className="space-y-0.5 font-mono text-xs break-all">
            {targets.slice(0, 5).map(({ batchId, display }) => <li key={batchId}>{display.domain ?? t("queue.unknownDomain")}</li>)}
          </ul>
          {targets.length > 5 && <details>
            <summary className="cursor-pointer text-sm">{t("batch.approveDialog.more", { count: targets.length - 5 })}</summary>
            <ul className="mt-2 space-y-0.5 font-mono text-xs break-all">
              {targets.slice(5).map(({ batchId, display }) => <li key={batchId}>{display.domain ?? t("queue.unknownDomain")}</li>)}
            </ul>
          </details>}
          <label className="block space-y-1 font-medium">
            <span>{t("batch.approveDialog.note")}</span>
            <Input id={ids.batchApproveNote} data-testid={ids.batchApproveNote} aria-invalid={invalid && !approveReason.trim()} maxLength={maxAdminReasonLength}
              value={approveReason} onChange={(event) => onApproveReason(event.target.value)} />
          </label>
        </> : <>
          <Tabs value={mode} onValueChange={(mode) => { onDraft({ ...draft, mode: mode === "perItem" ? "perItem" : "shared" }); setInvalid(false); }}>
            <TabsList aria-label={t("batch.rejectDialog.mode")}>
              <TabsTrigger value="shared" data-testid={ids.batchRejectModeShared}>{t("batch.rejectDialog.shared")}</TabsTrigger>
              <TabsTrigger value="perItem" data-testid={ids.batchRejectModePerItem}>{t("batch.rejectDialog.perItem")}</TabsTrigger>
            </TabsList>
          </Tabs>
          {targets.length > 20 && <p className="text-xs text-muted-foreground">{t("batch.rejectDialog.large")}</p>}
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">{t("rejectDialog.presetsLabel")}</p>
            <div className="flex flex-wrap gap-1.5">{presets.map((preset, index) => <Button key={preset} type="button" size="xs"
              data-testid={ids.batchRejectPreset(index)} disabled={mode === "perItem" && !missing.length}
              variant={mode === "perItem" && fillReason === preset ? "secondary" : "outline"} onClick={() => chooseReason(preset)}>{preset}</Button>)}</div>
          </div>
          {mode === "shared" ? <label className="block space-y-1 font-medium">
            <span>{t("rejectDialog.reasonLabel")}</span>
            <textarea id={ids.batchRejectSharedInput} data-testid={ids.batchRejectSharedInput} className={reasonClass}
              aria-invalid={invalid && !shared.trim()} rows={3} maxLength={maxAdminReasonLength}
              placeholder={t("rejectDialog.reasonPlaceholder")} value={shared}
              onChange={(event) => chooseReason(event.target.value)} />
            <span className="block text-right font-mono text-xs text-muted-foreground">{shared.length}/{maxAdminReasonLength}</span>
          </label> : <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono">{t("batch.rejectDialog.filled", { filled: targets.length - missing.length, total: targets.length })}</span>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={Boolean(blankIds)} onChange={(event) => setBlankIds(event.target.checked ? new Set(missing.map(({ batchId }) => batchId)) : null)} />
                {t("batch.rejectDialog.onlyBlank")}
              </label>
              <Button type="button" size="xs" variant="outline" data-testid={ids.batchRejectFillEmpty} disabled={!missing.length}
                onClick={() => onDraft({ ...draft, perItem: {
                  ...draft.perItem,
                  ...Object.fromEntries(missing.map(({ batchId }) => [batchId, fillReason || shared.trim() || presets[0]])),
                } })}>{t("batch.rejectDialog.fill")}</Button>
            </div>
            <div className="max-h-[40dvh] space-y-3 overflow-y-auto rounded-md border px-3 py-2">
              {shown.map(({ batchId, display, source, zeroSecretCheck, summary }) => {
                const input = ids.batchRejectItemInput(batchId);
                const blank = invalid && !valueFor(batchId).trim();
                return <div key={batchId} className="space-y-1.5 border-b pb-2 last:border-b-0">
                  <label htmlFor={input} className="block font-mono text-xs break-all">{display.domain ?? t("queue.unknownDomain")}</label>
                  <p className="text-xs text-muted-foreground">{t(`filters.sources.${source}`)}
                    {!zeroSecretCheck && <span className="text-danger"> · {t("queue.zeroSecretFail")}</span>}
                    {summary.riskReviewItems > 0 && <span className="text-warning"> · {t("queue.riskItems", { count: summary.riskReviewItems })}</span>}
                  </p>
                  <Input id={input} data-testid={input} aria-invalid={blank} aria-describedby={blank ? input + "-error" : undefined}
                    maxLength={maxAdminReasonLength} value={valueFor(batchId)}
                    placeholder={!zeroSecretCheck ? presets[3] : t("rejectDialog.reasonPlaceholder")}
                    onBlur={(event) => {
                      if (blankIds && event.target.value.trim()) setBlankIds(new Set([...blankIds].filter((id) => id !== batchId)));
                    }}
                    onChange={(event) => onDraft({ ...draft, perItem: { ...draft.perItem, [batchId]: event.target.value } })} />
                  {!zeroSecretCheck && !valueFor(batchId).trim() && <Button type="button" variant="ghost" size="xs"
                    onClick={() => onDraft({ ...draft, perItem: { ...draft.perItem, [batchId]: presets[3] } })}>{presets[3]}</Button>}
                  {blank && <p id={input + "-error"} role="alert" className="text-xs text-danger">{t("rejectDialog.reasonRequired")}</p>}
                </div>;
              })}
            </div>
          </>}
        </>}
        {invalid && (approval ? !approveReason.trim() : mode === "shared" && !shared.trim()) && <p role="alert" className="text-danger">
          {t(approval ? "batch.approveDialog.noteRequired" : "rejectDialog.reasonRequired")}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <Button variant="outline" type="button" onClick={onClose}>{t("rejectDialog.cancel")}</Button>
          <Button variant={approval ? "default" : "destructive"}
            data-testid={approval ? ids.batchApproveConfirm : ids.batchRejectConfirm}
            disabled={!targets.length || (approval && risky.length > 0 && !excludeRisk && !acknowledged)}>
            {t(approval ? "batch.approveDialog.confirm" : "batch.rejectDialog.confirm", { count: targets.length })}
          </Button>
        </div>
      </form>}
    </DialogContent>
  </Dialog>;
}

function BatchProgress({ progress, onCancel }: { progress: Progress; onCancel: () => void }) {
  const t = useTranslations("Admin.batch");
  const label = t("progress", { done: progress.done, total: progress.total });
  return <div className="space-y-4">
    <p>{label}</p>
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}
      data-testid={ids.batchProgress} className="h-2 overflow-hidden rounded-full bg-surface-muted">
      <div className="h-full bg-primary" style={{ width: `${100 * progress.done / progress.total}%` }} />
    </div>
    <div className="flex justify-end">
      <Button variant="outline" disabled={progress.stopping} data-testid={ids.batchCancelRemaining} onClick={onCancel}>
        {t(progress.stopping ? "stopping" : "cancelRemaining")}
      </Button>
    </div>
  </div>;
}
