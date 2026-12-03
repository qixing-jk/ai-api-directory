"use client";

import { CheckCircle2, CircleAlert, Eye, EyeOff, KeyRound, LoaderCircle, LogOut, RefreshCw, ShieldAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { adminTestIds as ids } from "~/components/admin/test-ids";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { CopyControl } from "~/components/directory/copy-control";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/components/ui/dialog";

type ReviewStatus = "pending" | "approved" | "rejected";
type Entry = { kind: string; payload: Record<string, unknown> };
type Batch = {
  batchId: string; source: string; generatedAt: string; status: ReviewStatus;
  entries: Entry[]; summary: { riskReviewItems: number }; zeroSecretCheck: boolean;
  review: { reviewedAt: string; reason: string } | null;
};
type Queue = { batches: Batch[]; stats: { batches: Record<ReviewStatus, number> } };

export default function AdminPage() {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const dateLocale = locale === "zh-cn" ? "zh-CN" : "en-US";
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [savedToken, setSavedToken] = useState("");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [status, setStatus] = useState<ReviewStatus>("pending");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeKind, setNoticeKind] = useState<"success" | "conflict">("success");
  const [rejecting, setRejecting] = useState<Batch | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState(false);
  const [busyBatch, setBusyBatch] = useState("");
  const [checking, setChecking] = useState(false);

  const loadQueue = useCallback(async (accessToken: string, authAttempt = false) => {
    try {
    const response = await fetch("/api/admin/observations", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (response.status === 401 || response.status === 403) {
      localStorage.removeItem("admin-review-token");
      setSavedToken("");
      setAuthenticated(false);
      setQueue(null);
      setError(t(authAttempt ? "auth.invalidToken" : "auth.sessionExpired"));
      return false;
    }
    if (!response.ok) {
      setError(t("auth.networkError"));
      return false;
    }
    setQueue((await response.json()) as Queue);
    setAuthenticated(true);
    setSavedToken(accessToken);
    setError("");
    return true;
    } catch {
      setError(t("auth.networkError"));
      return false;
    }
  }, [t]);

  const checkStatus = useCallback(async () => {
    setChecking(true);
    setError("");
    try {
      const response = await fetch("/api/admin/status", { cache: "no-store" });
      if (!response.ok) throw new Error("status_unavailable");
      setConfigured((await response.json()).configured === true);
    } catch {
      setError(t("auth.networkError"));
    } finally {
      setChecking(false);
    }
  }, [t]);

  useEffect(() => {
    void fetch("/api/admin/status", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        setConfigured(result.configured === true);
        const existing = localStorage.getItem("admin-review-token");
        if (!existing) return;
        const queueResponse = await fetch("/api/admin/observations", {
          headers: { Authorization: `Bearer ${existing}` },
          cache: "no-store",
        });
        if (queueResponse.status === 401 || queueResponse.status === 403) {
          localStorage.removeItem("admin-review-token");
          setError(t("auth.sessionExpired"));
        } else if (queueResponse.ok) {
          setQueue((await queueResponse.json()) as Queue);
          setAuthenticated(true);
          setSavedToken(existing);
        } else setError(t("auth.networkError"));
      })
      .catch(() => { setConfigured(true); setError(t("auth.networkError")); });
  }, [t]);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.trim()) return;
    setLoading(true);
    setError("");
    try {
      const success = await loadQueue(token.trim(), true);
      if (success) setToken("");
    } catch {
      setError(t("auth.networkError"));
    } finally {
      setLoading(false);
    }
  }

  async function decide(batch: Batch, decision: "approve" | "reject", note: string) {
    setBusyBatch(batch.batchId);
    setError("");
    setNotice("");
    try {
    const response = await fetch(`/api/admin/observations/${batch.batchId}/decision`, {
      method: "POST",
      headers: { Authorization: `Bearer ${savedToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ decision, reason: note, ...(decision === "approve" ? { publish: true } : { publish: false }) }),
    });
    if (response.status === 401 || response.status === 403) {
      await loadQueue(savedToken);
    } else if (response.status === 409) {
      setNotice(t("queue.conflictNotice"));
      setNoticeKind("conflict");
      setRejecting(null);
      setReason("");
      await loadQueue(savedToken);
    } else if (!response.ok) {
      setError(t("queue.actionFailed"));
    } else {
      setNotice(t(decision === "approve" ? "queue.approveSuccess" : "queue.rejectSuccess", { domain: domainOf(batch) }));
      setNoticeKind("success");
      setQueue((current) => {
        if (!current) return current;
        const nextCounts = { ...current.stats.batches };
        nextCounts.pending = Math.max(0, nextCounts.pending - 1);
        nextCounts[decision === "approve" ? "approved" : "rejected"] += 1;
        const updatedBatch = {
          ...batch,
          status: decision === "approve" ? "approved" : "rejected" as ReviewStatus,
          review: { reviewedAt: new Date().toISOString(), reason: note },
        };
        return {
          batches: current.batches.map((candidate) => candidate.batchId === batch.batchId ? updatedBatch : candidate),
          stats: { ...current.stats, batches: nextCounts },
        };
      });
      setRejecting(null);
      setReason("");
      await loadQueue(savedToken);
    }
    } catch {
      setError(t("queue.actionFailed"));
    } finally {
      setBusyBatch("");
    }
  }

  function logout() {
    localStorage.removeItem("admin-review-token");
    setAuthenticated(false);
    setSavedToken("");
    setQueue(null);
    setError("");
  }

  const batches = useMemo(() => queue?.batches.filter((batch) => batch.status === status) ?? [], [queue, status]);
  if (configured === null) return <div className="mx-auto mt-12 max-w-md animate-pulse rounded-xl border bg-surface p-8" aria-label={t("queue.loading")} />;

  if (!configured || !authenticated) return (
    <section className="mx-auto mt-2 max-w-md rounded-xl border bg-surface p-7 shadow-sm sm:p-8">
      <div className="mb-5 flex size-11 items-center justify-center rounded-lg bg-surface-muted text-foreground"><KeyRound aria-hidden="true" /></div>
      <h1 className="text-xl font-semibold tracking-tight">{t("auth.title")}</h1>
      {configured && <p className="mt-2 text-sm leading-6 text-muted-foreground">{t("auth.subtitle")}</p>}
      {!configured && error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      {!configured ? <div data-testid={ids.unconfiguredBanner} className="mt-6 rounded-lg border border-warning/30 bg-warning/8 p-4">
        <h2 className="text-sm font-medium">{t("auth.serverUnconfiguredTitle")}</h2>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">{t("auth.serverUnconfiguredDesc")}</p>
        <Button className="mt-4" variant="outline" disabled={checking} onClick={() => void checkStatus()}>{checking ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}{checking ? t("auth.checking") : t("auth.recheck")}</Button>
      </div> : <form data-testid={ids.authForm} className="mt-6 space-y-4" onSubmit={login}>
        <label className="block space-y-2 text-sm font-medium" htmlFor={ids.tokenInput}>{t("auth.tokenLabel")}
          <div className="relative"><Input id={ids.tokenInput} data-testid={ids.tokenInput} type={showToken ? "text" : "password"} autoComplete="current-password" placeholder={t("auth.tokenPlaceholder")} value={token} onChange={(event) => setToken(event.target.value)} aria-invalid={Boolean(error)} disabled={loading} className="pr-10" /><button type="button" aria-label={t(showToken ? "auth.hideToken" : "auth.showToken")} className="absolute inset-y-0 right-2 flex items-center text-muted-foreground hover:text-foreground" onClick={() => setShowToken((visible) => !visible)}>{showToken ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
        </label>
        {error && <p data-testid={ids.authError} role="alert" className="text-sm text-danger">{error}</p>}
        <Button data-testid={ids.authSubmit} className="w-full" disabled={loading || !token.trim()}>{loading && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}{loading ? t("auth.submitting") : t("auth.submit")}</Button>
      </form>}
    </section>
  );

  return <section className="space-y-7">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-3xl font-semibold tracking-tight">{t("queue.title")}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{t("queue.subtitle")}</p></div>
      <div className="flex items-center gap-2"><Badge variant="secondary"><CheckCircle2 className="mr-1 size-3.5" />{t("auth.verified")}</Badge><Button variant="ghost" onClick={logout}><LogOut aria-hidden="true" />{t("auth.logout")}</Button></div>
    </header>
    {error && <p data-testid={ids.sessionExpiredBanner} role="alert" className="rounded-lg border border-danger/25 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice && <p role="status" className={noticeKind === "success" ? "flex items-center gap-2 rounded-lg border border-success/25 bg-success/8 p-3 text-sm text-success" : "flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/8 p-3 text-sm"}>{noticeKind === "success" ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <CircleAlert className="size-4" aria-hidden="true" />}{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
      <Tabs value={status} onValueChange={(value) => setStatus(value as ReviewStatus)}>
        <TabsList variant="line" aria-label={t("queue.title")}>
          {(["pending", "approved", "rejected"] as const).map((tab) => <TabsTrigger key={tab} value={tab} data-testid={ids[`tab${tab[0].toUpperCase()}${tab.slice(1)}` as keyof typeof ids]}>{t(`queue.${tab}`)} <span className="font-mono tabular-nums text-xs">{queue?.stats.batches[tab] ?? 0}</span></TabsTrigger>)}
        </TabsList>
      </Tabs>
      <Button variant="outline" onClick={() => void loadQueue(savedToken)}><RefreshCw aria-hidden="true" />{t("queue.refresh")}</Button>
    </div>
    {batches.length === 0 ? <div className="rounded-lg border border-dashed p-10 text-center"><CircleAlert className="mx-auto size-5 text-muted-foreground" aria-hidden="true" /><h2 className="mt-3 font-medium">{t(`empty.${status}Title`)}</h2><p className="mt-1 text-sm text-muted-foreground">{t(`empty.${status}Desc`)}</p><Button className="mt-4" variant="outline" onClick={() => status === "pending" ? void loadQueue(savedToken) : setStatus("pending")}>{status === "pending" ? t("queue.refresh") : t("empty.backToPending")}</Button></div> :
      <div className="space-y-3">{batches.map((batch) => {
        const domain = domainOf(batch);
        const sites = batch.entries.filter((entry) => entry.kind === "site");
        const endpoints = batch.entries.filter((entry) => entry.kind === "endpoint");
        const safe = batch.zeroSecretCheck;
        return <article key={batch.batchId} data-testid={ids.batchCard(batch.batchId)} className={`rounded-xl border bg-surface p-5 ${safe ? "" : "border-danger/30"}`}>
          <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{sites.map(({ payload }) => String(payload.displayName ?? payload.siteKey)).join(", ") || domain}</h2><Badge variant="outline" className="font-mono text-xs">{batch.source}</Badge><Badge variant={batch.status === "pending" ? "secondary" : "outline"}>{t(`queue.${batch.status}`)}</Badge><span className={`ml-auto inline-flex items-center gap-1.5 text-xs ${safe ? "text-success" : "text-danger"}`}>{safe ? <CheckCircle2 size={14} /> : <ShieldAlert size={14} />}{safe ? t("queue.zeroSecretPass") : t("queue.zeroSecretFail")}</span></div>
          <dl className="mt-4 grid gap-x-6 gap-y-3 border-t pt-4 text-xs sm:grid-cols-2 lg:grid-cols-[1.1fr_0.7fr_1fr_1.6fr]">
            <div><dt className="text-muted-foreground">{t("queue.domainLabel")}</dt><dd className="mt-1 break-all font-mono">{domain}</dd></div>
            <div><dt className="text-muted-foreground">{t("queue.siteTypeLabel")}</dt><dd className="mt-1 font-mono">{sites.map(({ payload }) => String(payload.siteType ?? "unknown")).join(", ") || "unknown"}</dd></div>
            <div><dt className="text-muted-foreground">{t("queue.submittedAtLabel")}</dt><dd className="mt-1 font-mono tabular-nums" title={new Intl.DateTimeFormat(dateLocale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(batch.generatedAt))}>{new Intl.DateTimeFormat(dateLocale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(batch.generatedAt))}</dd></div>
            <div><dt className="text-muted-foreground">{t("queue.endpointsLabel")}</dt><dd className="mt-1 space-y-1 font-mono">{endpoints.map(({ payload }, index) => { const endpoint = String(payload.publicUrl ?? payload.origin); const endpointId = `${batch.batchId}-${index}`; return <div key={endpointId} className="flex min-w-0 items-center gap-1"><span className="min-w-0 truncate" title={endpoint}>{String(payload.endpointKind)} · {endpoint}</span><CopyControl text={endpoint} kind="address" testId={ids.endpointCopy(endpointId)} compact /></div>; })}</dd></div>
          </dl>
          {batch.review && <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">{new Intl.DateTimeFormat(dateLocale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(batch.review.reviewedAt))} · {batch.review.reason}</p>}
          {batch.status === "pending" && <div className="mt-4 flex flex-wrap justify-end gap-2 border-t pt-4">{!safe && <span className="mr-auto self-center text-xs text-danger">{t("queue.noSecretHint")}</span>}<Button variant="outline" disabled={busyBatch === batch.batchId} data-testid={ids.rejectButton(batch.batchId)} onClick={() => { setRejecting(batch); setReason(""); setReasonError(false); }}>{t("queue.reject")}</Button><Button disabled={!safe || busyBatch === batch.batchId} data-testid={ids.approveButton(batch.batchId)} onClick={() => void decide(batch, "approve", t("queue.zeroSecretReason"))}>{busyBatch === batch.batchId && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}{busyBatch === batch.batchId ? t("queue.approving") : t("queue.approve")}</Button></div>}
        </article>;
      })}</div>}
    <Dialog open={Boolean(rejecting)} onOpenChange={(open) => { if (!open && busyBatch !== rejecting?.batchId) setRejecting(null); }}>
      {rejecting && <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto p-6 sm:max-w-md">
        <form onSubmit={(event) => { event.preventDefault(); if (!reason.trim() || reason.trim().length > 200) { setReasonError(true); return; } void decide(rejecting, "reject", reason.trim()); }}>
          <DialogTitle className="text-lg font-semibold">{t("rejectDialog.title")}</DialogTitle>
          <DialogDescription className="mt-2">{t("rejectDialog.description", { domain: domainOf(rejecting) })}</DialogDescription>
          <p className="mt-5 text-xs font-medium text-muted-foreground">{t("rejectDialog.presetsLabel")}</p>
          <div className="mt-2 flex flex-wrap gap-2">{t.raw("rejectDialog.presets").map((preset: string) => <Button key={preset} type="button" variant="outline" size="sm" disabled={busyBatch === rejecting.batchId} onClick={() => { setReason(preset); setReasonError(false); }}>{preset}</Button>)}</div>
          <label className="mt-4 block space-y-2 text-sm font-medium" htmlFor="admin-reject-reason">{t("rejectDialog.reasonLabel")}<textarea id="admin-reject-reason" data-testid={ids.rejectReasonInput} aria-invalid={reasonError} maxLength={200} rows={4} value={reason} onChange={(event) => { setReason(event.target.value); if (reasonError) setReasonError(false); }} placeholder={t("rejectDialog.reasonPlaceholder")} className="w-full rounded-lg border border-border bg-transparent p-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-focus/50" /></label>
          {reasonError && <p role="alert" className="mt-2 text-sm text-danger">{t("rejectDialog.reasonRequired")}</p>}
          {error && <p role="alert" className="mt-2 rounded-md border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" type="button" disabled={busyBatch === rejecting.batchId} onClick={() => setRejecting(null)}>{t("rejectDialog.cancel")}</Button><Button variant="destructive" type="submit" data-testid={ids.rejectConfirm} disabled={busyBatch === rejecting.batchId}>{busyBatch === rejecting.batchId && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}{busyBatch === rejecting.batchId ? t("rejectDialog.submitting") : t("rejectDialog.confirm")}</Button></div>
        </form>
      </DialogContent>}
    </Dialog>
  </section>;
}

function domainOf(batch: Batch): string {
  const site = batch.entries.find((entry) => entry.kind === "site");
  const origin = site?.payload.origin;
  if (typeof origin === "string") {
    try { return new URL(origin).host; } catch { return origin; }
  }
  const endpoint = batch.entries.find((entry) => entry.kind === "endpoint")?.payload.origin;
  if (typeof endpoint === "string") {
    try { return new URL(endpoint).host; } catch { return endpoint; }
  }
  return "—";
}
