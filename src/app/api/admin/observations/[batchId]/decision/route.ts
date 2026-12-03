import { z } from "zod";
import {
  ObservationBatchNotFoundError,
  ObservationPublicationError,
  ObservationReviewConflictError,
} from "~/domain/observation/review";
import { authenticateAdmin } from "~/server/admin/auth";
import { adminJson } from "~/server/admin/http";
import {
  ObservationBodyTooLargeError,
  readObservationBody,
} from "~/server/observations/request";
import { observationStore } from "~/server/observations/runtime-store";

const decisionSchema = z.discriminatedUnion("decision", [
  z.strictObject({
    decision: z.literal("approve"),
    reason: z.string().trim().min(1).max(1000),
    publish: z.boolean().optional(),
  }),
  z.strictObject({
    decision: z.literal("reject"),
    reason: z.string().trim().min(1).max(1000),
    publish: z.literal(false).optional(),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ batchId: string }> },
): Promise<Response> {
  const admin = authenticateAdmin(request.headers);
  if (!admin.ok)
    return adminJson({ error: "admin_access_denied" }, admin.status);
  const { batchId } = await context.params;
  if (!z.uuid().safeParse(batchId).success)
    return adminJson({ error: "invalid_observation_batch_id" }, 400);
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return adminJson({ error: "observation_json_required" }, 415);
  let input: unknown;
  try {
    input = await readObservationBody(request);
  } catch (error) {
    if (error instanceof ObservationBodyTooLargeError)
      return adminJson({ error: "observation_payload_too_large" }, 413);
    return adminJson({ error: "invalid_observation_decision" }, 400);
  }
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success)
    return adminJson({ error: "invalid_observation_decision" }, 400);
  try {
    const review = await observationStore().decide({
      ...parsed.data,
      batchId,
      reviewer: admin.reviewer,
      decidedAt: new Date().toISOString(),
      publish: parsed.data.publish ?? false,
    });
    return adminJson({ batchId, status: review.status, review });
  } catch (error) {
    if (error instanceof ObservationBatchNotFoundError)
      return adminJson({ error: "observation_batch_not_found" }, 404);
    if (error instanceof ObservationReviewConflictError)
      return adminJson({ error: "observation_review_conflict" }, 409);
    if (error instanceof ObservationPublicationError)
      return adminJson({ error: "observation_publication_not_allowed" }, 422);
    return adminJson({ error: "observation_review_unavailable" }, 503);
  }
}
