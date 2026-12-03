import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppLink } from "~/components/navigation/app-link";
import { DirectoryImportDialog } from "~/features/directory/import-dialog";
import { readModelComparison } from "~/server/directory/model-presentation";
import { buildPublicPageMetadata } from "~/seo/metadata";
import { modelPath } from "~/seo/models";
import { getLocaleByCode } from "~/i18n/locales";
import { modelTestIds } from "~/components/models/test-ids";
import { ModelComparisonPanel } from "~/components/models/model-comparison-panel";
import { isValidObservationDate } from "~/domain/directory/model-pricing";
import { buildAbsoluteUrl, localizedPath } from "~/seo/url";
import { buildModelPriceList, buildWebPage, PublicPage } from "~/seo/json-ld";
import { MAX_COMPARISON_SITES } from "~/contracts/public/site-comparison";
import { normalizeCapabilities } from "~/contracts/public/directory-filters";

export const dynamic = "force-dynamic";
export const dynamicParams = true;

export async function generateStaticParams() {
  const { items } = await import("~/server/directory/model-presentation").then(({ readModelCatalog }) => readModelCatalog());
  return items.map(({ modelKey }) => ({ modelKey }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: "zh-cn" | "en"; modelKey: string }> }): Promise<Metadata> {
  const { locale, modelKey } = await params;
  const comparison = await readModelComparison(modelKey);
  if (!comparison) return {};
  const model = comparison.offers.find(({ site }) => site.siteCategory === "model_provider")?.model ?? comparison.offers[0]!.model;
  const t = await getTranslations({ locale, namespace: "Models" });
  return buildPublicPageMetadata({
    localeCode: locale,
    path: modelPath(modelKey),
    title: t("metadata.comparisonTitle", { model: model.displayName }),
    description: t("metadata.comparisonDescription", { model: model.displayName }),
  });
}

