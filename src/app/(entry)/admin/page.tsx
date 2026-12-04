"use client";

import { CheckCircle2, CircleAlert, LogOut, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AdminAuthGate, ReauthDialog } from "~/components/admin/admin-auth";
import { BatchCard } from "~/components/admin/batch-card";
import { BatchDialog, type RejectDraft } from "~/components/admin/batch-dialogs";
import { BatchReceipt, type ReceiptGroups } from "~/components/admin/batch-receipt";
import { BatchDecisionDock, BatchSelectionHeader } from "~/components/admin/batch-selection";
import { QueueFilterBar } from "~/components/admin/queue-filter-bar";
import { QueuePagination } from "~/components/admin/queue-pagination";
import { SingleRejectDialog } from "~/components/admin/single-reject-dialog";
import { adminTestIds as ids } from "~/components/admin/test-ids";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { adminReviewStatuses, maxAdminBatchSize, readAdminQueueFilters, type AdminObservationBatch, type AdminQueueFilters } from "~/contracts/admin/observation-queue";
import { outcomeGroup, submitBatchChunk, type BatchDecision, type BatchJob, type BatchOutcome } from "./batch-client";
import { authExpired, authHeaders, fetchQueue, filtersFromLocation, observationsPath, updateQueueLocation } from "./queue-client";
import { useAdminQueue } from "./use-admin-queue";

const tabIds = { pending: ids.tabPending, approved: ids.tabApproved, rejected: ids.tabRejected };
const initialDraft: RejectDraft = { mode: "shared", shared: "", perItem: {} };
const chunkSize = 10;

