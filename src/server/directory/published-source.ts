import "server-only";
import { readPublishedObservationDirectory } from "~/server/observations/runtime-store";
import {
  curatedDirectoryRecords,
  type CuratedDirectoryRecord,
} from "./curated";
import { readPublicDirectory } from "./read";

export async function readPublishedDirectorySource() {
  const projected = await readPublishedObservationDirectory();
  const records = new Map(
    curatedDirectoryRecords.map((record) => [record.site.slug, record]),
  );
  for (const record of projected) {
    const source: CuratedDirectoryRecord = {
      ...record,
      publicationStatus: "published",
    };
    records.set(record.site.slug, source);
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
