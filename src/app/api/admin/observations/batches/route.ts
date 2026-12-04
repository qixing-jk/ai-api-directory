import { authenticateAdmin } from "~/server/admin/auth";
import { adminJson } from "~/server/admin/http";
import { createObservationBatchSchema } from "~/contracts/import/observation";
import { observationSource } from "~/domain/observation/policy";
import { observationStore } from "~/server/observations/runtime-store";
import { ObservationBatchConflictError } from "~/server/observations/store";
import { ObservationBodyTooLargeError, readObservationBody } from "~/server/observations/request";

export async function POST(request: Request): Promise<Response> {
  const admin = authenticateAdmin(request.headers);
  if (!admin.ok) return adminJson({ error: "admin_access_denied" }, admin.status);

  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return adminJson({ error: "observation_json_required" }, 415);
  }

  let body: unknown;
  try {
    body = await readObservationBody(request);
  } catch (error) {
    if (error instanceof ObservationBodyTooLargeError) {
      return adminJson({ error: "observation_payload_too_large" }, 413);
    }
    return adminJson({ error: "invalid_observation_batch" }, 400);
  }

  const parsed = createObservationBatchSchema().safeParse(body);
  if (!parsed.success || parsed.data.source !== observationSource.adminImport) {
    return adminJson({ error: "invalid_observation_batch" }, 400);
  }

  try {
    const receipt = await observationStore().appendBatch(parsed.data);
    return adminJson(receipt, receipt.status === "accepted" ? 201 : 200);
  } catch (error) {
    if (error instanceof ObservationBatchConflictError) {
      return adminJson({ error: "observation_batch_conflict" }, 409);
    }
    return adminJson({ error: "observation_storage_unavailable" }, 503);
  }
}