export default function AdminPage() {
  const t = useTranslations("Admin");
  const admin = useAdminQueue();
  const { filters, queue, selected, loading, only, reauth, issue } = admin;
  const [anchor, setAnchor] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [scope, setScope] = useState<{ batches: AdminObservationBatch[]; total: number } | null>(null);
  const [scopeLoading, setScopeLoading] = useState(false);
  const [draft, setDraft] = useState(initialDraft);
  const [approveReason, setApproveReason] = useState(() => t("queue.zeroSecretReason"));
  const [decision, setDecision] = useState<BatchDecision | null>(null);
  const [dialogTargets, setDialogTargets] = useState<AdminObservationBatch[]>([]);
  const [job, setJob] = useState<BatchJob | null>(null);
  const [stopping, setStopping] = useState(false);
  const [receipt, setReceipt] = useState<{ decision: BatchDecision; results: BatchOutcome[] } | null>(null);
  const [single, setSingle] = useState<AdminObservationBatch | null>(null);
  const [singleReason, setSingleReason] = useState("");
  const [blockedIds, setBlockedIds] = useState<Set<string>>(() => new Set());
  const [busySingle, setBusySingle] = useState("");
  const [singleError, setSingleError] = useState("");
  const [notice, setNotice] = useState<{ text: string; success: boolean } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const trigger = useRef<HTMLElement>(null);
  const active = useRef(false);
  const stop = useRef(false);
  const rows = queue?.batches ?? [];
  const total = queue?.stats.filteredTotal ?? 0;
  const selectedIds = new Set(selected.map(({ batchId }) => batchId));
  const rowIds = new Set(rows.map(({ batchId }) => batchId));
  const pageSelected = selected.filter(({ batchId }) => rowIds.has(batchId)).length;
  const pending = filters.status === "pending";
  const locked = Boolean(job || busySingle || scopeLoading || reauth);
  const disabled = locked || loading || admin.stale;
  const groups: ReceiptGroups = { completed: [], conflict: [], blocked: [], temporary: [] };
  for (const result of receipt?.results ?? []) groups[outcomeGroup(result)].push({ batch: result.item.batch, code: result.code });
  const publishable = selected.filter(({ batchId, zeroSecretCheck }) => zeroSecretCheck && !blockedIds.has(batchId)).length;
  const secretBlocked = selected.filter(({ zeroSecretCheck }) => !zeroSecretCheck).length;
  const failures = [...groups.blocked, ...groups.temporary];
  const inline = new Map<string, "blocked" | "temporary">([
    ...groups.temporary.map(({ batch }) => [batch.batchId, "temporary"] as const),
    ...Array.from(blockedIds, (id) => [id, "blocked"] as const),
  ]);

  function navigate(patch: Partial<AdminQueueFilters>, replace = false) {
    const current = admin.filtersRef.current;
    const next = { ...current, page: 1, ...patch };
    const changed = Object.entries(next).some(([key, value]) => String(value) !== String(current[key as keyof AdminQueueFilters]));
    if (!changed) return;
    dismissConfirmations();
    if (Object.keys(patch).some((key) => key !== "page" && key !== "pageSize")) setExpanded(false);
    setAnchor(null);
    void admin.navigate(next, replace);
  }

  function dismissConfirmations() {
    setScope(null);
    setDecision(null);
    setApproveReason(t("queue.zeroSecretReason"));
    setSingle(null);
  }

  const historyChanged = useEffectEvent(() => {
    if (locked) {
      updateQueueLocation(admin.filtersRef.current, true);
      return;
    }
    const next = filtersFromLocation();
    dismissConfirmations();
    const current = admin.filtersRef.current;
    if (Object.entries(next).some(([key, value]) => key !== "page" && key !== "pageSize" &&
      String(value) !== String(current[key as keyof AdminQueueFilters]))) setExpanded(false);
    setAnchor(null);
    void admin.navigate(next, true);
  });

  useEffect(() => {
    const listener = () => historyChanged();
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, []);

  function clearFilters() {
    const { kind, source, range, risk, q, sort } = readAdminQueueFilters(new URLSearchParams());
    navigate({ kind, source, range, risk, q, sort });
  }

  function changeSelection(batchIds: string[], checked: boolean) {
    const range = new Set(batchIds);
    const next = checked ? [
      ...selected, ...rows.filter(({ batchId }) => range.has(batchId) && !selectedIds.has(batchId)),
    ].slice(0, maxAdminBatchSize) : selected.filter(({ batchId }) => !range.has(batchId));
    setExpanded(false);
    admin.changeSelection(next);
  }

  function toggleRow(batchId: string, range: boolean) {
    const start = anchor && range ? rows.findIndex((row) => row.batchId === anchor) : -1;
    const end = rows.findIndex((row) => row.batchId === batchId);
    const targets = start >= 0 ? rows.slice(Math.min(start, end), Math.max(start, end) + 1) : [rows[end]];
    changeSelection(targets.map((row) => row.batchId), !selectedIds.has(batchId));
    setAnchor(batchId);
  }

  async function previewScope() {
    setScopeLoading(true);
    try {
      const result = await fetchQueue(admin.token.current, { ...filters, page: 1, pageSize: maxAdminBatchSize }, [], only);
      if (!result) { admin.expire(); return; }
      setScope({ batches: result.batches, total: result.stats.filteredTotal });
    } catch {
      admin.setIssue("load");
    } finally {
      setScopeLoading(false);
    }
  }

  function clearSelection() {
    admin.changeSelection([]);
    setAnchor(null);
    setExpanded(false);
    if (only.length) void admin.showOnly([]);
  }

  function openBatch(action: BatchDecision, targets = selected) {
    if (!targets.length) {
      setAnnouncement(t("selection.noneSelectedPrompt"));
      return;
    }
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialogTargets(action === "approve" ? targets.filter(({ batchId }) => !blockedIds.has(batchId)) : targets);
    setDecision(action);
  }

  function finishBatch(next: BatchJob, refreshQueue = true) {
    const results: BatchOutcome[] = [...next.results, ...next.pending.map((item) => ({ item, code: "cancelled" as const }))];
    const finished = new Set(results.filter((result) => ["completed", "conflict"].includes(outcomeGroup(result))).map(({ item }) => item.batch.batchId));
    const remaining = new Map(admin.selectedRef.current.filter(({ batchId }) => !finished.has(batchId)).map((batch) => [batch.batchId, batch]));
    for (const result of results) {
      if (outcomeGroup(result) === "temporary") remaining.set(result.item.batch.batchId, result.item.batch);
    }
    admin.changeSelection([...remaining.values()].slice(0, maxAdminBatchSize));

    if (next.decision === "reject") {
      setDraft((prior) => {
        const perItem = Object.fromEntries(Object.entries(prior.perItem).filter(([id]) => !finished.has(id)));
        for (const { item } of results.filter((result) => outcomeGroup(result) === "temporary")) perItem[item.batch.batchId] = item.reason;
        return !remaining.size ? initialDraft : { ...prior, perItem };
      });
    }
    setJob(null);
    if (refreshQueue) setApproveReason(t("queue.zeroSecretReason"));
    setDecision(null);
    setStopping(false);
    setReceipt(results.length ? { decision: next.decision, results } : null);
    const succeeded = results.filter(({ code }) => code === 200).length;
    setAnnouncement(t("receipt.announce", { succeeded, total: results.length }));
    if (refreshQueue && !results.some(({ code }) => code === "unknown")) {
      void admin.load(admin.filtersRef.current);
    }
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) {
        document.getElementById("admin-review-title")?.focus();
      }
    });
  }

  async function runBatch(next: BatchJob, token: string) {
    if (active.current) return;
    active.current = true;
    stop.current = false;
    setJob(next);
    setDecision(next.decision);
    setStopping(false);
    const total = next.pending.length + next.results.length;
    let lastQuarter = Math.floor(4 * next.results.length / total);
    setAnnouncement(t("batch.progress", { done: next.results.length, total }));
    try {
      while (next.pending.length && !stop.current) {
        const chunk = next.pending.slice(0, chunkSize);
        let results: BatchOutcome[] | null;
        try {
          results = await submitBatchChunk(next.decision, chunk, token);
        } catch {
          finishBatch({ ...next, results: [...next.results, ...chunk.map((item): BatchOutcome => ({ item, code: "unknown" }))], pending: next.pending.slice(chunk.length) });
          return;
        }
        if (!results) {
          if (stop.current) {
            admin.expire();
            finishBatch(next);
            return;
          }
          admin.expire();
          return;
        }
        admin.removeResolved(results.filter(({ code }) => code === 200).map(({ item }) => item.batch.batchId),
          next.decision === "approve" ? "approved" : "rejected");
        setBlockedIds((previous) => {
          const blocked = new Set(previous);
          for (const { code, item } of results) {
            if (code === 422) blocked.add(item.batch.batchId);
            if (code === 200 || code === 409 || code === 404) blocked.delete(item.batch.batchId);
          }
          return blocked;
        });
        next = { ...next, results: [...next.results, ...results], pending: next.pending.slice(chunk.length) };
        setJob(next);
        const quarter = Math.floor(4 * next.results.length / total);
        if (quarter > lastQuarter && next.pending.length) {
          setAnnouncement(t("batch.progress", { done: next.results.length, total }));
          lastQuarter = quarter;
        }
      }
      finishBatch(next);
    } finally {
      active.current = false;
    }
  }

  async function verifyAndContinue(token: string) {
    if (await admin.authenticate(token) && job) void runBatch(job, token);
  }

  function signOut(preserve: boolean) {
    if (preserve && job) finishBatch({ ...job, pending: [] }, false);
    admin.signOut(preserve);
    if (preserve) return;
    setDecision(null);
    setSingle(null);
    setDraft(initialDraft);
    setApproveReason(t("queue.zeroSecretReason"));
    setReceipt(null);
    setBlockedIds(new Set());
    setNotice(null);
    setExpanded(false);
    setAnchor(null);
  }

  async function decideOne(batch: AdminObservationBatch, action: BatchDecision, reason: string) {
    if (busySingle || job) return;
    setBusySingle(batch.batchId);
    setSingleError("");
    setNotice(null);
    try {
      const response = await fetch(`${observationsPath}/${batch.batchId}/decision`, {
        method: "POST",
        headers: { ...authHeaders(admin.token.current), "Content-Type": "application/json" },
        body: JSON.stringify({ decision: action, reason, publish: action === "approve" }),
      });
      if (authExpired(response)) { admin.expire(); return; }
      if (response.status === 422 && action === "approve") {
        setBlockedIds((prior) => new Set(prior).add(batch.batchId));
        return;
      }
      if (!response.ok && response.status !== 409) throw new Error("observation_decision_unavailable");
      if (response.status === 409) setNotice({ success: false, text: t("queue.conflictNotice") });
      else {
        admin.removeResolved([batch.batchId], action === "approve" ? "approved" : "rejected");
        setNotice({ success: true, text: t(action === "approve" ? "queue.approveSuccess" : "queue.rejectSuccess", {
          domain: batch.display.domain ?? t("queue.unknownDomain"),
        }) });
      }
      setSingle(null);
      admin.changeSelection(admin.selectedRef.current.filter(({ batchId }) => batchId !== batch.batchId));
      await admin.load(admin.filtersRef.current);
    } catch {
      setSingleError(t("queue.actionFailed"));
    } finally {
      setBusySingle("");
    }
  }

  const issueMessage = issue ? t({
    invalid: "auth.invalidToken", expired: "auth.sessionExpired", network: "auth.networkError", load: "filters.loadError",
  }[issue]) : "";

  if (!admin.configured || !admin.authenticated) return <AdminAuthGate
    configured={admin.configured} checking={admin.checking} loading={admin.authenticating} error={issueMessage}
    onCheck={() => void admin.check()} onSubmit={(token) => void admin.authenticate(token)} />;

  const shownFrom = total && queue ? (queue.pagination.page - 1) * queue.pagination.pageSize + 1 : 0;
  const shownTo = shownFrom ? shownFrom + rows.length - 1 : 0;
  const failureIds = failures.map(({ batch }) => batch.batchId);
  const viewingFailures = failureIds.length > 0 && only.length === failureIds.length && only.every((id) => failureIds.includes(id));
  const viewingSelected = only.length > 0 && only.length === selected.length && only.every((id) => selectedIds.has(id));
  async function refresh() {
    const outstanding = receipt?.results.filter((result) => outcomeGroup(result) === "temporary") ?? [];
    const data = await admin.load(admin.filtersRef.current, admin.token.current, false, true,
      outstanding.map(({ item }) => item.batch.batchId));
    if (!data || !receipt || !outstanding.length) return;
    if (!data.reconciled) { admin.setIssue("load"); return; }
    const statuses = data.reconciled;
    const expected = receipt.decision === "approve" ? "approved" : "rejected";
    const results = receipt.results.map((result): BatchOutcome => {
      if (outcomeGroup(result) !== "temporary") return result;
      const current = statuses[result.item.batch.batchId];
      if (!current) return { ...result, code: 404 };
      if (current.status === "pending") return result;
      const recorded = current.status === expected && current.reason === result.item.reason &&
        (receipt.decision === "reject" || current.published);
      return { ...result, code: recorded ? 200 : 409 };
    });
    setReceipt((current) => current === receipt ? { ...receipt, results } : current);
    return results;
  }

  async function retryOutstanding() {
    if (!receipt) return;
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const results = await refresh();
    if (!results) return;
    const pending = results.filter((result) => outcomeGroup(result) === "temporary").map(({ item }) => item);
    if (!pending.length) return;
    setDialogTargets(pending.map(({ batch }) => batch));
    await runBatch({ decision: receipt.decision, pending,
      results: results.filter((result) => outcomeGroup(result) !== "temporary") }, admin.token.current);
  }
  const batchTargets = decision === "approve" ? dialogTargets.filter(({ zeroSecretCheck }) => zeroSecretCheck) : dialogTargets;
  const jobTotal = job ? job.results.length + job.pending.length : 0;
  const globalTotal = queue?.stats.batches[filters.status] ?? 0;
  const failedLoad = issue === "load";
  return <section className="space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 id="admin-review-title" tabIndex={-1} className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("queue.title")}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{t("queue.subtitle")}</p>
      </div>
      <div className="flex items-center gap-2">
        <Badge variant="secondary"><CheckCircle2 className="mr-1 size-3.5" aria-hidden="true" />{t("auth.verified")}</Badge>
        <Button size="sm" variant="ghost" disabled={locked} onClick={() => signOut(false)}><LogOut aria-hidden="true" />{t("auth.logout")}</Button>
      </div>
    </header>
    <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
    <div className="sr-only" aria-live="polite" aria-atomic="true">{pending && t("batch.selectionAnnouncement", {
      total: selected.length, publishable, blocked: secretBlocked,
    })}</div>
    <div className="sr-only" aria-live="polite" aria-atomic="true">{!loading && !failedLoad && queue && t("filters.announcement", {
      from: shownFrom, to: shownTo, total, page: queue.pagination.page,
    })}</div>
    {notice && <p role="status" className={`rounded-lg border p-3 text-sm ${notice.success ? "border-success/25 bg-success/8 text-success" : "border-warning/30 bg-warning/8"}`}>{notice.text}</p>}
    {singleError && !single && <p role="alert" className="rounded-lg border border-danger/25 p-3 text-sm text-danger">{singleError}</p>}
    <Tabs className="gap-4" value={filters.status} onValueChange={(value) => {
      const status = adminReviewStatuses.find((item) => item === value);
      if (status) navigate({ status });
    }}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <TabsList variant="line" aria-label={t("queue.title")}>
          {adminReviewStatuses.map((status) => <TabsTrigger key={status} value={status} disabled={locked} data-testid={tabIds[status]}>
            {t(`queue.${status}`)} <span className="font-mono text-xs tabular-nums">{queue?.stats.batches[status] ?? 0}</span>
          </TabsTrigger>)}
        </TabsList>
      <Button size="sm" variant="outline" disabled={locked || loading} data-testid={ids.refreshQueue} onClick={refresh}>
        <RefreshCw aria-hidden="true" />{t("queue.refresh")}
      </Button>
    </div>
    <QueueFilterBar filters={filters} disabled={locked} onChange={navigate} onReset={clearFilters} />
    {adminReviewStatuses.map((status) => <TabsContent key={status} value={status} className="space-y-4 text-inherit focus-visible:outline-2 focus-visible:outline-focus">
    {status === filters.status && <>
    {failedLoad && <div className="flex flex-wrap items-center gap-2 rounded-md border border-danger/25 bg-danger/5 p-3 text-sm">
      <p role="alert" className="flex-1 text-danger">{issueMessage}</p>
      <Button size="sm" variant="outline" onClick={refresh}>{t("filters.retryLoad")}</Button>
      <Button size="sm" variant="ghost" onClick={clearFilters}>{t("filters.clearAll")}</Button>
      <Button size="sm" variant="ghost" onClick={() => admin.setIssue("")}>{t("receipt.close")}</Button>
    </div>}
    {admin.clamped && <p className="text-sm text-muted-foreground" aria-live="polite">{t("pagination.clampedNotice", admin.clamped)}</p>}
    {admin.pruned > 0 && <p aria-live="polite" className="text-sm text-muted-foreground">{t(pending ? "selection.prunedNotice" : "selection.cleared", { count: admin.pruned })}</p>}
    {receipt && <BatchReceipt groups={groups} decision={receipt.decision} disabled={disabled} pending={pending} filtering={viewingFailures}
      onClose={() => { setReceipt(null); if (viewingFailures) void admin.showOnly([]); }}
      onFilter={() => void admin.showOnly(viewingFailures ? [] : failureIds)} onRefresh={refresh}
      onReject={(targets) => openBatch("reject", targets)}
      onRetry={() => void retryOutstanding()} />}
    {only.length > 0 && <div className="flex items-center gap-2 text-sm">
      <span>{t(viewingFailures ? "receipt.filtered" : "selection.onlySelected")}</span>
      <Button variant="ghost" size="sm" disabled={locked} onClick={() => void admin.showOnly([])}>{t("filters.showAll")}</Button>
    </div>}
    <div aria-busy={loading} className="space-y-3">
      {pending && <BatchSelectionHeader pageCount={rows.length} pageSelected={pageSelected} selected={selected.length}
        total={total} disabled={disabled} canSelectPage={rows.length > 0 && (pageSelected === rows.length || selected.length + rows.length - pageSelected <= maxAdminBatchSize)}
        expanded={expanded} onPage={() => { setAnchor(null); changeSelection([...rowIds], pageSelected !== rows.length); }}
        onScope={() => void previewScope()} />}
      <p className="font-mono text-xs tabular-nums text-muted-foreground">
        {t("filters.resultSummary", { from: shownFrom, to: shownTo, total })}
      </p>
      {rows.length > 0 ? rows.map((batch) => <BatchCard key={batch.batchId} batch={batch} selected={selectedIds.has(batch.batchId)}
        locked={disabled} busy={busySingle === batch.batchId}
        selectionDisabled={disabled || (selected.length >= maxAdminBatchSize && !selectedIds.has(batch.batchId))}
        onToggle={(range) => toggleRow(batch.batchId, range)} failure={inline.get(batch.batchId)}
        onApprove={() => void decideOne(batch, "approve", t("queue.zeroSecretReason"))}
        onReject={() => { setSingleError(""); setSingleReason(""); setSingle(batch); }} />)
        : !loading && <div data-testid={globalTotal ? ids.filteredEmpty : undefined} className="rounded-lg border border-dashed p-8 text-center">
          <CircleAlert className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
          <h2 className="mt-3 font-medium">{t(globalTotal ? "empty.filteredTitle" : `empty.${filters.status}Title`)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{globalTotal ? t("empty.filteredDesc", { total: globalTotal }) : t(`empty.${filters.status}Desc`)}</p>
          <Button className="mt-4" variant="outline" disabled={locked} onClick={() => {
            if (only.length) void admin.showOnly([]);
            else if (globalTotal) clearFilters();
            else if (pending) refresh();
            else navigate({ status: "pending" });
          }}>{t(only.length ? "filters.showAll" : globalTotal ? "filters.clearAll" : pending ? "queue.refresh" : "empty.backToPending")}</Button>
        </div>}
      {queue && <QueuePagination pagination={queue.pagination} total={total} disabled={disabled}
        onPage={(page) => navigate({ page })} onSize={(pageSize) => navigate({ pageSize })} />}
    </div>
    </>}
    </TabsContent>)}
    </Tabs>
    {pending && selected.length > 0 && <BatchDecisionDock selected={selected.length} publishable={publishable} secretBlocked={secretBlocked}
      otherPages={selected.length - pageSelected} disabled={disabled} viewingSelected={viewingSelected}
      onApprove={() => openBatch("approve")} onReject={() => openBatch("reject")} onClear={clearSelection}
      onView={() => void admin.showOnly(viewingSelected ? [] : [...selectedIds])} />}
    <Dialog open={Boolean(scope)} onOpenChange={(open) => { if (!open) setScope(null); }}>
      <DialogContent showCloseButton={false} onEscapeKeyDown={(event) => { if (scopeLoading) event.preventDefault(); }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          (document.querySelector<HTMLElement>(`[data-testid="${ids.selectAllFiltered}"]`) ?? document.getElementById("admin-review-title"))?.focus();
        }}>
        <DialogTitle>{t("selection.confirmTitle")}</DialogTitle>
        <DialogDescription>{t("selection.confirmDescription", { count: scope?.batches.length ?? 0, total: scope?.total ?? 0 })}</DialogDescription>
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild><Button variant="outline" disabled={scopeLoading}>{t("rejectDialog.cancel")}</Button></DialogClose>
          <Button disabled={!scope?.batches.length} data-testid={ids.selectFilteredConfirm} onClick={() => {
            if (!scope) return;
            admin.changeSelection(scope.batches);
            setExpanded(true);
            setScope(null);
          }}>{t("selection.confirm")}</Button>
        </div>
      </DialogContent>
    </Dialog>
    {decision && !reauth && <BatchDialog decision={decision} batches={dialogTargets} draft={draft} onDraft={setDraft}
      approveReason={approveReason} onApproveReason={setApproveReason}
      trigger={trigger} otherPages={batchTargets.filter(({ batchId }) => !rowIds.has(batchId)).length} expanded={expanded}
      onClose={dismissConfirmations} progress={job ? { done: job.results.length, total: jobTotal, stopping } : undefined}
      onSubmit={(items) => void runBatch({ decision, pending: items, results: [] }, admin.token.current)}
      onCancelRemaining={() => { stop.current = true; setStopping(true); }} />}
    {single && !reauth && <SingleRejectDialog domain={single.display.domain} busy={Boolean(busySingle)} error={singleError}
      reason={singleReason} onReason={setSingleReason}
      onClose={() => setSingle(null)} onSubmit={(reason) => void decideOne(single, "reject", reason)} />}
    {reauth && <ReauthDialog error={issue === "expired" ? "" : issueMessage} loading={admin.authenticating}
      progress={job ? { done: job.results.length, remaining: job.pending.length } : undefined}
      onSubmit={(token) => void verifyAndContinue(token)} onExit={() => signOut(true)} />}
  </section>;
}
