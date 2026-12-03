import { z } from "zod";
import {
  directorySiteCategorySchema,
  publicDirectoryExportDtoSchema,
  publicDirectorySchemaVersion,
  type PublicDirectoryExportDto,
} from "~/contracts/public/directory";
import { slugSchema } from "~/contracts/shared/ids";
import { publicDirectoryUrlSchema } from "~/contracts/shared/public-url";
import { curatedDirectoryRecords } from "./curated";

export const directoryQuerySchema = z
  .object({
    slug: slugSchema.optional(),
    category: directorySiteCategorySchema.optional(),
  })
  .strict();

export type DirectoryQuery = z.infer<typeof directoryQuerySchema>;

const sourceRecordSchema = z
  .object({
    publicationStatus: z.enum(["published", "draft", "withdrawn"]),
    sources: z.array(publicDirectoryUrlSchema),
    site: z.unknown(),
  })
  .strict()
  .refine(
    (record) =>
      record.publicationStatus !== "published" || record.sources.length > 0,
    {
      path: ["sources"],
      message: "Published directory sites require public evidence",
    },
  );

export function readPublicDirectory(
  query: DirectoryQuery = {},
  source: unknown = curatedDirectoryRecords,
): PublicDirectoryExportDto {
  const filters = directoryQuerySchema.parse(query);
  const records = z.array(sourceRecordSchema).parse(source);
  // Validate the entire published snapshot before filtering; never hide corruption.
  const directory = publicDirectoryExportDtoSchema.parse({
    schemaVersion: publicDirectorySchemaVersion,
    generatedAt: new Date().toISOString(),
    sites: records
      .filter((record) => record.publicationStatus === "published")
      .map((record) => record.site),
  });
  return {
    ...directory,
    sites: directory.sites.filter(
      (site) =>
        (!filters.slug || site.slug === filters.slug) &&
        (!filters.category || site.siteCategory === filters.category),
    ),
  };
}

export function readPublicDirectorySources(slug: string): string[] {
  // The reader validates the published snapshot before exposing selected public evidence.
  if (!readPublicDirectory().sites.some((site) => site.slug === slug))
    return [];
  return z
    .array(sourceRecordSchema)
    .parse(curatedDirectoryRecords)
    .filter(
      (record) =>
        record.publicationStatus === "published" &&
        (record.site as { slug: string }).slug === slug,
    )
    .flatMap((record) => record.sources);
}
