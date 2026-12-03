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
import { CopyControl } from "~/components/directory/copy-control";
import { BrandMark } from "~/components/directory/brand-mark";
import { HubBadge } from "~/components/directory/site-badges";
import { isValidObservationDate } from "~/domain/directory/model-pricing";
import { buildAbsoluteUrl, localizedPath } from "~/seo/url";
import { buildModelPriceList, buildWebPage, PublicPage } from "~/seo/json-ld";
import { PriceHistorySummary } from "~/components/pricing/price-history-summary";
import { priceHistoryTestIds } from "~/components/pricing/test-ids";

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
  const [comparison, t, directoryT, navigationT, historyT] = await Promise.all([readModelComparison(modelKey, sortMode, range), getTranslations({ locale, namespace: "Models" }), getTranslations({ locale, namespace: "Directory" }), getTranslations({ locale, namespace: "PublicNav" }), getTranslations({ locale, namespace: "PriceHistory" })]);
  if (!comparison) notFound();
  const sample = comparison.offers.find(({ site }) => site.siteCategory === "model_provider")?.model ?? comparison.offers[0]!.model;
  const allComparable = comparison.comparableOffers;
  const primaryCurrency = comparison.primaryCurrency;
  const currencies = comparison.currencies.map(({ currency }) => currency);
  const allCurrencies = query.currency === "all";
  const selectedCurrency = allCurrencies ? undefined : currencies.includes(query.currency ?? "") ? query.currency : primaryCurrency;
  const comparable = allComparable.filter((offer) => !selectedCurrency || offer.model.price?.currency === selectedCurrency);
  const lowestForCurrency = (currency: string) => {
    const offers = allComparable.filter((offer) => offer.model.price?.currency === currency && offer.model.price.inputPer1M !== undefined);
    if (offers.length < 2) return new Map<string, { label: string; tone: "text-success" | "text-warning" }>();
    const minimum = Math.min(...offers.map(({ model }) => model.price!.inputPer1M!));
    const minima = offers.filter(({ model }) => model.price!.inputPer1M === minimum);
    const fresh = offers.filter(({ age }) => age === "fresh");
    const hasNewerOffer = offers.some(({ age }) => age === "fresh");
    const labels = new Map<string, { label: string; tone: "text-success" | "text-warning" }>();
    for (const offer of minima) {
      labels.set(`${offer.site.slug}:${offer.model.routeModelId}`, {
        label: offer.age === "fresh" ? t("compare.lowest") : t("compare.lowestStale"),
        tone: offer.age === "fresh" ? "text-success" : "text-warning",
      });
    }
    if (fresh.length > 0 && minima.every(({ age }) => age !== "fresh") && hasNewerOffer) {
      const freshMinimum = Math.min(...fresh.map(({ model }) => model.price!.inputPer1M!));
      for (const offer of fresh.filter(({ model }) => model.price!.inputPer1M === freshMinimum)) {
        labels.set(`${offer.site.slug}:${offer.model.routeModelId}`, { label: t("compare.lowestRecent"), tone: "text-success" });
      }
    }
    return labels;
  };
  const reference = comparison.referenceOffers;
  const siteCount = comparison.siteCount;
  const summaryCurrency = allCurrencies ? primaryCurrency : selectedCurrency;
  const summary = comparison.currencies.find(({ currency }) => currency === summaryCurrency);
  const currencyPrices = summaryCurrency ? allComparable.filter(({ model }) => model.price?.currency === summaryCurrency) : comparable;
  const pageUrl = buildAbsoluteUrl(localizedPath(locale, modelPath(modelKey)));
  const allOutdated = allComparable.length > 0 && allComparable.every((offer) => offer.age === "outdated");
  const formatPrice = (currency: string, value: number) => new Intl.NumberFormat(getLocaleByCode(locale)?.formattingLocale ?? locale, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);
  const billingLabel = (unit?: string) => {
    const labels: Record<string, string> = {
      per_1m_tokens: t("compare.unitLabel"),
      per_request: directoryT("modelBilling.perRequest"),
      minimum_recharge: directoryT("modelBilling.minimumRecharge"),
      ratio_multiplier: directoryT("modelBilling.ratioMultiplier"),
      unknown: directoryT("modelBilling.unknown"),
    };
    return unit ? labels[unit] ?? directoryT("modelBilling.unknown") : directoryT("modelBilling.unknown");
  };
  const evidenceLabel = (level?: string) => {
    if (level === "manually_confirmed") return directoryT("modelEvidence.manuallyConfirmed");
    const key = `modelEvidence.${level}`;
    return directoryT.has(key) ? directoryT(key) : directoryT("modelEvidence.unknown");
  };
  const contextSummary = comparison.contextWindowMin === comparison.contextWindowMax && comparison.contextWindowMax
    ? directoryT("modelContextWindow", { count: comparison.contextWindowMax.toLocaleString(getLocaleByCode(locale)?.formattingLocale ?? locale) })
    : comparison.contextWindowMin && comparison.contextWindowMax
      ? `${comparison.contextWindowMin.toLocaleString(getLocaleByCode(locale)?.formattingLocale ?? locale)}–${comparison.contextWindowMax.toLocaleString(getLocaleByCode(locale)?.formattingLocale ?? locale)}`
      : "";
  const capabilitiesSummary = comparison.capabilities.map((value) => directoryT.has(`modelCapabilities.${value}`) ? directoryT(`modelCapabilities.${value}`) : value).join(locale === "zh-cn" ? "、" : ", ");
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
  return <PublicPage data={structuredData}><main className="mx-auto w-full max-w-[76rem] px-4 py-6 sm:px-6">
    <nav className="mb-6 text-xs text-muted-foreground"><AppLink href="/" locale={locale}>{t("directory")}</AppLink> / <AppLink href="/models" locale={locale}>{t("title")}</AppLink> / {sample.displayName}</nav>
    <header className="mb-5 border-b pb-5"><h1 className="text-3xl font-semibold tracking-tight">{sample.displayName}</h1><code className="mt-1 inline-block font-mono text-sm text-muted-foreground">{sample.modelKey}</code><p className="mt-2 text-sm text-muted-foreground">{modelSummary}</p></header>
    {siteCount > 1 && <AppLink href={{ pathname: "/", query: { select: "1", sites: [...new Set(comparison.offers.map(({ site }) => site.slug))].join(",") } }} locale={locale} className="mb-5 inline-flex min-h-9 items-center rounded-md border px-3 text-sm text-focus hover:bg-surface-muted">{directoryT("compareSites", { count: siteCount })}</AppLink>}
    {comparable.length > 0 && <dl className="mb-5 grid grid-cols-2 divide-x divide-y border-y sm:grid-cols-4 sm:divide-y-0">{[
      [t("compare.lowestInput"), summary?.lowestInput !== undefined && summaryCurrency ? `${formatPrice(summaryCurrency, summary.lowestInput)} / 1M` : "—"],
      [t("compare.lowestOutput"), summary?.lowestOutput !== undefined && summaryCurrency ? `${formatPrice(summaryCurrency, summary.lowestOutput)} / 1M` : "—"],
      [t("compare.comparableSites"), `${new Set(currencyPrices.map(({ site }) => site.slug)).size} / ${siteCount}`],
      [t("compare.latestObservation"), summary?.latestObservedAt && isValidObservationDate(summary.latestObservedAt) ? new Intl.DateTimeFormat(getLocaleByCode(locale)?.formattingLocale ?? locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(summary.latestObservedAt)) : "—"],
    ].map(([label, value]) => <div key={label} className="px-3 py-3"><dt className="text-[10px] font-medium tracking-wide text-muted-foreground">{label}</dt><dd className="mt-1 font-mono text-sm tabular-nums">{value}</dd></div>)}{allCurrencies && currencies.length > 1 && <div className="col-span-2 px-3 py-2 text-xs text-muted-foreground sm:col-span-4">{t("compare.additionalCurrencies", { currencies: comparison.currencies.filter(({ currency }) => currency !== primaryCurrency).map(({ currency, offerCount }) => locale === "en" ? `+${offerCount} in ${currency}` : `另有 ${offerCount} 条 ${currency} 报价`).join(", ") })}</div>}</dl>}
    {siteCount === 1 && <p className="mb-4 rounded-md border bg-surface-muted px-3 py-2 text-sm text-muted-foreground">{t("compare.singleSiteNotice")}</p>}
    {comparable.length === 0 && <p className="mb-4 rounded-md border bg-surface-muted px-3 py-2 text-sm text-muted-foreground">{t("compare.allNonComparableNotice")}</p>}
    {allOutdated && <p className="mb-4 rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-warning">{t("compare.allOutdatedNotice")}</p>}
    {comparable.length > 0 && <form method="get" className="mb-3 flex items-center gap-2 text-sm"><label htmlFor="model-sort" className="text-muted-foreground">{t("compare.sort.label")}</label><select id="model-sort" name="sort" defaultValue={sortMode} className="h-8 rounded-md border bg-background px-2" data-testid={modelTestIds.comparisonSort}><option value="input_asc">{t("compare.sort.input")}</option><option value="output_asc">{t("compare.sort.output")}</option><option value="blended_asc">{t("compare.sort.blended")}</option><option value="observed_desc">{t("compare.sort.observed")}</option></select><input type="hidden" name="range" value={range} />{query.currency && <input type="hidden" name="currency" value={query.currency} />}<button className="h-8 rounded-md border px-3">{t("apply")}</button></form>}
    {comparable.some(({ priceHistory }) => priceHistory?.hasTrend) && <div className="mb-4 flex flex-wrap items-center gap-3 text-xs"><form method="get" data-testid={priceHistoryTestIds.rangeForm} className="flex flex-wrap items-center gap-1"><span className="mr-1 text-muted-foreground">{historyT("range")}</span>{(["30d", "90d", "all"] as const).map((value) => <button key={value} type="submit" name="range" value={value} aria-pressed={range === value} className={`rounded px-2 py-1 ${range === value ? "bg-surface-muted font-medium" : "text-muted-foreground hover:text-foreground"}`}>{historyT(value)}</button>)}<input type="hidden" name="sort" value={sortMode} />{query.currency && <input type="hidden" name="currency" value={query.currency} />}</form></div>}
    {currencies.length > 1 && <div className="mb-4 flex flex-wrap gap-2 text-xs"><a data-testid={modelTestIds.currency("all")} href={`/${locale}/models/${encodeURIComponent(modelKey)}?currency=all&range=${range}`} aria-current={allCurrencies ? "page" : undefined} className={`rounded-full border px-3 py-1 ${allCurrencies ? "bg-surface-muted font-medium" : ""}`}>{t("compare.currencyAll")}</a>{currencies.map((currency) => <a data-testid={modelTestIds.currency(currency)} key={currency} href={`/${locale}/models/${encodeURIComponent(modelKey)}?currency=${currency}&range=${range}`} aria-current={selectedCurrency === currency ? "page" : undefined} className={`rounded-full border px-3 py-1 ${selectedCurrency === currency ? "bg-surface-muted font-medium" : ""}`}>{currency} ({allComparable.filter(({ model }) => model.price?.currency === currency).length})</a>)}</div>}
    {comparable.length > 0 && <section data-testid={modelTestIds.comparableSection} aria-label={t("compare.comparableSection")}><h2 className="mb-2 text-sm font-semibold">{t("compare.comparableSection")}</h2>{currencies.filter((currency) => !selectedCurrency || currency === selectedCurrency).map((currency) => <div key={currency}><h3 className="border-y bg-surface-muted px-3 py-2 font-mono text-xs">{currency} · {t("compare.unitLabel")}</h3><div className="hidden grid-cols-[minmax(0,1.5fr)_1fr_1fr_1fr_auto] gap-3 border-b bg-surface-muted/40 px-3 py-2 text-xs text-muted-foreground sm:grid"><span>{t("compare.siteColumn")}</span><span>{directoryT("modelPrice.input")}/1M</span><span>{directoryT("modelPrice.output")}/1M</span><span>{t("compare.billingColumn")}</span><span>{t("compare.actionColumn")}</span></div><div className="divide-y border-b">{comparable.filter(({ model }) => model.price?.currency === currency).map(({ site, model, age, priceHistory }) => { const lowest = lowestForCurrency(currency).get(`${site.slug}:${model.routeModelId}`); return <OfferRow key={`${site.slug}:${model.modelKey}:${model.routeModelId}`} site={site} model={model} age={age} priceHistory={priceHistory} locale={locale} historyRange={range} historyWindow={historyT(range)} lowestLabel={lowest?.label} lowestTone={lowest?.tone} labels={{ staleAging: t("compare.staleAging"), staleOutdated: t("compare.staleOutdated"), details: t("compare.details"), copyRouteId: t("copyRouteId"), copiedRouteId: t("copiedRouteId"), notComparable: t("compare.notComparable"), pricesUnavailable: directoryT("pricesUnavailable"), input: directoryT("modelPrice.input"), output: directoryT("modelPrice.output"), perRequestUnit: directoryT("modelBilling.perRequestUnit"), billing: billingLabel(model.price?.billingUnit), evidence: evidenceLabel(model.price?.evidenceLevel), cacheRead: directoryT("modelPrice.cacheRead"), cacheWrite: directoryT("modelPrice.cacheWrite"), requestFee: directoryT("modelPrice.requestFee"), minimumRecharge: directoryT("modelPrice.minimumRecharge"), history: { available: historyT("available"), single: historyT("single"), empty: historyT("empty"), unavailable: historyT("unavailable"), conflict: historyT("conflict"), not_chartable: historyT("notChartable"), price_mismatch: historyT("mismatch"), up: historyT("up"), down: historyT("down"), flat: historyT("flat"), newPrice: historyT("newPrice"), free: historyT("free"), aging: historyT("aging"), outdated: historyT("outdated"), records: historyT("records", { count: "{count}" }), table: historyT("table"), date: historyT("date"), amount: historyT("amount"), noConversion: historyT("noConversion"), inputMetric: historyT("inputMetric"), outputMetric: historyT("outputMetric"), requestMetric: historyT("requestMetric"), change: historyT("change"), evidence: historyT("evidence"), rangeSummary: historyT("rangeSummary", { min: "{min}", max: "{max}" }), sampling: historyT("sampling"), evidenceLevels: { claimed: directoryT("modelEvidence.claimed"), listed: directoryT("modelEvidence.listed"), observed: directoryT("modelEvidence.observed"), tested: directoryT("modelEvidence.tested"), manually_confirmed: directoryT("modelEvidence.manuallyConfirmed") }}}} importAction={<DirectoryImportDialog testId={modelTestIds.import(site.slug, model.routeModelId)} key={`${site.slug}:${model.routeModelId}`} site={site} json={JSON.stringify({ schemaVersion: "1", generatedAt: comparison.generatedAt, sites: [site] }, null, 2)} />} />; })}</div></div>)}</section>}
    {reference.length > 0 && <section data-testid={modelTestIds.referenceSection} className="mt-7" aria-label={t("compare.referenceSection")}><h2 className="mb-2 border-y bg-surface-muted px-3 py-2 text-sm font-semibold">{t("compare.referenceSection")}</h2><div className="divide-y border-b">{reference.map(({ site, model, age, priceHistory }) => <OfferRow key={`${site.slug}:${model.modelKey}:${model.routeModelId}`} site={site} model={model} age={age} priceHistory={priceHistory} locale={locale} historyRange={range} historyWindow={historyT(range)} labels={{ staleAging: t("compare.staleAging"), staleOutdated: t("compare.staleOutdated"), details: t("compare.details"), copyRouteId: t("copyRouteId"), copiedRouteId: t("copiedRouteId"), notComparable: t("compare.notComparable"), pricesUnavailable: directoryT("pricesUnavailable"), input: directoryT("modelPrice.input"), output: directoryT("modelPrice.output"), perRequestUnit: directoryT("modelBilling.perRequestUnit"), billing: billingLabel(model.price?.billingUnit), evidence: evidenceLabel(model.price?.evidenceLevel), cacheRead: directoryT("modelPrice.cacheRead"), cacheWrite: directoryT("modelPrice.cacheWrite"), requestFee: directoryT("modelPrice.requestFee"), minimumRecharge: directoryT("modelPrice.minimumRecharge"), history: { available: historyT("available"), single: historyT("single"), empty: historyT("empty"), unavailable: historyT("unavailable"), conflict: historyT("conflict"), not_chartable: historyT("notChartable"), price_mismatch: historyT("mismatch"), up: historyT("up"), down: historyT("down"), flat: historyT("flat"), newPrice: historyT("newPrice"), free: historyT("free"), aging: historyT("aging"), outdated: historyT("outdated"), records: historyT("records", { count: "{count}" }), table: historyT("table"), date: historyT("date"), amount: historyT("amount"), noConversion: historyT("noConversion"), inputMetric: historyT("inputMetric"), outputMetric: historyT("outputMetric"), requestMetric: historyT("requestMetric"), change: historyT("change"), evidence: historyT("evidence"), rangeSummary: historyT("rangeSummary", { min: "{min}", max: "{max}" }), sampling: historyT("sampling"), evidenceLevels: { claimed: directoryT("modelEvidence.claimed"), listed: directoryT("modelEvidence.listed"), observed: directoryT("modelEvidence.observed"), tested: directoryT("modelEvidence.tested"), manually_confirmed: directoryT("modelEvidence.manuallyConfirmed") }}}} importAction={<DirectoryImportDialog testId={modelTestIds.import(site.slug, model.routeModelId)} key={`${site.slug}:${model.routeModelId}`} site={site} json={JSON.stringify({ schemaVersion: "1", generatedAt: comparison.generatedAt, sites: [site] }, null, 2)} />} />)}</div></section>}
  </main></PublicPage>;
}

