import { authenticateAdmin } from "~/server/admin/auth";
import { adminJson } from "~/server/admin/http";
import { listObservationReviews } from "~/server/observations/review";

export async function GET(request: Request): Promise<Response> {
  const admin = authenticateAdmin(request.headers);
  if (!admin.ok)
    return adminJson({ error: "admin_access_denied" }, admin.status);
  try {
    return adminJson(await listObservationReviews());
  } catch {
    return adminJson({ error: "observation_review_unavailable" }, 503);
  }
}
