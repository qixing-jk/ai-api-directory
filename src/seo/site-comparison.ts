import type { Metadata } from "next";
import type { LocaleCode } from "~/i18n/locales";
import { buildPageMetadata } from "./metadata";
import { localizedPath } from "./url";

export function comparePath() {
  return "/compare";
}

/**
 * Comparison pages depend on a query string and are therefore never indexed.
 * The canonical URL stays on the bare locale path so combinations do not
 * multiply the crawl surface.
 */
export function buildComparisonMetadata({
  localeCode,
  title,
  description,
}: {
  localeCode: LocaleCode;
  title: string;
  description: string;
}): Metadata {
  return buildPageMetadata({
    localeCode,
    canonicalPath: localizedPath(localeCode, comparePath()),
    title,
    description,
    robots: { index: false, follow: true },
    localePaths: [],
  });
}
