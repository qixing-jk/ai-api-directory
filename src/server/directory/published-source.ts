import "server-only";
import { readPublishedObservationDirectory } from "~/server/observations/runtime-store";
import { curatedDirectoryRecords } from "./curated";
import { readPublicDirectory } from "./read";

export async function readPublishedDirectorySource() {
  const projected = await readPublishedObservationDirectory();
  const records = new Map(
    curatedDirectoryRecords.map((record) => [record.site.slug, record]),
  );
  for (const record of projected) {
    const reviewed = records.get(record.site.slug);
    if (!reviewed) {
      records.set(record.site.slug, {
        ...record,
        publicationStatus: "published",
      });
      continue;
    }
    records.set(record.site.slug, {
      ...reviewed,
      sources: [...new Set([...reviewed.sources, ...record.sources])],
      site: {
        ...record.site,
        ...reviewed.site,
        ...(record.site.models && { models: record.site.models }),
      },
    });
  }
  return [...records.values()];
}

export async function loadPublicDirectory() {
  const source = await readPublishedDirectorySource();
  return {
    directory: readPublicDirectory({}, source),
    sources: new Map(
      source
        .filter((record) => record.publicationStatus === "published")
        .map(({ site, sources }) => [site.slug, [...sources]]),
    ),
  };
}
