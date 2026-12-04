import { getPublicDiscoveryLocales } from "~/i18n/locales";
import { slugSchema } from "~/contracts/shared/ids";
import { isCanonicalPublicPath, type SitemapSourceRecord } from "./sitemap";

export function modelPath(modelKey?: string) {
  return modelKey ? `/models/${encodeURIComponent(modelKey)}` : "/models";
}

export function getModelSitemapRecords(
  modelKeys: string[],
  updatedAt = new Date().toISOString(),
): SitemapSourceRecord[] {
  const validModelKeys = [...new Set(modelKeys)].filter((key) => slugSchema.safeParse(key).success);
  return [undefined, ...validModelKeys].flatMap((key) =>
    getPublicDiscoveryLocales()
      .map((locale) => ({
        path: `/${locale.urlCode}${modelPath(key)}`,
        published: true,
        indexable: true,
        lastModified: key ? new Date(updatedAt) : undefined,
      }))
      .filter((record) => isCanonicalPublicPath(record.path)),
  );
}
