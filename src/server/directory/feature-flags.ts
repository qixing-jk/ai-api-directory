import {
  directoryFeatureFlagsDtoSchema,
  directoryFeatureFlagsSchemaVersion,
  disabledDirectoryCapabilities,
  type DirectoryFeatureFlagsDto,
} from "~/contracts/public/feature-flags";

const serverConfigurationSchema = directoryFeatureFlagsDtoSchema
  .omit({ schemaVersion: true, updatedAt: true })
  .partial();

export function readDirectoryFeatureFlags(): DirectoryFeatureFlagsDto {
  const defaults: DirectoryFeatureFlagsDto = {
    ...disabledDirectoryCapabilities,
    schemaVersion: directoryFeatureFlagsSchemaVersion,
    updatedAt: new Date().toISOString(),
    ttlSeconds: 300,
    minExtensionVersion: null,
    notice: null,
  };
  try {
    const raw = process.env.DIRECTORY_FEATURE_FLAGS;
    const config = serverConfigurationSchema.parse(
      raw === undefined ? {} : JSON.parse(raw),
    );
    const flags = directoryFeatureFlagsDtoSchema.parse({
      ...defaults,
      ...config,
    });
    // An explicitly configured value other than "false" trips the breaker.
    const killSwitch = process.env.DIRECTORY_KILL_SWITCH;
    return killSwitch !== undefined && killSwitch !== "false"
      ? { ...flags, ...disabledDirectoryCapabilities }
      : flags;
  } catch {
    // Invalid operator input must never enable capabilities or leak the config.
    return defaults;
  }
}
