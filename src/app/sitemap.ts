import type { MetadataRoute } from "next";
import {
  buildSitemapEntries,
  getPublicDiscoverySitemapRecords,
} from "~/seo/sitemap";
import { getDirectorySitemapRecords } from "~/seo/directory";
import { readPublicDirectory } from "~/server/directory/read";

export default function sitemap(): MetadataRoute.Sitemap {
  return buildSitemapEntries([
    ...getPublicDiscoverySitemapRecords(),
    ...getDirectorySitemapRecords(readPublicDirectory().sites),
  ]);
}
