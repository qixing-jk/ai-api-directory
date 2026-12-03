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

const publicModelPriceDtoSchema = z
  .strictObject({
    currency: z.string().regex(/^[A-Z]{3}$/),
    billingUnit: z.enum([
      "per_1m_tokens",
      "ratio_multiplier",
      "per_request",
      "minimum_recharge",
      "unknown",
    ]),
    inputPer1M: z.number().nonnegative().optional(),
    outputPer1M: z.number().nonnegative().optional(),
    cacheReadPer1M: z.number().nonnegative().optional(),
    cacheWritePer1M: z.number().nonnegative().optional(),
    requestFee: z.number().nonnegative().optional(),
    minimumRecharge: z.number().nonnegative().optional(),
    isComparableTokenPrice: z.boolean(),
    observedAt: isoDateTimeSchema,
    evidenceLevel: z.enum(evidenceLevelValues),
  });

export const publicDirectoryModelDtoSchema = z.strictObject({
  modelKey: slugSchema,
  displayName: z.string().trim().min(1).max(200),
  family: z.string().trim().min(1).max(100),
  contextWindow: z.number().int().positive().optional(),
  capabilities: z.array(z.string().trim().min(1).max(100)),
  routeModelId: z.string().trim().min(1).max(200),
  price: publicModelPriceDtoSchema.optional(),
});

const publicDirectoryModelsSchema = z
  .array(publicDirectoryModelDtoSchema)
  .optional()
  .superRefine((models, context) => {
    if (!models) return;
    const keys = models.map(({ modelKey, routeModelId }) => `${modelKey}\0${routeModelId}`);
    if (new Set(keys).size !== keys.length)
      context.addIssue({ code: "custom", message: "Model routes must be unique" });
  });

export type PublicDirectoryModelDto = z.infer<
  typeof publicDirectoryModelDtoSchema
>;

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
    models: publicDirectoryModelsSchema,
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
