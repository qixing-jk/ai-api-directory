"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppLink } from "~/components/navigation/app-link";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import { modelFilterQuery, normalizeCapabilities, type ModelDirectoryFilters } from "~/contracts/public/directory-filters";
import { filterModelCatalogItems, sortModelCatalogItems } from "~/domain/directory/model-pricing";
import { getLocaleByCode, type LocaleCode } from "~/i18n/locales";
import type { ModelCatalogItemViewModel } from "~/view-models/models";
import { modelTestIds as ids } from "./test-ids";

function pushFilters(filters: ModelDirectoryFilters, current: URLSearchParams, replace = false) {
  const next = modelFilterQuery.write(current, filters);
  const query = next.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
  window.history[replace ? "replaceState" : "pushState"](null, "", url);
}

export function ModelCatalogBrowser({ items, locale }: { items: ModelCatalogItemViewModel[]; locale: LocaleCode }) {
  const t = useTranslations("Models");
  const f = useTranslations("Models.filters");
  const d = useTranslations("Directory");
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const [searchDraft, setSearchDraft] = useState({ query, value: query });
  const search = searchDraft.query === query ? searchDraft.value : query;
  const searchTimer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ModelDirectoryFilters | null>(null);
  const filters = useMemo(() => modelFilterQuery.read(new URLSearchParams(params.toString())), [params]);
  const families = [...new Set(items.map((item) => item.family))].sort();
  const capabilities = normalizeCapabilities(items.flatMap((item) => item.capabilities));
  const filtered = sortModelCatalogItems(filterModelCatalogItems(items, filters), filters.sort);
  const preview = draft ? filterModelCatalogItems(items, draft).length : filtered.length;

  useEffect(() => {
    window.clearTimeout(searchTimer.current);
  }, [query]);
  useEffect(() => () => window.clearTimeout(searchTimer.current), []);
  useEffect(() => {
    const current = new URLSearchParams(window.location.search);
    const canonical = modelFilterQuery.write(current, filters).toString();
    if (canonical !== current.toString()) {
      const url = `${window.location.pathname}${canonical ? `?${canonical}` : ""}`;
      window.history.replaceState(null, "", url);
    }
  }, [filters]);
  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest("input, textarea, select, [role='textbox'], [role='dialog']"))) return;
      if (event.key === "/" || (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey))) {
        event.preventDefault();
        document.querySelector<HTMLInputElement>(`[data-testid="${ids.search}"]`)?.focus();
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  function change(patch: Partial<ModelDirectoryFilters>, replace = false) {
    pushFilters({ ...filters, ...patch }, new URLSearchParams(window.location.search), replace);
  }

  function clearAllFilters() {
    window.clearTimeout(searchTimer.current);
    setSearchDraft({ query, value: "" });
    change({ q: "", family: "", cap: [], price: "", ctx: "", comparable: false });
  }

  function choices<T extends string>(label: string, value: T, options: readonly [T, string][], onChange: (value: T) => void, testId: string, drawer = false, selectId?: string) {
    const selected = (option: T) => option === value;
    const buttons = options.map(([option, text]) => <Button key={option || "all"} type="button" size="sm" className={drawer ? "h-9" : undefined}
      variant={selected(option) ? "default" : "outline"} aria-pressed={selected(option)}
      data-testid={option ? testId.replace("~", option) : undefined}
      onClick={() => onChange(option)}>{text}</Button>);
    return drawer
      ? <fieldset className="grid gap-2"><legend className="text-xs font-medium">{label}</legend><div className="flex flex-wrap gap-2">{buttons}</div></fieldset>
      : <label className="flex shrink-0 items-center gap-2 text-xs"><span className="sr-only">{label}</span><select data-testid={selectId ?? testId.replace("~", "filter")} aria-label={label} className="h-9 rounded-md border bg-surface px-2 text-foreground" value={value} onChange={(event) => onChange(event.target.value as T)}>{options.map(([option, text]) => <option key={option || "all"} data-testid={option ? testId.replace("~", option) : undefined} value={option}>{text}</option>)}</select></label>;
  }

  const fields = (value: ModelDirectoryFilters, update: (patch: Partial<ModelDirectoryFilters>) => void, drawer = false) => <>
    {choices(f("family"), value.family, [["", t("allFamilies")], ...families.map((family) => [family, family] as [string, string])], (family) => update({ family }), ids.familyOption("~"), drawer, ids.family)}
    <fieldset aria-label={f("capabilities")} className={drawer ? "grid gap-2" : "hidden md:grid md:gap-2"}><legend className={drawer ? "text-xs font-medium" : "sr-only"}>{f("capabilities")}</legend>
      <div className="flex flex-wrap gap-2">{capabilities.map((capability) => <Button key={capability} type="button" size="sm" className={drawer ? "h-9" : undefined} variant={value.cap.includes(capability) ? "default" : "outline"} aria-pressed={value.cap.includes(capability)} data-testid={ids.capabilityOption(capability)} onClick={() => update({ cap: value.cap.includes(capability) ? value.cap.filter((entry) => entry !== capability) : normalizeCapabilities([...value.cap, capability]) })}>{d.has(`modelCapabilities.${capability}`) ? d(`modelCapabilities.${capability}`) : capability}</Button>)}</div>
      {drawer && <p className="text-xs text-muted-foreground">{f("andHint")}</p>}
    </fieldset>
    {choices(f("price"), value.price, [["", f("allPrices")], ...(["free", "budget", "standard", "premium"] as const).map((price) => [price, f(`priceTiers.${price}`)] as [typeof price, string])], (price) => update({ price }), ids.priceOption("~"), drawer, ids.priceFilter)}
    {choices(f("context"), value.ctx, [["", f("allContexts")], ...(["lt_32k", "gte_32k", "gte_128k", "gte_1m"] as const).map((ctx) => [ctx, f(`contexts.${ctx}`)] as [typeof ctx, string])], (ctx) => update({ ctx }), ids.contextOption("~"), drawer, ids.contextFilter)}
    <Button type="button" className="h-9" variant={value.comparable ? "default" : "outline"} aria-pressed={value.comparable} data-testid={ids.comparableOnly} onClick={() => update({ comparable: !value.comparable })}>{t("comparableOnly")}</Button>
  </>;

  const active = [
    filters.q && ["q", filters.q], filters.family && ["family", filters.family], ...filters.cap.map((cap, index) => [`cap:${index}`, d.has(`modelCapabilities.${cap}`) ? d(`modelCapabilities.${cap}`) : cap] as [string, string]),
    filters.price && ["price", f(`priceTiers.${filters.price}`)], filters.ctx && ["ctx", f(`contexts.${filters.ctx}`)], filters.comparable && ["comparable", t("comparableOnly")],
  ].filter(Boolean) as [string, string][];
  const remove = (key: string) => {
    if (key.startsWith("cap:")) change({ cap: filters.cap.filter((_, index) => index !== Number(key.slice(4))) });
    else {
      if (key === "q") setSearchDraft({ query, value: "" });
      change({ [key]: key === "comparable" ? false : "" } as Partial<ModelDirectoryFilters>);
    }
    window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLButtonElement>(`[data-testid="${ids.clearAll}"]`) ?? document.querySelector<HTMLInputElement>(`[data-testid="${ids.search}"]`);
      target?.focus();
    });
  };
  const numberFormat = new Intl.NumberFormat(getLocaleByCode(locale)?.formattingLocale ?? locale);
  const formatRange = (range: ModelCatalogItemViewModel["inputRange"] | ModelCatalogItemViewModel["outputRange"]) => {
    if (!range) return undefined;
    const format = (amount: number) => new Intl.NumberFormat(getLocaleByCode(locale)?.formattingLocale ?? locale, {
      style: "currency", currency: range.currency, minimumFractionDigits: 2, maximumFractionDigits: 4,
    }).format(amount);
    return `${range.min === range.max ? format(range.min) : `${format(range.min)}–${format(range.max)}`} / 1M`;
  };

  return <section aria-label={f("regionLabel")} className="grid gap-4">
    <div className="flex flex-wrap items-center gap-2 border-y py-3">
      <label className="relative basis-full md:w-72 md:basis-72 md:flex-none"><Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input data-testid={ids.search} aria-label={t("searchPlaceholder")} aria-keyshortcuts="/ Meta+K Control+K" value={search} onChange={(event) => {
        const value = event.target.value;
        setSearchDraft({ query, value });
        window.clearTimeout(searchTimer.current);
        searchTimer.current = window.setTimeout(() => {
          const nextQuery = value.trim().slice(0, 120);
          setSearchDraft({ query: nextQuery, value });
          pushFilters({ ...modelFilterQuery.read(new URLSearchParams(window.location.search)), q: nextQuery }, new URLSearchParams(window.location.search), true);
        }, 250);
      }} onKeyDown={(event) => { if (event.key === "Escape") { window.clearTimeout(searchTimer.current); if (event.currentTarget.value) { setSearchDraft({ query, value: "" }); change({ q: "" }); } else event.currentTarget.blur(); } }} placeholder={t("searchPlaceholder")} className="h-10 w-full min-w-0 rounded-md border bg-surface py-2 pr-20 pl-9 text-sm" /><kbd aria-hidden="true" className="absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">/ · ⌘K</kbd></label>
      <div className="hidden flex-wrap items-center gap-2 md:flex">{fields(filters, (patch) => change(patch))}</div>
      <div className="md:ml-auto">{choices(f("sort"), filters.sort, [["sites_desc", t("sort.sites")], ["input_asc", t("sort.input")], ["context_desc", t("sort.context")], ["observed_desc", t("sort.observed")]], (sort) => change({ sort }), "model-sort-~", false, ids.catalogSort)}</div>
      <Button type="button" variant="outline" className="md:hidden" data-testid={ids.filterDrawerTrigger} onClick={() => { setDraft(filters); setOpen(true); }}>{f("drawerButton")}{active.length > 0 && <span className="font-mono">{active.length}</span>}</Button>
    </div>
    {active.length > 0 && <div className="flex flex-wrap items-center gap-2">{active.map(([key, label]) => <Button key={key} type="button" size="sm" variant="secondary" data-testid={ids.removeFilter(key)} onClick={() => remove(key)} aria-label={f("removeFilter", { value: label })}>{label} ×</Button>)}<Button type="button" size="sm" variant="ghost" data-testid={ids.clearAll} onClick={clearAllFilters}>{f("clearAll")}</Button></div>}
    <p role="status" aria-live="polite" aria-atomic="true" data-testid={ids.resultCount} className="font-mono text-xs text-muted-foreground">{f("count", { filtered: numberFormat.format(filtered.length), total: numberFormat.format(items.length) })}</p>
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setDraft(null); }}>
      {draft && <DialogContent showCloseButton={false} className="inset-x-0 top-auto bottom-0 flex max-h-[65dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-3 overflow-hidden rounded-b-none px-5 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden">
        <DialogTitle>{f("drawerButton")}</DialogTitle><DialogDescription>{f("drawerDescription")}</DialogDescription>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-1">{fields(draft, (patch) => setDraft({ ...draft, ...patch }), true)}{choices(f("sort"), draft.sort, [["sites_desc", t("sort.sites")], ["input_asc", t("sort.input")], ["context_desc", t("sort.context")], ["observed_desc", t("sort.observed")]], (sort) => setDraft({ ...draft, sort }), "model-sort-~", true)}</div>
        <div className="flex shrink-0 justify-between gap-2 border-t bg-surface py-3"><Button className="h-9" variant="outline" data-testid={ids.filterReset} onClick={() => setDraft({ ...filters, family: "", cap: [], price: "", ctx: "", comparable: false })}>{f("reset")}</Button><Button className="h-9" data-testid={ids.filterApply} onClick={() => { change(draft); setOpen(false); setDraft(null); }}>{f("apply", { count: preview })}</Button></div>
      </DialogContent>}
    </Dialog>
    {filtered.length === 0 ? <section data-testid={ids.catalogFilteredEmpty} className="rounded-lg border border-dashed p-8 text-center"><h2 className="font-semibold">{t("empty.filteredTitle")}</h2><p className="mt-2 text-xs text-muted-foreground">{active.map(([, label]) => label).join(" · ")}</p><div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm"><Button type="button" variant="outline" onClick={() => { setSearchDraft({ query, value: "" }); change({ q: "", family: "", cap: [], price: "", ctx: "", comparable: false }); }}>{t("empty.clear")}</Button>{filters.price && (() => { const count = filterModelCatalogItems(items, { ...filters, price: "" }).length; return count > 0 && <Button type="button" variant="outline" onClick={() => change({ price: "" })}>{f("emptyRemovePrice", { count })}</Button>; })()}{filters.comparable && (() => { const count = filterModelCatalogItems(items, { ...filters, comparable: false }).length; return count > 0 && <Button type="button" variant="outline" onClick={() => change({ comparable: false })}>{f("emptyIncludeNonComparable", { count })}</Button>; })()}{filters.q && <AppLink href={{ pathname: "/", query: { q: filters.q } }} locale={locale} className="text-focus">{t("empty.searchInSites", { query: filters.q })} →</AppLink>}</div></section>
      : <div className="border-y"><div className="hidden grid-cols-[minmax(0,2fr)_0.7fr_1fr_1fr] gap-3 border-b bg-surface-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid"><span>{t("columns.model")}</span><span>{t("columns.sites")}</span><span>{t("columns.input")}</span><span>{t("columns.context")}</span></div>{filtered.map((item) => <AppLink key={item.modelKey} data-testid={ids.filteredRow} href={{ pathname: "/models/[modelKey]", params: { modelKey: item.modelKey } }} locale={locale} className="grid gap-3 px-3 py-4 transition-colors hover:bg-surface-muted/40 sm:grid-cols-[minmax(0,2fr)_0.7fr_1fr_1fr] sm:items-center">
        <div className="min-w-0"><h2 className="font-medium">{item.displayName}</h2><p className="mt-1 wrap-anywhere font-mono text-xs text-muted-foreground">{item.modelKey} · {item.family}</p>{item.capabilities.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{item.capabilities.map((cap) => d.has(`modelCapabilities.${cap}`) ? d(`modelCapabilities.${cap}`) : cap).join(locale === "zh-cn" ? "、" : ", ")}</p>}</div>
        <p className="text-sm text-muted-foreground">{t("sitesCount", { count: item.siteCount })}<span className="mt-1 block text-xs">{t("comparableOfferCount", { count: item.comparableCount })}</span></p>
        <p className="text-sm tabular-nums">{formatRange(item.inputRange) ?? t("notComparable")}{item.lowestInput?.age === "outdated" && <span className="ml-2 text-xs text-warning">{d("phase3.stalePrice")}</span>}{item.outputRange && <span className="mt-1 block text-xs text-muted-foreground">{t("columns.output")}: {formatRange(item.outputRange)}</span>}{item.extraCurrencies.length > 0 && <span className="mt-1 block text-xs text-muted-foreground">{t("extraCurrencies", { currencies: item.extraCurrencies.join(", ") })}</span>}</p>
        <p className="text-sm tabular-nums">{item.contextWindowMax ? `${numberFormat.format(item.contextWindowMax)} ${t("contextTokens")}` : "—"}</p>
      </AppLink>)}</div>}
  </section>;
}
