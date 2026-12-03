import { adminBatchDecisionSchema, type AdminBatchDecisionResponse, type AdminBatchDecisionResult } from "~/contracts/admin/observation-queue";
import { authenticateAdmin } from "~/server/admin/auth";
import { adminJson } from "~/server/admin/http";
import { ObservationBodyTooLargeError, readObservationBody } from "~/server/observations/request";
import { observationStore } from "~/server/observations/runtime-store";
import { observationDecisionFailure } from "~/server/observations/review";

export async function POST(request: Request): Promise<Response> {
  const admin = authenticateAdmin(request.headers);
  if (!admin.ok) return adminJson({ error: "admin_access_denied" }, admin.status);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return adminJson({ error: "observation_json_required" }, 415);
  }

  let input: unknown;
  try {
    input = await readObservationBody(request);
  } catch (error) {
    if (error instanceof ObservationBodyTooLargeError) {
      return adminJson({ error: "observation_payload_too_large" }, 413);
    }
    return adminJson({ error: "invalid_observation_batch_decision" }, 400);
  }
  const parsed = adminBatchDecisionSchema.safeParse(input);
  if (!parsed.success) return adminJson({ error: "invalid_observation_batch_decision" }, 400);

  const { decision, publish, items } = parsed.data;
  const decidedAt = new Date().toISOString();
  const results: AdminBatchDecisionResult[] = [];
  const summary = { requested: items.length, succeeded: 0, conflicted: 0, blocked: 0, failed: 0 };
  for (const { batchId, reason } of items) {
    try {
      const review = await observationStore().decide({ batchId, decision, reason, publish, reviewer: admin.reviewer, decidedAt });
      results.push({ batchId, ok: true, status: review.status, review });
      summary.succeeded++;
    } catch (error) {
      const failure = observationDecisionFailure(error);
      results.push({ batchId, ok: false, ...failure });
      if (failure.statusCode === 409) summary.conflicted++;
      else if (failure.statusCode === 422) summary.blocked++;
      else summary.failed++;
    }
  }

  return adminJson({ summary, results } satisfies AdminBatchDecisionResponse);
}
