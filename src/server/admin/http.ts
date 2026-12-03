import "server-only";

export function adminJson(payload: unknown, status = 200): Response {
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(status === 401 && { "WWW-Authenticate": 'Bearer realm="admin"' }),
    },
  });
}
