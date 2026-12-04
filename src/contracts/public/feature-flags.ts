import { z } from "zod";
import { isoDateTimeSchema } from "../shared/ids";

export const directoryFeatureFlagsSchemaVersion = "1" as const;

export const extensionVersionSchema = z
  .string()
  .regex(/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2,3}$/)
  .refine((value) => value.split(".").every((part) => Number(part) <= 65535));

export const directoryCapabilitiesSchema = z
  .object({
    directoryImportEnabled: z.boolean(),
    directoryWebBridgeEnabled: z.boolean(),
    observationContributionEnabled: z.boolean(),
  })
  .strict();

export const directoryFeatureFlagsDtoSchema = directoryCapabilitiesSchema
  .extend({
    schemaVersion: z.literal(directoryFeatureFlagsSchemaVersion),
    updatedAt: isoDateTimeSchema,
    ttlSeconds: z.number().int().min(1).max(3600),
    minExtensionVersion: extensionVersionSchema.nullable(),
    notice: z.string().trim().min(1).max(500).nullable(),
  })
  .strict();

export type DirectoryCapabilities = z.infer<typeof directoryCapabilitiesSchema>;
export type DirectoryFeatureFlagsDto = z.infer<
  typeof directoryFeatureFlagsDtoSchema
>;

export const disabledDirectoryCapabilities: Readonly<DirectoryCapabilities> =
  Object.freeze({
    directoryImportEnabled: false,
    directoryWebBridgeEnabled: false,
    observationContributionEnabled: false,
  });
