import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DirectoryBrowser } from "~/components/directory/directory-browser";
import {
  readLegacySelectionLink,
  writeSiteComparisonQuery,
} from "~/contracts/public/site-comparison";
import { readDirectoryViewModel } from "~/server/directory/presentation";
import { DirectoryImportDialog } from "~/features/directory/import-dialog";
import { buildPublicPageMetadata } from "~/seo/metadata";
import { buildAbsoluteUrl, localizedPath } from "~/seo/url";
import { buildItemList, PublicPage } from "~/seo/json-ld";
import { directorySitePath } from "~/seo/directory";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function toSearchParams(search: SearchParams) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (Array.isArray(value)) {
      for (const entry of value) params.append(key, entry);
    } else if (value !== undefined) {
      params.append(key, value);
    }
  }
  return params;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: "zh-cn" | "en" }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return buildPublicPageMetadata({
    localeCode: locale,
    path: "/",
    title: t("siteName"),
    description: t("publicDescription"),
  });
}

export default async function PublicLocaleHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: "zh-cn" | "en" }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ locale }, search] = await Promise.all([params, searchParams]);
  const model = await readDirectoryViewModel(locale);
  const legacy = readLegacySelectionLink(toSearchParams(search), (slug) =>
    model.sites.some((site) => site.slug === slug),
  );
  if (legacy) {
    const query = writeSiteComparisonQuery(new URLSearchParams(), legacy).toString();
    const target = `${localizedPath(locale, "/compare")}${query ? `?${query.replace(/%2C/g, ",")}` : ""}`;
    // Typed routes cannot describe a localized path with a dynamic query.
    redirect(target as Parameters<typeof redirect>[0]);
  }
  const publicUrl = buildAbsoluteUrl(localizedPath(locale, "/"));

  return (
    <PublicPage data={buildItemList(model.sites.map((site) => ({
      "@type": "Service",
      name: site.name,
      description: site.summary,
      url: buildAbsoluteUrl(localizedPath(locale, directorySitePath(site.slug))),
    })), publicUrl)}>
      <main>
        <DirectoryBrowser
          model={model}
          locale={locale}
          importActions={Object.fromEntries(
            model.imports.map(({ site, json }) => [
              site.slug,
              <DirectoryImportDialog key={site.slug} site={site} json={json} />,
            ]),
          )}
        />
      </main>
    </PublicPage>
  );
}
