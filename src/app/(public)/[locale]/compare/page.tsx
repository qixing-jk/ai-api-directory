import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SiteComparison } from "~/components/compare/site-comparison";
import { SiteComparisonPicker } from "~/components/compare/compare-picker";
import { compareTestIds } from "~/components/compare/test-ids";
import { DirectoryImportDialog } from "~/features/directory/import-dialog";
import { getLocaleByCode, type LocaleCode } from "~/i18n/locales";
import { buildComparisonMetadata } from "~/seo/site-comparison";
import { readSiteComparisonContextCached } from "~/server/directory/site-comparison";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function toSearch(params: SearchParams) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      for (const entry of value) search.append(key, entry);
    } else if (value !== undefined) {
      search.append(key, value);
    }
  }
  return search.toString();
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: LocaleCode }>;
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const [{ locale }, search] = await Promise.all([params, searchParams]);
  const context = await readSiteComparisonContextCached(locale, toSearch(search));
  const t = await getTranslations({ locale, namespace: "SiteCompare" });
  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  const names =
    context.view?.sites
      .map((site) => site.name)
      .join(formattingLocale === "zh-CN" ? "、" : ", ") ?? "";
  return buildComparisonMetadata({
    localeCode: locale,
    title: names
      ? t("meta.title", { names })
      : t("meta.titleFallback"),
    description: t("meta.description", {
      count: context.view?.sites.length ?? 0,
    }),
  });
}

export default async function ComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: LocaleCode }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ locale }, search] = await Promise.all([params, searchParams]);
  const context = await readSiteComparisonContextCached(locale, toSearch(search));
  if (!context.view) {
    return <SiteComparisonPicker context={context} locale={locale} />;
  }
  const t = await getTranslations({ locale, namespace: "SiteCompare" });
  const importActions = Object.fromEntries(
    context.view.sites.map((site) => [
      site.slug,
      <DirectoryImportDialog
        key={site.slug}
        site={site.importSite}
        json={site.importJson}
        label={t("import.button")}
        testId={compareTestIds.importSite(site.slug)}
      />,
    ]),
  );
  return (
    <SiteComparison
      view={context.view}
      choices={context.choices}
      locale={locale}
      importActions={importActions}
    />
  );
}
