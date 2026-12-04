import { adminJson } from "~/server/admin/http";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return adminJson({ configured: Boolean(process.env.ADMIN_REVIEW_TOKEN) });
}
