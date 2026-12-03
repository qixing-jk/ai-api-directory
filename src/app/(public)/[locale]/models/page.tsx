import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppLink } from "~/components/navigation/app-link";
import { readModelCatalog } from "~/server/directory/model-presentation";
import { buildModelMetadata } from "~/seo/models";
import { modelTestIds } from "~/components/models/test-ids";
import { getLocaleByCode } from "~/i18n/locales";
import { parseModelCatalogSortMode, sortModelCatalogItems } from "~/domain/directory/model-pricing";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: "zh-cn" | "en" }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Models" });
  return buildModelMetadata(locale, "/models", t("title"), t("subtitle"));
}

export default async function ModelCatalogPage({ params, searchParams }: { params: Promise<{ locale: "zh-cn" | "en" }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ locale }, query, { items }] = await Promise.all([params, searchParams, readModelCatalog()]);
  const t = await getTranslations({ locale, namespace: "Models" });
  const directoryT = await getTranslations({ locale, namespace: "Directory" });
  const q = typeof query.q === "string" ? query.q.trim().toLowerCase() : "";
  const family = typeof query.family === "string" ? query.family : "";
  const cap = typeof query.cap === "string" ? query.cap : "";
  const comparableOnly = query.comparable === "1";
  const sortMode = parseModelCatalogSortMode(query.sort);
  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  const families = [...new Set(items.map((item) => item.family))].sort();
  const capabilities = [...new Set(items.flatMap((item) => item.capabilities))].sort();
  const capabilityLabel = (value: string) => directoryT.has(`modelCapabilities.${value}`) ? directoryT(`modelCapabilities.${value}`) : value;
  const filtered = sortModelCatalogItems(items.filter((item) => (!q || item.searchText.includes(q)) && (!family || item.family === family) && (!cap || item.capabilities.includes(cap)) && (!comparableOnly || item.comparableCount > 0)), sortMode);
  const formatRange = (range: { min: number; max: number; currency: string } | undefined) => {
    if (!range) return undefined;
    const format = (amount: number) => new Intl.NumberFormat(formattingLocale, { style: "currency", currency: range.currency, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(amount);
    return `${range.min === range.max ? format(range.min) : `${format(range.min)}–${format(range.max)}`} / 1M`;
  };
  return <main className="mx-auto w-full max-w-[76rem] px-4 py-8 sm:px-6">
    <header className="mb-6 border-b pb-6"><p className="font-mono text-xs text-muted-foreground">{t("count", { count: items.length })}</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{t("title")}</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">{t("subtitle")}</p></header>
    {items.length === 0 ? <section data-testid={modelTestIds.catalogGlobalEmpty} className="rounded-lg border border-dashed p-8 text-center"><h2 className="font-semibold">{t("empty.globalTitle")}</h2><p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{t("empty.globalDesc")}</p><AppLink href="/" locale={locale} className="mt-4 inline-flex text-sm font-medium text-brand">{t("empty.browseSites")} →</AppLink></section> : <>
      <form className="mb-4 flex flex-wrap gap-2" method="get">
        <input name="q" defaultValue={typeof query.q === "string" ? query.q : ""} placeholder={t("searchPlaceholder")} className="h-9 min-w-[14rem] flex-1 rounded-md border bg-background px-3 text-sm" data-testid={modelTestIds.search} />
        <select name="family" defaultValue={family} className="h-9 rounded-md border bg-background px-2 text-sm" aria-label={t("allFamilies")} data-testid={modelTestIds.family}><option value="">{t("allFamilies")}</option>{families.map((value) => <option key={value}>{value}</option>)}</select>
        <select name="cap" defaultValue={cap} className="h-9 rounded-md border bg-background px-2 text-sm" aria-label={t("allCapabilities")} data-testid={modelTestIds.capability}><option value="">{t("allCapabilities")}</option>{capabilities.map((value) => <option key={value} value={value}>{capabilityLabel(value)}</option>)}</select>
        <label className="flex h-9 items-center gap-2 rounded-md border px-3 text-sm"><input type="checkbox" name="comparable" value="1" defaultChecked={comparableOnly} data-testid={modelTestIds.comparableOnly} />{t("comparableOnly")}</label>
        <label className="flex h-9 items-center gap-2 rounded-md border px-2 text-sm"><span>{t("sort.label")}</span><select name="sort" defaultValue={sortMode} className="bg-background" data-testid={modelTestIds.catalogSort}><option value="sites_desc">{t("sort.sites")}</option><option value="input_asc">{t("sort.input")}</option><option value="context_desc">{t("sort.context")}</option><option value="observed_desc">{t("sort.observed")}</option></select></label>
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground">{t("apply")}</button>
      </form>
      {filtered.length === 0 ? <section data-testid={modelTestIds.catalogFilteredEmpty} className="rounded-lg border border-dashed p-8 text-center"><h2 className="font-semibold">{t("empty.filteredTitle")}</h2><p className="mt-2 text-xs text-muted-foreground">{[q, family, cap && capabilityLabel(cap), comparableOnly ? t("comparableOnly") : ""].filter(Boolean).join(" · ")}</p><div className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-2 text-sm"><AppLink href="/models" locale={locale} className="text-brand">{t("empty.clear")}</AppLink>{q && <AppLink href={{ pathname: "/", query: { q } }} locale={locale} className="text-brand">{t("empty.searchInSites", { query: typeof query.q === "string" ? query.q : q })} →</AppLink>}</div></section> : <div className="border-y">
        <div className="hidden grid-cols-[minmax(0,2fr)_0.7fr_1fr_1fr] gap-3 border-b bg-surface-muted/40 px-3 py-2 text-xs text-muted-foreground sm:grid"><span>{t("columns.model")}</span><span>{t("columns.sites")}</span><span>{t("columns.input")}</span><span>{t("columns.outputContext")}</span></div>
        {filtered.map((item) => <AppLink key={item.modelKey} href={{ pathname: "/models/[modelKey]", params: { modelKey: item.modelKey } }} locale={locale} className="grid gap-3 px-3 py-4 transition-colors hover:bg-surface-muted/40 sm:grid-cols-[minmax(0,2fr)_0.7fr_1fr_1fr] sm:items-center">
          <div className="min-w-0"><h2 className="font-medium">{item.displayName}</h2><p className="mt-1 wrap-anywhere font-mono text-xs text-muted-foreground">{item.modelKey} · {item.family}</p>{item.capabilities.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{item.capabilities.map(capabilityLabel).join(locale === "zh-cn" ? "、" : ", ")}</p>}</div>
          <p className="text-sm text-muted-foreground"><span className="sm:hidden">{t("columns.sites")}: </span>{t("sitesCount", { count: item.siteCount })}<span className="mt-1 block text-xs">{t("comparableOfferCount", { count: item.comparableCount })}</span></p>
          <div><p className="text-sm tabular-nums"><span className="sm:hidden text-muted-foreground">{t("columns.input")}: </span>{formatRange(item.inputRange) ?? t("notComparable")}{item.extraCurrencies.length ? ` +${item.extraCurrencies.join(", ")}` : ""}</p></div>
          <div className="text-sm tabular-nums"><p><span className="sm:hidden text-muted-foreground">{t("columns.output")}: </span>{formatRange(item.outputRange) ?? "—"}</p><p className="mt-1 text-xs text-muted-foreground">{item.contextWindowMin && item.contextWindowMax ? item.contextWindowMin === item.contextWindowMax ? directoryT("modelContextWindow", { count: item.contextWindowMax.toLocaleString(formattingLocale) }) : `${item.contextWindowMin.toLocaleString(formattingLocale)}–${item.contextWindowMax.toLocaleString(formattingLocale)}` : ""}</p></div>
        </AppLink>)}
      </div>}
    </>}
  </main>;
}
