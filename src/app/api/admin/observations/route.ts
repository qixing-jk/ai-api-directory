import { readAdminQueueFilters, readAdminQueueIds } from "~/contracts/admin/observation-queue";
import { authenticateAdmin } from "~/server/admin/auth";
import { adminJson } from "~/server/admin/http";
import { listObservationReviews, pageObservationReviews } from "~/server/observations/review";

export async function GET(request: Request): Promise<Response> {
  const admin = authenticateAdmin(request.headers);
  if (!admin.ok)
    return adminJson({ error: "admin_access_denied" }, admin.status);
  try {
    const { searchParams } = new URL(request.url);
    if (!searchParams.size) return adminJson(await listObservationReviews());
    return adminJson(await pageObservationReviews(
      readAdminQueueFilters(searchParams),
      readAdminQueueIds(searchParams, "selection"),
      readAdminQueueIds(searchParams, "only"),
      readAdminQueueIds(searchParams, "reconcile"),
    ));
  } catch {
    return adminJson({ error: "observation_review_unavailable" }, 503);
  }
}
