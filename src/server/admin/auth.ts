import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const bearerToken = /^[A-Za-z0-9._~+/-]+=*$/;

export function authenticateAdmin(headers: Pick<Headers, "get">) {
  const expected = process.env.ADMIN_REVIEW_TOKEN;
  const supplied = /^Bearer +([^ ]+)$/i.exec(
    headers.get("authorization") ?? "",
  )?.[1];
  if (!expected || !bearerToken.test(expected) || !supplied) {
    return { ok: false, status: 401 } as const;
  }
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(expected), digest(supplied))) {
    return { ok: false, status: 403 } as const;
  }
  return {
    ok: true,
    reviewer: process.env.ADMIN_REVIEWER_ID?.trim() || "admin-review-token",
  } as const;
}
