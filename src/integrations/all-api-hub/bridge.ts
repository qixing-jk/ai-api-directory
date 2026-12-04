import { z } from "zod";
import {
  publicDirectorySiteDtoSchema,
  type PublicDirectorySiteDto,
} from "~/contracts/public/directory";
import {
  directoryFeatureFlagsDtoSchema,
  extensionVersionSchema,
  type DirectoryFeatureFlagsDto,
} from "~/contracts/public/feature-flags";
import { resolveDirectoryCapabilities } from "~/domain/directory/feature-flags";

const acknowledgementSchema = z
  .object({
    type: z.literal("ALL_API_HUB_DIRECTORY_IMPORT_ACK"),
    requestId: z.string(),
    schemaVersion: z.literal("1"),
    extensionVersion: extensionVersionSchema,
    status: z.enum(["accepted", "rejected"]),
  })
  .strict();

export type ImportBridgeState =
  | "checking"
  | "ready"
  | "pending"
  | "opened"
  | "disabled"
  | "unavailable"
  | "rejected";

function webRequestAllowed(flags: DirectoryFeatureFlagsDto): boolean {
  const age = Date.now() - Date.parse(flags.updatedAt);
  return (
    Number.isFinite(age) &&
    age >= 0 &&
    age < flags.ttlSeconds * 1000 &&
    flags.directoryImportEnabled &&
    flags.directoryWebBridgeEnabled
  );
}

export async function fetchBridgeFlags(
  signal: AbortSignal,
): Promise<DirectoryFeatureFlagsDto | null | "unavailable"> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 3000);
  try {
    const response = await fetch("/api/directory/flags", {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.any([signal, timeout.signal]),
    });
    if (!response.ok) return "unavailable";
    const parsed = directoryFeatureFlagsDtoSchema.safeParse(
      await response.json(),
    );
    if (!parsed.success) return null;
    return webRequestAllowed(parsed.data) ? parsed.data : null;
  } catch {
    return signal.aborted ? null : "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

export async function requestDirectoryImport(
  site: PublicDirectorySiteDto,
  signal: AbortSignal,
): Promise<ImportBridgeState> {
  // Refresh at the action boundary; a previously enabled page cannot bypass a kill switch.
  const flags = await fetchBridgeFlags(signal);
  if (signal.aborted || !flags || flags === "unavailable") return "disabled";
  const parsedSite = publicDirectorySiteDtoSchema.safeParse(site);
  if (!parsedSite.success) return "rejected";
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    const finish = (state: ImportBridgeState) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      signal.removeEventListener("abort", onAbort);
      resolve(state);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin)
        return;
      const ack = acknowledgementSchema.safeParse(event.data);
      if (!ack.success || ack.data.requestId !== requestId) return;
      const capabilities = resolveDirectoryCapabilities(flags, {
        extensionVersion: ack.data.extensionVersion,
      });
      finish(
        ack.data.status === "accepted" &&
          capabilities.directoryImportEnabled &&
          capabilities.directoryWebBridgeEnabled
          ? "opened"
          : "rejected",
      );
    };
    const onAbort = () => finish("unavailable");
    const timer = setTimeout(() => finish("unavailable"), 800);
    window.addEventListener("message", onMessage);
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      // This is a public-data handoff only. The extension owns consent, validation and saving.
      window.postMessage(
        {
          type: "ALL_API_HUB_DIRECTORY_IMPORT_REQUEST",
          requestId,
          schemaVersion: "1",
          site: parsedSite.data,
        },
        window.location.origin,
      );
    } catch {
      finish("unavailable");
    }
  });
}