export default async function ModelComparisonPage({ params, searchParams }: { params: Promise<{ locale: "zh-cn" | "en"; modelKey: string }>; searchParams: Promise<{ currency?: string; sort?: string; range?: string }> }) {
  const [{ locale, modelKey }, query] = await Promise.all([params, searchParams]);
  const sortMode = query.sort === "output_asc" || query.sort === "blended_asc" || query.sort === "observed_desc" ? query.sort : "input_asc";
  const range = query.range === "30d" || query.range === "all" ? query.range : "90d";
  const [comparison, t, directoryT, navigationT] = await Promise.all([readModelComparison(modelKey, sortMode, range), getTranslations({ locale, namespace: "Models" }), getTranslations({ locale, namespace: "Directory" }), getTranslations({ locale, namespace: "PublicNav" })]);
  if (!comparison) notFound();
  const sample = comparison.offers.find(({ site }) => site.siteCategory === "model_provider")?.model ?? comparison.offers[0]!.model;
  const allComparable = comparison.comparableOffers;
  const primaryCurrency = comparison.primaryCurrency;
  const currencies = comparison.currencies.map(({ currency }) => currency);
  const selectedCurrency = query.currency === "all"
    ? undefined
    : currencies.includes(query.currency ?? "")
      ? query.currency
      : primaryCurrency;
  const comparable = allComparable.filter((offer) => !selectedCurrency || offer.model.price?.currency === selectedCurrency);
  const reference = comparison.referenceOffers;
  const siteCount = comparison.siteCount;
  const pageUrl = buildAbsoluteUrl(localizedPath(locale, modelPath(modelKey)));
  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  const contextSummary = comparison.contextWindowMin === comparison.contextWindowMax && comparison.contextWindowMax
    ? directoryT("modelContextWindow", { count: comparison.contextWindowMax.toLocaleString(formattingLocale) })
    : comparison.contextWindowMin && comparison.contextWindowMax
      ? `${comparison.contextWindowMin.toLocaleString(formattingLocale)}–${comparison.contextWindowMax.toLocaleString(formattingLocale)}`
      : "";
  const capabilitiesSummary = normalizeCapabilities(comparison.capabilities).map((value) => directoryT.has(`modelCapabilities.${value}`) ? directoryT(`modelCapabilities.${value}`) : value).join(locale === "zh-cn" ? "、" : ", ");
  const modelSummary = [sample.family, t("sitesCount", { count: siteCount }), contextSummary, capabilitiesSummary].filter(Boolean).join(" · ");
  const comparisonDescription = t("metadata.comparisonDescription", { model: sample.displayName });
  const priceList = buildModelPriceList({
    url: pageUrl,
    formatOfferName: ({ direction, model, site }) => t(`metadata.offer.${direction}.name`, { model, site }),
    formatOfferUnit: (direction) => t(`metadata.offer.${direction}.unit`),
    offers: [...comparable, ...reference].map(({ site, model }) => ({
      site: site.name,
      model: model.displayName,
      siteUrl: buildAbsoluteUrl(localizedPath(locale, `/sites/${site.slug}`)),
      currency: model.price?.currency,
      inputPer1M: model.price?.inputPer1M,
      outputPer1M: model.price?.outputPer1M,
    })),
  });
  const structuredData = buildWebPage({
    name: t("metadata.comparisonTitle", { model: sample.displayName }),
    description: comparisonDescription,
    url: pageUrl,
    breadcrumbs: [
      { name: navigationT("directory"), url: buildAbsoluteUrl(localizedPath(locale, "/")) },
      { name: t("title"), url: buildAbsoluteUrl(localizedPath(locale, "/models")) },
      { name: sample.displayName, url: pageUrl },
    ],
    mainEntity: priceList,
  });
  const compareSlugs = [...new Set(comparison.offers.map(({ site }) => site.slug))].slice(0, MAX_COMPARISON_SITES);
  const importActions = Object.fromEntries(comparison.offers.map(({ site, model }) => [
    `${site.slug}:${model.routeModelId}`,
    <DirectoryImportDialog
      testId={modelTestIds.import(site.slug, model.routeModelId)}
      key={`${site.slug}:${model.routeModelId}`}
      site={site}
      json={JSON.stringify({ schemaVersion: "1", generatedAt: comparison.generatedAt, sites: [site] }, null, 2)}
    />,
  ]));
  const initialCurrency = query.currency === "all"
    ? "all" as const
    : selectedCurrency ?? "all";
  const latestObserved = allComparable
    .map(({ model }) => model.price?.observedAt)
    .filter((value): value is string => Boolean(value) && isValidObservationDate(value!))
    .sort()
    .at(-1);
  return <PublicPage data={structuredData}><main className="mx-auto w-full max-w-[76rem] px-4 py-6 sm:px-6">
    <nav className="mb-5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <AppLink href="/" locale={locale} className="hover:text-foreground">{t("directory")}</AppLink>
      <span aria-hidden="true">/</span>
      <AppLink href="/models" locale={locale} className="hover:text-foreground">{t("title")}</AppLink>
      <span aria-hidden="true">/</span>
      <span className="text-foreground">{sample.displayName}</span>
    </nav>
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        <p className="font-mono text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{t("compare.eyebrow")}</p>
        <h1 className="mt-1.5 text-3xl leading-none font-semibold tracking-[-0.04em] sm:text-4xl">{sample.displayName}</h1>
        <p className="mt-2 text-sm leading-5 text-muted-foreground">
          <code className="font-mono text-[11px]">{sample.modelKey}</code>
          <span className="mx-1.5" aria-hidden="true">·</span>
          {modelSummary}
        </p>
        {latestObserved && <p className="mt-1 text-[11px] text-muted-foreground">{t("compare.latestObservation")}: <span className="font-mono tabular-nums">{new Intl.DateTimeFormat(formattingLocale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(latestObserved))}</span></p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AppLink href="/models" locale={locale} className="inline-flex h-8 items-center rounded-md border bg-surface px-2.5 text-xs font-medium hover:bg-surface-muted">{t("compare.catalogLink")}</AppLink>
        {siteCount > 1 && <AppLink href={{ pathname: "/compare", query: { sites: compareSlugs.join(",") } }} locale={locale} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:opacity-90">{directoryT("compareSites", { count: siteCount })}</AppLink>}
      </div>
    </header>
    <ModelComparisonPanel
      locale={locale}
      siteCount={siteCount}
      comparableOffers={allComparable}
      referenceOffers={reference}
      currencies={comparison.currencies}
      primaryCurrency={primaryCurrency}
      compareSlugs={compareSlugs}
      initialSort={sortMode}
      initialCurrency={initialCurrency}
      initialRange={range}
      importActions={importActions}
    />
  </main></PublicPage>;
}
