import { useCallback, useEffect, useRef, useState } from "react";
import {
  readAdminQueueFilters, type AdminObservationBatch, type AdminObservationQueueResponse, type AdminQueueFilters,
} from "~/contracts/admin/observation-queue";
import { adminTokenKey, fetchQueue, filtersFromLocation, updateQueueLocation } from "./queue-client";

const defaults = readAdminQueueFilters(new URLSearchParams());
type QueueIssue = "" | "invalid" | "expired" | "network" | "load";

export function useAdminQueue() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [reauth, setReauth] = useState(false);
  const [issue, setIssue] = useState<QueueIssue>("");
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState(defaults);
  const [queue, setQueue] = useState<AdminObservationQueueResponse | null>(null);
  const [stale, setStale] = useState(false);
  const [clamped, setClamped] = useState<{ from: number; to: number } | null>(null);
  const [pruned, setPruned] = useState(0);
  const [selected, setSelected] = useState<AdminObservationBatch[]>([]);
  const [only, setOnly] = useState<string[]>([]);
  const token = useRef("");
  const selectedRef = useRef<AdminObservationBatch[]>([]);
  const filtersRef = useRef(defaults);
  const onlyRef = useRef<string[]>([]);
  const requestRef = useRef<AbortController | null>(null);
  const prunePending = useRef(false);

  const changeSelection = useCallback((list: AdminObservationBatch[]) => {
    selectedRef.current = list;
    setSelected(list);
  }, []);

  const expire = useCallback(() => {
    token.current = "";
    localStorage.removeItem(adminTokenKey);
    setIssue("expired");
    setReauth(true);
  }, []);

  const load = useCallback(async (next: AdminQueueFilters, accessToken = token.current, verifying = false, prune = false, reconcile: string[] = []) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setIssue("");
    try {
      const data = await fetchQueue(accessToken, next, selectedRef.current.map(({ batchId }) => batchId), onlyRef.current, controller.signal, reconcile);
      if (controller.signal.aborted) return false;
      if (!data) {
        if (verifying) {
          localStorage.removeItem(adminTokenKey);
          setIssue("invalid");
        } else expire();
        return false;
      }

      if (prune || prunePending.current) {
        const allowed = new Set(data.matchingSelection);
        const visible = new Map(data.batches.map((batch) => [batch.batchId, batch]));
        const prior = selectedRef.current;
        const matching = prior.filter(({ batchId }) => allowed.has(batchId)).map((batch) => visible.get(batch.batchId) ?? batch);
        changeSelection(matching);
        setPruned(prior.length - matching.length);
        prunePending.current = false;
      }

      if (verifying) {
        token.current = accessToken;
        localStorage.setItem(adminTokenKey, accessToken);
        setAuthenticated(true);
        setReauth(false);
      }
      const current = { ...next, page: data.pagination.page };
      filtersRef.current = current;
      setFilters(current);
      setQueue(data);
      setStale(false);
      if (current.page !== next.page) setClamped({ from: next.page, to: current.page });
      updateQueueLocation(current, true);
      return data;
    } catch {
      if (!controller.signal.aborted) setIssue(verifying ? "network" : "load");
      return false;
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  }, [changeSelection, expire]);

  const check = useCallback(async () => {
    setChecking(true);
    setIssue("");
    try {
      const response = await fetch("/api/admin/status", { cache: "no-store" });
      if (!response.ok) throw new Error("admin_status_unavailable");
      const data = await response.json();
      setConfigured(data.configured === true);
      return data.configured === true;
    } catch {
      setConfigured((current) => current ?? true);
      setIssue("network");
      return false;
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!(await check()) || !active) return;
      const existing = localStorage.getItem(adminTokenKey);
      if (!existing) return;
      setAuthenticating(true);
      await load(filtersFromLocation(), existing, true);
      if (active) setAuthenticating(false);
    })();
    return () => {
      active = false;
      requestRef.current?.abort();
    };
  }, [check, load]);

  async function authenticate(accessToken: string) {
    setAuthenticating(true);
    try {
      return await load(reauth ? filtersRef.current : filtersFromLocation(), accessToken, true);
    } finally {
      setAuthenticating(false);
    }
  }

  function navigate(next: AdminQueueFilters, replace = false, subset: string[] = []) {
    const prior = filtersRef.current;
    const changedStatus = next.status !== prior.status;
    const changedCriteria = Object.entries(next).some(([key, value]) =>
      key !== "page" && key !== "pageSize" && String(value) !== String(prior[key as keyof AdminQueueFilters]));
    if (changedStatus) {
      setPruned(selectedRef.current.length);
      changeSelection([]);
    } else setPruned(0);
    const visibleIds = subset.length ? subset : changedCriteria ? [] : onlyRef.current;
    prunePending.current = changedStatus ? false : changedCriteria || prunePending.current;
    onlyRef.current = visibleIds;
    setOnly(visibleIds);
    filtersRef.current = next;
    setFilters(next);
    setClamped(null);
    setStale(true);
    updateQueueLocation(next, replace);
    return load(next);
  }

  function showOnly(ids: string[]) {
    onlyRef.current = ids;
    setOnly(ids);
    return navigate({ ...filtersRef.current, page: 1 }, true, ids);
  }

  function signOut(preserve: boolean) {
    requestRef.current?.abort();
    localStorage.removeItem(adminTokenKey);
    token.current = "";
    setAuthenticated(false);
    setReauth(false);
    setQueue(null);
    setIssue(preserve ? "expired" : "");
    if (!preserve) {
      changeSelection([]);
      onlyRef.current = [];
      setOnly([]);
    }
  }

  function removeResolved(ids: string[], status: "approved" | "rejected") {
    const resolved = new Set(ids);
    setQueue((current) => {
      if (!current) return current;
      const visibleCount = current.batches.filter(({ batchId }) => resolved.has(batchId)).length;
      const count = resolved.size;
      if (!count) return current;
      return {
        ...current,
        batches: current.batches.filter(({ batchId }) => !resolved.has(batchId)),
        stats: {
          ...current.stats,
          batches: {
            ...current.stats.batches,
            pending: Math.max(0, current.stats.batches.pending - count),
            [status]: current.stats.batches[status] + count,
          },
          filteredTotal: Math.max(0, current.stats.filteredTotal - visibleCount),
        },
      };
    });
  }

  return {
    configured, checking, authenticating, authenticated, reauth, issue, loading, stale, filters, queue, clamped, pruned, selected, only,
    token, filtersRef, selectedRef, changeSelection, setIssue, check, load, authenticate, navigate, showOnly, expire, signOut, removeResolved,
  };
}
