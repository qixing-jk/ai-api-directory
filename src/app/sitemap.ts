import type { MetadataRoute } from "next";
import {
  buildSitemapEntries,
  getPublicDiscoverySitemapRecords,
} from "~/seo/sitemap";
import { getDirectorySitemapRecords } from "~/seo/directory";
import { loadPublicDirectory } from "~/server/directory/published-source";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { directory } = await loadPublicDirectory();
  return buildSitemapEntries([
    ...getPublicDiscoverySitemapRecords(),
    ...getDirectorySitemapRecords(directory.sites),
  ]);
}
