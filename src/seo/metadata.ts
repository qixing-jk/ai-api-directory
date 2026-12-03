import type { Metadata } from "next";
import {
  getLocaleByCode,
  getPublicDiscoveryLocales,
  type LocaleCode,
} from "~/i18n/locales";
import { buildAbsoluteUrl, buildCanonicalPath, getSiteUrl, localizedPath } from "./url";

export type PublishedLocalePath = {
  localeCode: LocaleCode;
  path: string;
  published: boolean;
};

export type RobotsPolicy = {
  index: boolean;
  follow: boolean;
};

export type PageMetadataInput = {
  localeCode: LocaleCode;
  canonicalPath: string;
  title: string;
  description: string;
  robots: RobotsPolicy;
  localePaths: PublishedLocalePath[];
  openGraphImage?: string;
  includeXDefault?: boolean;
};

export function buildPublishedLanguageAlternates({
  canonicalPath,
  localePaths,
  includeXDefault = false,
}: {
  canonicalPath: string;
  localePaths: PublishedLocalePath[];
  includeXDefault?: boolean;
}): NonNullable<Metadata["alternates"]> {
  const languages = localePaths.reduce<Record<string, string>>(
    (acc, localePath) => {
      if (!localePath.published) return acc;

      const locale = getLocaleByCode(localePath.localeCode);
      if (!locale) return acc;

      acc[locale.hreflang] = buildCanonicalPath(localePath.path);
      return acc;
    },
    {},
  );

  if (includeXDefault) {
    languages["x-default"] = "/";
  }

  return {
    canonical: buildCanonicalPath(canonicalPath),
    languages,
  };
}

export function getPublicDiscoveryLocalePaths(path = "/"): PublishedLocalePath[] {
  return getPublicDiscoveryLocales().map((locale) => ({
    localeCode: locale.urlCode,
    path: localizedPath(locale.urlCode, path),
    published: true,
  }));
}

export function buildPublicPageMetadata({
  localeCode,
  path,
  title,
  description,
}: Pick<PageMetadataInput, "localeCode" | "title" | "description"> & { path: string }): Metadata {
  const index = getLocaleByCode(localeCode)?.publicDiscovery ?? false;
  return buildPageMetadata({
    localeCode,
    canonicalPath: localizedPath(localeCode, path),
    title,
    description,
    robots: { index, follow: true },
    localePaths: index ? getPublicDiscoveryLocalePaths(path) : [],
  });
}

export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const locale = getLocaleByCode(input.localeCode);
  if (!locale) {
    throw new Error(`Unsupported metadata locale: ${input.localeCode}`);
  }

  const canonicalPath = buildCanonicalPath(input.canonicalPath);
  const images = input.openGraphImage ? [input.openGraphImage] : undefined;

  return {
    metadataBase: new URL(getSiteUrl()),
    title: input.title,
    description: input.description,
    alternates: buildPublishedLanguageAlternates({
      canonicalPath,
      localePaths: input.localePaths,
      includeXDefault: input.includeXDefault,
    }),
    openGraph: {
      type: "website",
      title: input.title,
      description: input.description,
      url: buildAbsoluteUrl(canonicalPath),
      locale: locale.ogLocale,
      images,
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title: input.title,
      description: input.description,
      images,
    },
    robots: input.robots,
  };
}
