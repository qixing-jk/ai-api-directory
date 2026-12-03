import type { AdminBatchDecisionResponse, AdminBatchDecisionResult, AdminObservationBatch } from "~/contracts/admin/observation-queue";
import { authExpired, authHeaders, observationsPath } from "./queue-client";

export type BatchDecision = "approve" | "reject";
export type WorkItem = { batch: AdminObservationBatch; reason: string };
export type BatchOutcome = { item: WorkItem; code: 200 | 404 | 409 | 422 | 503 | "unknown" | "cancelled" };
export type BatchJob = { decision: BatchDecision; pending: WorkItem[]; results: BatchOutcome[] };
export type BatchGroup = "completed" | "conflict" | "blocked" | "temporary";

export function outcomeGroup({ code }: BatchOutcome): BatchGroup {
  if (code === 200) return "completed";
  if (code === 404 || code === 409) return "conflict";
  if (code === 422) return "blocked";
  return "temporary";
}

export async function submitBatchChunk(decision: BatchDecision, items: WorkItem[], token: string) {
  const response = await fetch(observationsPath + "/batch-decision", {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ decision, items: items.map(({ batch, reason }) => ({ batchId: batch.batchId, reason })) }),
    signal: AbortSignal.timeout(30_000),
  });
  if (authExpired(response)) return null;
  if (!response.ok) throw new Error("batch_review_unavailable");
  const data: AdminBatchDecisionResponse = await response.json();
  const results = new Map<string, AdminBatchDecisionResult>(data.results.map((result) => [result.batchId, result]));
  return items.map((item): BatchOutcome => {
    const result = results.get(item.batch.batchId);
    return { item, code: result ? result.ok ? 200 : result.statusCode : "unknown" };
  });
}
