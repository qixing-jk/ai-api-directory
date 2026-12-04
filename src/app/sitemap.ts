import type { MetadataRoute } from "next";
import {
  buildSitemapEntries,
  getPublicDiscoverySitemapRecords,
} from "~/seo/sitemap";
import { getDirectorySitemapRecords } from "~/seo/directory";
import { loadPublicDirectory } from "~/server/directory/published-source";
import { getModelSitemapRecords } from "~/seo/models";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { directory } = await loadPublicDirectory();
  return buildSitemapEntries([
    ...getPublicDiscoverySitemapRecords(),
    ...getDirectorySitemapRecords(directory.sites),
    ...getModelSitemapRecords([...new Set(directory.sites.flatMap((site) => (site.models ?? []).map((model) => model.modelKey)))], directory.generatedAt),
  ]);
}
