import { z } from "zod";
import {
  publicDirectorySiteDtoSchema,
  publicProjectionDtoSchema,
  type PublicProjectionDto,
} from "~/contracts/public/directory";
import { publicDirectoryUrlSchema } from "~/contracts/shared/public-url";

export type ProjectionRecordRow = {
  readonly projectionKey: string;
  readonly locale: string;
  readonly payload: unknown;
};

export function mapProjectionRecordToPublicDto(
  row: ProjectionRecordRow,
): PublicProjectionDto {
  return publicProjectionDtoSchema.parse(row.payload);
}

export const directoryProjectionRecordSchema = z.strictObject({
  site: publicDirectorySiteDtoSchema,
  sources: z.array(publicDirectoryUrlSchema).min(1),
});

export type DirectoryProjectionRecord = z.infer<
  typeof directoryProjectionRecordSchema
>;

const directoryProjectionPayloadSchema = z
  .strictObject({
    records: z.array(directoryProjectionRecordSchema),
  })
  .refine(
    ({ records }) =>
      new Set(records.map(({ site }) => site.slug)).size === records.length,
    { message: "Directory projection slugs must be unique" },
  );

export function mapDirectoryProjectionPayload(payload: unknown) {
  return directoryProjectionPayloadSchema.parse(payload);
}
