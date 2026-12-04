import type { MetadataRoute } from "next";
import { getPublicDiscoveryLocales } from "~/i18n/locales";
import { buildAbsoluteUrl } from "./url";
import { slugSchema } from "~/contracts/shared/ids";

export type SitemapSourceRecord = {
  path: string;
  published: boolean;
  indexable: boolean;
  lastModified?: Date;
};

export function buildSitemapEntries(
  records: SitemapSourceRecord[],
): MetadataRoute.Sitemap {
  return records
    .filter((record) => record.published && record.indexable)
    .map((record) => {
      const entry: MetadataRoute.Sitemap[number] = {
        url: buildAbsoluteUrl(record.path),
      };

      if (record.lastModified) {
        entry.lastModified = record.lastModified;
      }

      return entry;
    });
}

export function isCanonicalPublicPath(path: string): boolean {
  const segments = path.split("/").filter(Boolean);
  if (segments.length === 0) return path === "/";
  if (!getPublicDiscoveryLocales().some(({ urlCode }) => urlCode === segments[0])) return false;
  if (segments.length === 1) return true;
  if (segments[1] === "sites" && segments.length === 3) {
    return slugSchema.safeParse(segments[2]).success;
  }
  if (segments[1] === "models") {
    return segments.length === 2 || (segments.length === 3 && slugSchema.safeParse(segments[2]).success);
  }
  return false;
}

export function getPublicDiscoverySitemapRecords(): SitemapSourceRecord[] {
  return [
    { path: "/", published: true, indexable: true },
    ...getPublicDiscoveryLocales().map((locale) => ({
      path: `/${locale.urlCode}`,
      published: true,
      indexable: true,
    })),
  ];
}

export function getRobotsAllowedPaths(): string[] {
  return getPublicDiscoverySitemapRecords().map((record) => record.path);
}
