import { getPublicDiscoveryLocales, type LocaleCode } from "~/i18n/locales";
import { buildPageMetadata } from "./metadata";
import type { SitemapSourceRecord } from "./sitemap";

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
    })),
  );
}

export function buildDirectorySiteMetadata(
  locale: LocaleCode,
  site: { slug: string; name: string; summary: string },
) {
  const path = directorySitePath(site.slug);
  return buildPageMetadata({
    localeCode: locale,
    canonicalPath: `/${locale}${path}`,
    title: `${site.name} | AI API Directory`,
    description: site.summary,
    robots: {
      index: getPublicDiscoveryLocales().some(
        (item) => item.urlCode === locale,
      ),
      follow: true,
    },
    localePaths: getPublicDiscoveryLocales().map((item) => ({
      localeCode: item.urlCode,
      path: `/${item.urlCode}${path}`,
      published: true,
    })),
  });
}
