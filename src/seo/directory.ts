import { getPublicDiscoveryLocales, type LocaleCode } from "~/i18n/locales";
import { buildPublicPageMetadata } from "./metadata";
import { isCanonicalPublicPath, type SitemapSourceRecord } from "./sitemap";

export function directorySitePath(slug: string) {
  return `/sites/${encodeURIComponent(slug)}`;
}

export function getDirectorySitemapRecords(
  sites: { slug: string; updatedAt: string }[],
): SitemapSourceRecord[] {
  return sites.flatMap((site) =>
    getPublicDiscoveryLocales().map((locale) => ({
      path: `/${locale.urlCode}${directorySitePath(site.slug)}`,
      published: true,
      indexable: true,
      lastModified: new Date(site.updatedAt),
    })).filter((record) => isCanonicalPublicPath(record.path)),
  );
}

export function buildDirectorySiteMetadata(
  locale: LocaleCode,
  site: { slug: string; name: string; summary: string },
) {
  return buildPublicPageMetadata({
    localeCode: locale,
    path: directorySitePath(site.slug),
    title: `${site.name} | AI API Directory`,
    description: site.summary,
  });
}