export function OfferRow({ site, model, age, priceHistory, locale, labels, historyRange = "90d", historyWindow, lowestLabel, lowestTone, importAction }: { site: NonNullable<Awaited<ReturnType<typeof readModelComparison>>>["offers"][number]["site"]; model: NonNullable<Awaited<ReturnType<typeof readModelComparison>>>["offers"][number]["model"]; age: "fresh" | "aging" | "outdated"; priceHistory?: NonNullable<Awaited<ReturnType<typeof readModelComparison>>>["offers"][number]["priceHistory"]; locale: "zh-cn" | "en"; historyRange?: "30d" | "90d" | "all"; historyWindow?: string; lowestLabel?: string; lowestTone?: "text-success" | "text-warning"; labels: { staleAging: string; staleOutdated: string; details: string; notComparable: string; pricesUnavailable: string; input: string; output: string; perRequestUnit: string; billing: string; evidence: string; cacheRead: string; cacheWrite: string; requestFee: string; minimumRecharge: string; history?: import("~/components/pricing/price-history-summary").PriceHistoryLabels; copyRouteId: string; copiedRouteId: string }; importAction?: React.ReactNode }) {
  const price = model.price;
  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  const formatPrice = (amount: number) => new Intl.NumberFormat(formattingLocale, { style: "currency", currency: price?.currency ?? "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(amount);
  const labelsWithAmounts: Array<[string, string, number]> = price ? ([
    ["input", labels.input, price.inputPer1M], ["output", labels.output, price.outputPer1M],
    ["cacheRead", labels.cacheRead, price.cacheReadPer1M], ["cacheWrite", labels.cacheWrite, price.cacheWritePer1M],
    ["requestFee", labels.requestFee, price.requestFee], ["minimumRecharge", labels.minimumRecharge, price.minimumRecharge],
  ] as Array<[string, string, number | undefined]>).flatMap(([field, label, amount]) => amount === undefined ? [] : [[field, label, amount]]) : [];
  const comparable = price?.billingUnit === "per_1m_tokens" && price.isComparableTokenPrice;
  const validObservedAt = price && isValidObservationDate(price.observedAt);
  return <article className="grid gap-3 px-3 py-4 sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr_1fr_auto] sm:items-center"><div className="min-w-0"><div className="flex items-center gap-2"><BrandMark slug={site.slug} name={site.name} className="size-7 rounded-md text-[10px]"/><AppLink href={{ pathname: "/sites/[slug]", params: { slug: site.slug } }} locale={locale} className="font-medium hover:text-brand">{site.name}</AppLink><HubBadge status={site.allApiHub.supportStatus} /></div><code className="mt-1 block wrap-anywhere font-mono text-xs text-muted-foreground">{model.routeModelId}</code><PriceHistorySummary history={priceHistory} currency={model.price?.currency} locale={locale} labels={labels.history} siteName={site.name} modelName={model.displayName} window={historyWindow ?? "90 days"} compact /><CopyControl kind="address" text={model.routeModelId} testId={modelTestIds.routeCopy(site.slug, model.routeModelId)} accessibleLabel={labels.copyRouteId} accessibleCopiedLabel={labels.copiedRouteId} compact /></div><div className="grid grid-cols-2 gap-2 sm:contents">{([ [labels.input, price?.inputPer1M], [labels.output, price?.outputPer1M] ] as const).map(([label, amount]) => <div key={label} className="rounded-md bg-surface-muted/40 px-2 py-1 sm:bg-transparent sm:p-0"><p className="text-[10px] text-muted-foreground sm:hidden">{label}</p><p className="font-mono text-sm tabular-nums">{amount === undefined ? "—" : `${formatPrice(amount)} / 1M`} {label === labels.input && lowestLabel && <span className={`text-[10px] font-sans ${lowestTone ?? "text-success"}`}>{lowestLabel}</span>}</p></div>)}</div><div className="text-xs text-muted-foreground"><p>{labelsWithAmounts.length > 0 ? `${labels.billing} · ${labels.evidence}` : labels.pricesUnavailable}</p>{age !== "fresh" && <span className="mt-1 inline-flex items-center gap-1.5 rounded border border-warning/25 bg-warning/10 px-1.5 py-0.5 text-warning"><span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />{age === "aging" ? labels.staleAging : labels.staleOutdated}</span>}{!comparable && labelsWithAmounts.length > 0 && <p className="mt-1">{labels.notComparable}</p>}{labelsWithAmounts.filter(([field]) => field === "requestFee" || field === "minimumRecharge" || field === "cacheRead" || field === "cacheWrite").map(([field, label, amount]) => <p key={field}>{label}: {formatPrice(amount)}{field === "requestFee" ? ` ${labels.perRequestUnit}` : field.startsWith("cache") ? " / 1M" : ""}</p>)}{price && <time dateTime={validObservedAt ? price.observedAt : undefined} className="tabular-nums">{validObservedAt ? new Intl.DateTimeFormat(formattingLocale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(price.observedAt)) : "—"}</time>}<p className="mt-1"><AppLink href={{ pathname: "/sites/[slug]", params: { slug: site.slug }, query: { range: historyRange }, hash: priceHistoryTestIds.tableAnchor(model.modelKey, model.routeModelId) }} locale={locale} className="hover:text-brand">{labels.details}</AppLink></p></div>{importAction}</article>;
}
