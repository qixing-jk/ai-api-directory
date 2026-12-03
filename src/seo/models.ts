import { getPublicDiscoveryLocales, type LocaleCode } from "~/i18n/locales";
import type { SitemapSourceRecord } from "./sitemap";
import { buildPageMetadata } from "./metadata";

export function modelPath(modelKey?: string) {
  return modelKey ? `/models/${encodeURIComponent(modelKey)}` : "/models";
}

export function getModelSitemapRecords(modelKeys: string[], updatedAt = new Date().toISOString()): SitemapSourceRecord[] {
  return [undefined, ...modelKeys].flatMap((key) => getPublicDiscoveryLocales().map((locale) => ({
    path: `/${locale.urlCode}${modelPath(key)}`, published: true, indexable: true, lastModified: key ? new Date(updatedAt) : undefined,
  })));
}

export function buildModelMetadata(locale: LocaleCode, path: string, title: string, description: string) {
  return buildPageMetadata({ localeCode: locale, canonicalPath: `/${locale}${path}`, title, description,
    robots: { index: getPublicDiscoveryLocales().some((item) => item.urlCode === locale), follow: true },
    localePaths: getPublicDiscoveryLocales().map((item) => ({ localeCode: item.urlCode, path: `/${item.urlCode}${path}`, published: true })),
  });
}
