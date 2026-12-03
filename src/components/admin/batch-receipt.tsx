import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { AdminObservationBatch } from "~/contracts/admin/observation-queue";
import { Button } from "~/components/ui/button";
import { adminTestIds as ids } from "./test-ids";

export type ReceiptGroup = "completed" | "conflict" | "blocked" | "temporary";
export type ReceiptRow = {
  batch: AdminObservationBatch;
  code: 200 | 404 | 409 | 422 | 503 | "unknown" | "cancelled";
};
export type ReceiptGroups = Record<ReceiptGroup, ReceiptRow[]>;

export function BatchReceipt({ groups, decision, disabled, pending, filtering, onClose, onRetry, onFilter, onReject, onRefresh }: {
  groups: ReceiptGroups;
  decision: "approve" | "reject";
  disabled: boolean;
  pending: boolean;
  filtering: boolean;
  onClose: () => void;
  onRetry: () => void;
  onFilter: () => void;
  onReject: (batches: AdminObservationBatch[]) => void;
  onRefresh: () => void;
}) {
  const t = useTranslations("Admin");
  const { completed, conflict, blocked, temporary } = groups;
  const unfinished = conflict.length + blocked.length + temporary.length;
  const unknown = temporary.filter(({ code }) => code === "unknown").length;
  const total = completed.length + unfinished;
  const status = unknown ? "network" : !unfinished ? "success" : completed.length ? "partial"
    : conflict.length === total && conflict.every(({ code }) => code === 409) ? "allConflict"
    : blocked.length === total ? "allBlocked" : "allFailed";
  const title = t(`receipt.${status}`, { succeeded: completed.length, unfinished, total, unknown, decision });
  const sections = ["completed", "conflict", "blocked", "temporary"] as const;
  return <section aria-label={t("receipt.title")} data-testid={ids.batchReceipt}
    className={`rounded-lg border p-3 sm:p-4 ${status === "success" ? "border-success/25 bg-success/8" :
      !completed.length || unknown ? "border-danger/25 bg-danger/5" : "border-warning/30 bg-warning/8"}`}>
    <div className="flex items-start gap-2">
      {status === "success" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
        : <CircleAlert className={`mt-0.5 size-4 shrink-0 ${!completed.length || unknown ? "text-danger" : "text-warning"}`} aria-hidden="true" />}
      <p role={!completed.length || unknown ? "alert" : undefined} className="flex-1 text-sm font-medium">{title}</p>
      <Button size="icon-xs" variant="ghost" data-testid={ids.batchReceiptClose} aria-label={t("receipt.close")} onClick={onClose}><X aria-hidden="true" /></Button>
    </div>
    <details open={unfinished > 0} className="mt-2 text-sm">
      <summary className="cursor-pointer">{t("receipt.details")}</summary>
      <div className="mt-2 grid gap-2">
        {sections.map((group) => groups[group].length > 0 && <div key={group} className="border-t pt-2"
          data-testid={ids.batchReceiptGroup(group)}>
          <h3 className="mb-1 text-xs font-medium">{t(`receipt.groups.${group}`, { count: groups[group].length })}</h3>
          <ul className="max-h-44 space-y-1 overflow-y-auto">
            {groups[group].map(({ batch, code }) => <li key={batch.batchId} className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-mono break-all">{batch.display.domain ?? t("queue.unknownDomain")}</span>
              <span className="text-muted-foreground">· {t(`receipt.codes.${code}`)}</span>
              {pending && code === 422 && <Button size="xs" variant="ghost" disabled={disabled} onClick={() => onReject([batch])}>{t("receipt.switchToReject")}</Button>}
            </li>)}
          </ul>
        </div>)}
      </div>
    </details>
    {pending && Boolean(blocked.length || temporary.length) && <div className="mt-2 flex flex-wrap gap-2">
      {temporary.length > 0 && <Button size="sm" disabled={disabled} data-testid={ids.batchReceiptRetry} onClick={onRetry}>
        {t("receipt.retry", { count: temporary.length })}</Button>}
      {blocked.length > 0 && <Button size="sm" variant="outline" disabled={disabled} onClick={() => onReject(blocked.map(({ batch }) => batch))}>
        {t("receipt.rejectBlocked", { count: blocked.length })}</Button>}
      <Button size="sm" variant="outline" disabled={disabled} aria-pressed={filtering} data-testid={ids.batchReceiptFilterFailed} onClick={onFilter}>
        {t("receipt.onlyFailed", { count: blocked.length + temporary.length })}</Button>
      {unknown > 0 && <Button size="sm" variant="ghost" data-testid={ids.batchReceiptRefresh} disabled={disabled} onClick={onRefresh}>{t("receipt.reconcile")}</Button>}
    </div>}
  </section>;
}
