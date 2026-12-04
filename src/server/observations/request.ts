const maxObservationBodyBytes = 256 * 1024;

export class ObservationBodyTooLargeError extends Error {}

export async function readObservationBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > maxObservationBodyBytes) {
    await request.body?.cancel();
    throw new ObservationBodyTooLargeError();
  }
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxObservationBodyBytes) {
        await reader.cancel();
        throw new ObservationBodyTooLargeError();
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  const input: unknown = JSON.parse(text);
  // Bound traversal before recursive policy/schema validation, including unknown keys.
  const pending = [{ value: input, depth: 0 }];
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (depth > 16) throw new Error("Payload nesting limit exceeded");
    if (typeof value === "object" && value !== null) {
      for (const child of Object.values(value))
        pending.push({ value: child, depth: depth + 1 });
    }
  }
  return input;
}
