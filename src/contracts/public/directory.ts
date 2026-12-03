import { z } from "zod";
import { allApiHubAuthTypes, allApiHubSupportStatuses } from "~/domain/directory/all-api-hub";
import { isSyntheticDirectorySite } from "~/domain/directory/site-policy";
import { evidenceLevels, type EvidenceLevel } from "~/domain/vocabularies";
import { publicDirectoryUrlSchema } from "../shared/public-url";
import {
  entityIdSchema,
  isoDateTimeSchema,
  slugSchema,
  versionIdSchema,
} from "../shared/ids";

const evidenceLevelValues = evidenceLevels as [EvidenceLevel, ...EvidenceLevel[]];

export const publicEvidenceSummaryDtoSchema = z
  .object({
    level: z.enum(evidenceLevelValues),
    observedAt: isoDateTimeSchema,
    publicSourceUrl: z.string().url().optional(),
  })
  .strict();

export const publicProjectionDtoSchema = z
  .object({
    entityId: entityIdSchema,
    versionId: versionIdSchema,
    slug: slugSchema,
    title: z.string().min(1),
    summary: z.string().min(1),
    publicUrl: z.string().url(),
    evidence: z.array(publicEvidenceSummaryDtoSchema),
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export type PublicEvidenceSummaryDto = z.infer<
  typeof publicEvidenceSummaryDtoSchema
>;
export type PublicProjectionDto = z.infer<typeof publicProjectionDtoSchema>;

export const publicDirectorySchemaVersion = "1" as const;

// Business taxonomy is independent of an extension's account adapter identifier.
export const directorySiteCategorySchema = z.enum([
  "model_provider",
  "inference_platform",
  "api_aggregator",
  "api_gateway",
]);

export const allApiHubMetadataDtoSchema = z
  .object({
    siteType: z
      .string()
      .max(100)
      .regex(/^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/),
    supportStatus: z.enum(allApiHubSupportStatuses),
    defaultAuthType: z.enum(allApiHubAuthTypes),
  })
  .strict();

export const publicDirectorySiteDtoSchema = z
  .object({
    slug: slugSchema,
    name: z.string().trim().min(1),
    summary: z.string().trim().min(1),
    siteCategory: directorySiteCategorySchema,
    homepageUrl: publicDirectoryUrlSchema,
    consoleUrl: publicDirectoryUrlSchema,
    apiBaseUrl: publicDirectoryUrlSchema,
    // Documentation review does not imply an authenticated API probe succeeded.
    verificationStatus: z.enum([
      "unverified",
      "official_docs",
      "connectivity_tested",
    ]),
    updatedAt: isoDateTimeSchema,
    allApiHub: allApiHubMetadataDtoSchema,
  })
  .strict()
  .refine(
    (site) => !isSyntheticDirectorySite(site.slug, site.name),
    { message: "Development fixtures cannot be published in the directory" },
  );

export const publicDirectoryExportDtoSchema = z
  .object({
    schemaVersion: z.literal(publicDirectorySchemaVersion),
    generatedAt: isoDateTimeSchema,
    sites: z.array(publicDirectorySiteDtoSchema),
  })
  .strict()
  .refine(
    (directory) =>
      new Set(directory.sites.map((site) => site.slug)).size ===
      directory.sites.length,
    { path: ["sites"], message: "Directory site slugs must be unique" },
  );

export type DirectorySiteCategory = z.infer<typeof directorySiteCategorySchema>;
export type PublicDirectorySiteDto = z.infer<
  typeof publicDirectorySiteDtoSchema
>;
export type PublicDirectoryExportDto = z.infer<
  typeof publicDirectoryExportDtoSchema
>;
