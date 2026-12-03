import { useTranslations } from "next-intl";
import { useId, useLayoutEffect, useRef, type ComponentProps } from "react";
import { maxAdminBatchSize } from "~/contracts/admin/observation-queue";
import { Button } from "~/components/ui/button";
import { adminTestIds as ids } from "./test-ids";

export function SelectionCheckbox({ checked, mixed, onToggle, ...input }: Omit<ComponentProps<"input">, "onChange" | "onToggle" | "type"> & {
  checked: boolean;
  mixed?: boolean;
  onToggle: (range: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(mixed);
  }, [mixed, checked]);
  return <label htmlFor={id} className="grid size-11 shrink-0 cursor-pointer place-items-center has-disabled:cursor-default">
    <input {...input} id={id} type="checkbox" ref={ref} checked={checked} aria-checked={mixed ? "mixed" : checked}
      className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      onChange={(event) => onToggle((event.nativeEvent as MouseEvent).shiftKey === true)}
      onKeyDown={(event) => {
        if (event.key === " " && event.shiftKey) {
          event.preventDefault();
          if (!event.repeat) onToggle(true);
        }
      }}
    />
  </label>;
}

export function BatchSelectionHeader({ pageCount, pageSelected, selected, total, disabled, canSelectPage, expanded, onPage, onScope }: {
  pageCount: number;
  pageSelected: number;
  selected: number;
  total: number;
  disabled: boolean;
  canSelectPage: boolean;
  expanded: boolean;
  onPage: () => void;
  onScope: () => void;
}) {
  const t = useTranslations("Admin.selection");
  const label = t("selectAllPage", { count: pageCount });
  const hintId = useId();
  const all = pageCount > 0 && pageSelected === pageCount;
  return <div className="border-b">
    <div className="flex flex-wrap items-center gap-x-2">
      <SelectionCheckbox data-testid={ids.selectAllPage} checked={all} mixed={pageSelected > 0 && !all}
        disabled={disabled || !canSelectPage} aria-label={label} aria-describedby={hintId} onToggle={onPage} />
      <span className="text-sm font-medium">{label}</span>
      <span id={hintId} className="py-2 text-xs text-muted-foreground">{selected >= maxAdminBatchSize
        ? t("capReached", { cap: maxAdminBatchSize })
        : !canSelectPage && pageCount > 0 ? t("pageOverLimit", { cap: maxAdminBatchSize })
        : t("hint")}</span>
    </div>
    {all && total > pageCount && !expanded && <div className="flex flex-wrap items-center gap-2 bg-surface-muted px-3 py-2 text-sm">
      <span>{t("thisPage", { count: pageCount })}</span>
      <Button size="sm" variant="outline" disabled={disabled} data-testid={ids.selectAllFiltered} onClick={onScope}>
        {total <= maxAdminBatchSize ? t("selectAllFiltered", { count: total }) : t("selectAllCapped", { cap: maxAdminBatchSize })}
      </Button>
    </div>}
  </div>;
}

export function BatchDecisionDock({ selected, publishable, secretBlocked, otherPages, disabled, viewingSelected, onApprove, onReject, onClear, onView }: {
  selected: number;
  publishable: number;
  secretBlocked: number;
  otherPages: number;
  disabled: boolean;
  viewingSelected: boolean;
  onApprove: () => void;
  onReject: () => void;
  onClear: () => void;
  onView: () => void;
}) {
  const t = useTranslations("Admin");
  const rulesBlocked = selected - publishable - secretBlocked;
  return <div role="region" aria-label={t("batch.dockRegion")} data-testid={ids.batchDock}
    className="sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-border-strong bg-surface-elevated p-2.5 shadow-lg sm:p-3">
    <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
      <span aria-hidden="true" className="rounded-md bg-primary px-2 py-1 font-mono text-primary-foreground">{selected}</span>
      <div>
        <p className="font-medium">{t("batch.summaryPublishable", { total: selected, publishable })}
          {secretBlocked > 0 && <span className="text-danger"> · {t("batch.summaryBlocked", { blocked: secretBlocked })}</span>}
          {rulesBlocked > 0 && <span className="text-danger"> · {t("batch.rulesBlocked", { blocked: rulesBlocked })}</span>}
        </p>
        {otherPages > 0 && <p className="text-muted-foreground">{t("selection.otherPagesNote", { count: otherPages })}</p>}
        {!publishable && <p className="text-danger">{t(rulesBlocked ? "batch.rulesBlockedHint" : "batch.allBlockedHint")}</p>}
      </div>
    </div>
    <div className="flex flex-wrap justify-end gap-1">
      {(otherPages > 0 || viewingSelected) && <Button size="xs" variant="ghost" disabled={disabled} data-testid={ids.batchDockOnly} aria-pressed={viewingSelected} onClick={onView}>{t("selection.onlySelected")}</Button>}
      <Button size="xs" variant="ghost" disabled={disabled} data-testid={ids.batchDockClear} onClick={onClear}>{t("batch.clearSelection")}</Button>
    </div>
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
      <Button size="sm" variant="outline" className="border-danger/40 text-danger" data-testid={ids.batchRejectOpen}
        disabled={disabled} onClick={onReject}>{t("batch.rejectAction", { count: selected })}</Button>
      <Button size="sm" data-testid={ids.batchApproveOpen} disabled={disabled || !publishable}
        onClick={onApprove}>{t("batch.approveAction", { count: publishable })}</Button>
    </div>
  </div>;
}
