import {
  directoryFeatureFlagsDtoSchema,
  disabledDirectoryCapabilities,
  extensionVersionSchema,
  type DirectoryCapabilities,
} from "~/contracts/public/feature-flags";

function meetsMinimumVersion(current: string, minimum: string): boolean {
  const currentParts = current.split(".").map(Number);
  const minimumParts = minimum.split(".").map(Number);
  for (let index = 0; index < 4; index++) {
    const difference = (currentParts[index] ?? 0) - (minimumParts[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return true;
}

export function resolveDirectoryCapabilities(
  payload: unknown,
  options: { now?: Date; extensionVersion?: string } = {},
): DirectoryCapabilities {
  const result = directoryFeatureFlagsDtoSchema.safeParse(payload);
  const version = extensionVersionSchema.safeParse(options.extensionVersion);
  if (!result.success || !version.success)
    return { ...disabledDirectoryCapabilities };
  const flags = result.data;
  const ageMs =
    (options.now ?? new Date()).getTime() - Date.parse(flags.updatedAt);
  if (
    !Number.isFinite(ageMs) ||
    ageMs < 0 ||
    ageMs >= flags.ttlSeconds * 1000 ||
    (flags.minExtensionVersion !== null &&
      !meetsMinimumVersion(version.data, flags.minExtensionVersion))
  ) {
    return { ...disabledDirectoryCapabilities };
  }
  return {
    directoryImportEnabled: result.data.directoryImportEnabled,
    directoryWebBridgeEnabled: result.data.directoryWebBridgeEnabled,
    observationContributionEnabled: result.data.observationContributionEnabled,
  };
}
