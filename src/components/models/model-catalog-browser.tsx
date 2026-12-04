"use client";

import {
  ChevronDown,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppLink } from "~/components/navigation/app-link";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { modelFilterQuery, normalizeCapabilities, type ModelDirectoryFilters } from "~/contracts/public/directory-filters";
import { modelCatalogBrowserRules } from "~/view-models/directory-interactions";
import { getLocaleByCode, type LocaleCode } from "~/i18n/locales";
import type { ModelCatalogItemViewModel } from "~/view-models/models";
import { modelTestIds as ids } from "./test-ids";

function pushFilters(filters: ModelDirectoryFilters, current: URLSearchParams, replace = false) {
  const next = modelFilterQuery.write(current, filters);
  const query = next.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
  window.history[replace ? "replaceState" : "pushState"](null, "", url);
}

const sortValues = ["sites_desc", "input_asc", "context_desc", "observed_desc"] as const;
const priceValues = ["", "free", "budget", "standard", "premium"] as const;
const contextValues = ["", "lt_32k", "gte_32k", "gte_128k", "gte_1m"] as const;

export function ModelCatalogBrowser({ items, locale }: { items: ModelCatalogItemViewModel[]; locale: LocaleCode }) {
  const t = useTranslations("Models");
  const f = useTranslations("Models.filters");
  const d = useTranslations("Directory");
  const router = useRouter();
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const [searchDraft, setSearchDraft] = useState({ query, value: query });
  const search = searchDraft.query === query ? searchDraft.value : query;
  const searchTimer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ModelDirectoryFilters | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const filters = useMemo(() => modelFilterQuery.read(new URLSearchParams(params.toString())), [params]);
  const families = [...new Set(items.map((item) => item.family))].sort();
  const capabilities = normalizeCapabilities(items.flatMap((item) => item.capabilities));
  const filtered = modelCatalogBrowserRules.sort(modelCatalogBrowserRules.filter(items, filters), filters.sort);
  const safeActiveIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));
  const preview = draft ? modelCatalogBrowserRules.filter(items, draft).length : filtered.length;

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
        (event.target.isContentEditable || event.target.closest("input, textarea, select, [role='textbox'], [role='dialog'], [role='menu']"))) return;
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

  const numberFormat = new Intl.NumberFormat(getLocaleByCode(locale)?.formattingLocale ?? locale);
  const formatRange = (range: ModelCatalogItemViewModel["inputRange"] | ModelCatalogItemViewModel["outputRange"]) => {
    if (!range) return undefined;
    const format = (amount: number) => new Intl.NumberFormat(getLocaleByCode(locale)?.formattingLocale ?? locale, {
      style: "currency", currency: range.currency, minimumFractionDigits: 2, maximumFractionDigits: 4,
    }).format(amount);
    return range.min === range.max ? format(range.min) : `${format(range.min)}–${format(range.max)}`;
  };
  const contextLabel = (value?: number) =>
    value === undefined ? "—" : `${numberFormat.format(value)} ${t("contextTokens")}`;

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

  function menuButton(
    key: string,
    label: string,
    valueLabel: string | undefined,
    options: readonly { value: string; label: string }[],
    onSelect: (value: string) => void,
    testId: string,
  ) {
    return (
      <DropdownMenu key={key}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={testId}
            className="h-8 gap-1.5"
          >
            {valueLabel ?? label}
            <ChevronDown className="size-3 text-muted-foreground" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          {options.map((option) => (
            <DropdownMenuItem
              key={option.value || "all"}
              data-testid={`${testId}-${option.value || "all"}`}
              onSelect={() => onSelect(option.value)}
              className="justify-between"
            >
              {option.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const fields = (value: ModelDirectoryFilters, update: (patch: Partial<ModelDirectoryFilters>) => void, drawer = false) => (
    <>
      {menuButton(
        "family",
        f("family"),
        value.family || undefined,
        [{ value: "", label: t("allFamilies") }, ...families.map((family) => ({ value: family, label: family }))],
        (family) => update({ family }),
        drawer ? `${ids.familyOption("filter")}` : ids.family,
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={ids.capability}
            className="h-8 gap-1.5"
          >
            {f("capabilities")}
            {value.cap.length > 0 && (
              <span className="rounded-full bg-surface-muted px-1.5 font-mono text-[10px]">
                {value.cap.length}
              </span>
            )}
            <ChevronDown className="size-3 text-muted-foreground" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-48">
          <DropdownMenuLabel className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
            {f("capabilities")}
          </DropdownMenuLabel>
          {capabilities.map((capability) => (
            <DropdownMenuCheckboxItem
              key={capability}
              data-testid={ids.capabilityOption(capability)}
              checked={value.cap.includes(capability)}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(checked) =>
                update({
                  cap: checked
                    ? normalizeCapabilities([...value.cap, capability])
                    : value.cap.filter((entry) => entry !== capability),
                })
              }
            >
              {d.has(`modelCapabilities.${capability}`) ? d(`modelCapabilities.${capability}`) : capability}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <p className="px-1.5 py-1 text-[10px] leading-4 text-muted-foreground">
            {f("andHint")}
          </p>
        </DropdownMenuContent>
      </DropdownMenu>
      {menuButton(
        "price",
        f("price"),
        value.price ? f(`priceTiers.${value.price}`) : undefined,
        priceValues.map((price) => ({
          value: price,
          label: price ? f(`priceTiers.${price}`) : f("allPrices"),
        })),
        (price) => update({ price: price as ModelDirectoryFilters["price"] }),
        ids.priceFilter,
      )}
      {menuButton(
        "context",
        f("context"),
        value.ctx ? f(`contexts.${value.ctx}`) : undefined,
        contextValues.map((ctx) => ({
          value: ctx,
          label: ctx ? f(`contexts.${ctx}`) : f("allContexts"),
        })),
        (ctx) => update({ ctx: ctx as ModelDirectoryFilters["ctx"] }),
        ids.contextFilter,
      )}
      <Button
        type="button"
        className="h-8"
        size="sm"
        variant={value.comparable ? "default" : "outline"}
        aria-pressed={value.comparable}
        data-testid={ids.comparableOnly}
        onClick={() => update({ comparable: !value.comparable })}
      >
        {t("comparableOnly")}
      </Button>
    </>
  );

  function focusRow(index: number) {
    document
      .querySelectorAll<HTMLElement>(`[data-testid="${ids.filteredRow}"]`)
      [index]?.focus();
  }

  function renderRow(item: ModelCatalogItemViewModel, index: number) {
    const input = formatRange(item.inputRange);
    const output = formatRange(item.outputRange);
    const caps = normalizeCapabilities(item.capabilities);
    const isExpanded = expanded === item.modelKey;
    const compareSlugs = [...new Set(item.offers.filter((offer) => offer.comparable).map((offer) => offer.siteSlug))].slice(0, 4);
    return (
      <div key={item.modelKey} className="border-b last:border-b-0">
        <div
          data-testid={ids.filteredRow}
          tabIndex={safeActiveIndex === index ? 0 : -1}
          aria-label={item.displayName}
          onFocus={() => setActiveIndex(index)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              const next = Math.min(index + 1, filtered.length - 1);
              setActiveIndex(next);
              focusRow(next);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              const next = Math.max(index - 1, 0);
              setActiveIndex(next);
              focusRow(next);
            } else if (event.key === "Enter" && event.target === event.currentTarget) {
              router.push(`/${locale}/models/${item.modelKey}`);
            } else if (event.key === " " && event.target === event.currentTarget) {
              event.preventDefault();
              setExpanded(isExpanded ? null : item.modelKey);
            }
          }}
          className={`grid gap-x-3 px-3 py-3 transition-colors hover:bg-surface-muted/40 sm:grid-cols-[minmax(0,2fr)_0.7fr_1fr_1fr_0.8fr_1fr_2rem] sm:items-center ${
            safeActiveIndex === index ? "bg-surface-muted/25" : ""
          }`}
        >
          <div className="min-w-0">
            <AppLink
              href={{ pathname: "/models/[modelKey]", params: { modelKey: item.modelKey } }}
              locale={locale}
              className="text-sm font-medium hover:text-brand"
            >
              {item.displayName}
            </AppLink>
            <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
              {item.modelKey} · {item.family}
            </p>
            {item.reason && (
              <span className="mt-1 inline-flex items-center gap-1 rounded border border-warning/25 bg-warning/10 px-1.5 py-0.5 text-[10px] text-warning">
                {t(`reason.${item.reason}`)}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:mt-0">
            {t("sitesCount", { count: item.siteCount })}
            <span className="mt-0.5 block text-[10px]">
              {t("comparableOfferCount", { count: item.comparableCount })}
            </span>
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums sm:mt-0">
            <span className="text-[10px] text-muted-foreground sm:hidden">{d("modelPrice.input")} </span>
            {input ? (
              <span className="whitespace-nowrap">
                {input} <span className="text-[10px] text-muted-foreground">/ 1M</span>
              </span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
            {item.lowestInput?.age === "outdated" && (
              <span className="ml-1.5 text-[10px] text-warning">{d("phase3.stalePrice")}</span>
            )}
          </p>
          <p className="mt-0.5 font-mono text-xs tabular-nums sm:mt-0">
            <span className="text-[10px] text-muted-foreground sm:hidden">{d("modelPrice.output")} </span>
            {output ? (
              <span className="whitespace-nowrap">
                {output} <span className="text-[10px] text-muted-foreground">/ 1M</span>
              </span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </p>
          <p className="mt-0.5 text-xs tabular-nums sm:mt-0">
            <span className="text-[10px] text-muted-foreground sm:hidden">{t("columns.context")} </span>
            {contextLabel(item.contextWindowMax)}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1 sm:mt-0">
            {caps.slice(0, 3).map((capability) => (
              <span key={capability} className="rounded-full border bg-surface-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {d.has(`modelCapabilities.${capability}`) ? d(`modelCapabilities.${capability}`) : capability}
              </span>
            ))}
            {caps.length > 3 && (
              <span className="rounded-full border bg-surface-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                +{caps.length - 3}
              </span>
            )}
            {caps.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
          </div>
          <div className="mt-1 flex items-center justify-end sm:mt-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="size-8 p-0"
              data-testid={`${ids.filteredRow}-expand-${item.modelKey}`}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? t("offers.collapse") : t("offers.expand")}
              onClick={() => setExpanded(isExpanded ? null : item.modelKey)}
            >
              <ChevronDown className={`size-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
            </Button>
          </div>
        </div>
        {isExpanded && (
          <div
            data-testid={`${ids.filteredRow}-offers-${item.modelKey}`}
            className="border-t bg-surface-muted/20 px-3 py-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs font-semibold">{t("offers.title")}</strong>
              {compareSlugs.length >= 2 && (
                <AppLink
                  href={{ pathname: "/compare", query: { sites: compareSlugs.join(",") } }}
                  locale={locale}
                  className="text-[11px] font-medium text-focus hover:underline"
                >
                  {t("offers.openWorkspace")} →
                </AppLink>
              )}
            </div>
            {item.offers.length === 0 ? (
              <p className="mt-1.5 text-xs text-muted-foreground">{t("offers.empty")}</p>
            ) : (
              <ul className="mt-1.5 divide-y">
                {item.offers.map((offer) => (
                  <li key={`${offer.siteSlug}-${offer.routeModelId}`} className="grid grid-cols-2 gap-x-3 py-1.5 text-[11px] sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_0.7fr_0.7fr_0.8fr]">
                    <span className="truncate font-medium">{offer.siteName}</span>
                    <code className="truncate font-mono text-[10px] text-muted-foreground">{offer.routeModelId}</code>
                    <span className="font-mono tabular-nums">
                      {offer.inputPer1M === undefined || !offer.currency
                        ? "—"
                        : new Intl.NumberFormat(getLocaleByCode(locale)?.formattingLocale ?? locale, { style: "currency", currency: offer.currency, maximumFractionDigits: 4 }).format(offer.inputPer1M)}
                    </span>
                    <span className="font-mono tabular-nums">
                      {offer.outputPer1M === undefined || !offer.currency
                        ? "—"
                        : new Intl.NumberFormat(getLocaleByCode(locale)?.formattingLocale ?? locale, { style: "currency", currency: offer.currency, maximumFractionDigits: 4 }).format(offer.outputPer1M)}
                    </span>
                    <span className="text-muted-foreground">
                      {offer.observedAt?.slice(0, 10) ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  }

  return <section aria-label={f("regionLabel")} className="grid gap-3">
    <div className="flex flex-wrap items-center gap-2 rounded-[10px] border bg-surface p-2">
      <label className="relative w-full flex-none md:w-72"><Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input data-testid={ids.search} aria-label={t("searchPlaceholder")} aria-keyshortcuts="/ Meta+K Control+K" value={search} onChange={(event) => {
        const value = event.target.value;
        setSearchDraft({ query, value });
        window.clearTimeout(searchTimer.current);
        searchTimer.current = window.setTimeout(() => {
          const nextQuery = value.trim().slice(0, 120);
          setSearchDraft({ query: nextQuery, value });
          pushFilters({ ...modelFilterQuery.read(new URLSearchParams(window.location.search)), q: nextQuery }, new URLSearchParams(window.location.search), true);
        }, 250);
      }} onKeyDown={(event) => { if (event.key === "Escape") { window.clearTimeout(searchTimer.current); if (event.currentTarget.value) { setSearchDraft({ query, value: "" }); change({ q: "" }); } else event.currentTarget.blur(); } }} placeholder={t("searchPlaceholder")} className="h-9 w-full min-w-0 rounded-md border bg-surface py-1.5 pr-16 pl-9 text-sm" /><kbd aria-hidden="true" className="absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">/ · ⌘K</kbd></label>
      <div className="hidden flex-wrap items-center gap-1.5 lg:flex">{fields(filters, (patch) => change(patch))}</div>
      <div className="ml-auto">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={ids.catalogSort}
              className="h-8 gap-1.5"
            >
              <SlidersHorizontal className="size-3 text-muted-foreground" aria-hidden="true" />
              {t(`sort.${filters.sort === "sites_desc" ? "sites" : filters.sort === "input_asc" ? "input" : filters.sort === "context_desc" ? "context" : "observed"}`)}
              <ChevronDown className="size-3 text-muted-foreground" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            {sortValues.map((value) => (
              <DropdownMenuItem
                key={value}
                data-testid={`${ids.catalogSort}-${value}`}
                onSelect={() => change({ sort: value })}
              >
                {t(`sort.${value === "sites_desc" ? "sites" : value === "input_asc" ? "input" : value === "context_desc" ? "context" : "observed"}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Button type="button" variant="outline" size="sm" className="h-8 lg:hidden" data-testid={ids.filterDrawerTrigger} onClick={() => { setDraft(filters); setOpen(true); }}>{f("drawerButton")}{active.length > 0 && <span className="font-mono">{active.length}</span>}</Button>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {active.map(([key, label]) => <Button key={key} type="button" size="sm" variant="secondary" data-testid={ids.removeFilter(key)} onClick={() => remove(key)} aria-label={f("removeFilter", { value: label })}>{label} ×</Button>)}
        {active.length > 0 && <Button type="button" size="sm" variant="ghost" data-testid={ids.clearAll} onClick={clearAllFilters}>{f("clearAll")}</Button>}
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" data-testid={ids.resultCount} className="font-mono text-xs text-muted-foreground">{f("count", { filtered: numberFormat.format(filtered.length), total: numberFormat.format(items.length) })}</p>
    </div>
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setDraft(null); }}>
      {draft && <DialogContent showCloseButton={false} className="inset-x-0 top-auto bottom-0 flex max-h-[65dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-3 overflow-hidden rounded-b-none px-5 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden">
        <DialogTitle>{f("drawerButton")}</DialogTitle><DialogDescription>{f("drawerDescription")}</DialogDescription>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-1 pb-5">
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{f("family")}</legend><div className="flex flex-wrap gap-2"><Button type="button" className="h-9" size="sm" variant={draft.family === "" ? "default" : "outline"} onClick={() => setDraft({ ...draft, family: "" })}>{t("allFamilies")}</Button>{families.map((family) => <Button key={family} type="button" className="h-9" size="sm" variant={draft.family === family ? "default" : "outline"} data-testid={ids.familyOption(family)} onClick={() => setDraft({ ...draft, family })}>{family}</Button>)}</div></fieldset>
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{f("capabilities")}</legend><div className="flex flex-wrap gap-2">{capabilities.map((capability) => <Button key={capability} type="button" className="h-9" size="sm" variant={draft.cap.includes(capability) ? "default" : "outline"} aria-pressed={draft.cap.includes(capability)} data-testid={ids.capabilityOption(capability)} onClick={() => setDraft({ ...draft, cap: draft.cap.includes(capability) ? draft.cap.filter((entry) => entry !== capability) : normalizeCapabilities([...draft.cap, capability]) })}>{d.has(`modelCapabilities.${capability}`) ? d(`modelCapabilities.${capability}`) : capability}</Button>)}</div><p className="text-xs text-muted-foreground">{f("andHint")}</p></fieldset>
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{f("price")}</legend><div className="flex flex-wrap gap-2">{priceValues.map((price) => <Button key={price || "all"} type="button" className="h-9" size="sm" variant={draft.price === price ? "default" : "outline"} aria-pressed={draft.price === price} data-testid={ids.priceOption(price || "all")} onClick={() => setDraft({ ...draft, price })}>{price ? f(`priceTiers.${price}`) : f("allPrices")}</Button>)}</div></fieldset>
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{f("context")}</legend><div className="flex flex-wrap gap-2">{contextValues.map((ctx) => <Button key={ctx || "all"} type="button" className="h-9" size="sm" variant={draft.ctx === ctx ? "default" : "outline"} aria-pressed={draft.ctx === ctx} data-testid={ids.contextOption(ctx || "all")} onClick={() => setDraft({ ...draft, ctx })}>{ctx ? f(`contexts.${ctx}`) : f("allContexts")}</Button>)}</div></fieldset>
          <Button type="button" className="h-9" variant={draft.comparable ? "default" : "outline"} aria-pressed={draft.comparable} onClick={() => setDraft({ ...draft, comparable: !draft.comparable })}>{t("comparableOnly")}</Button>
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{f("sort")}</legend><div className="flex flex-wrap gap-2">{sortValues.map((value) => <Button key={value} type="button" className="h-9" size="sm" variant={draft.sort === value ? "default" : "outline"} aria-pressed={draft.sort === value} data-testid={`${ids.catalogSort}-${value}`} onClick={() => setDraft({ ...draft, sort: value })}>{t(`sort.${value === "sites_desc" ? "sites" : value === "input_asc" ? "input" : value === "context_desc" ? "context" : "observed"}`)}</Button>)}</div></fieldset>
        </div>
        <div className="flex shrink-0 justify-between gap-2 border-t bg-surface py-3"><Button className="h-9" variant="outline" data-testid={ids.filterReset} onClick={() => setDraft({ ...filters, family: "", cap: [], price: "", ctx: "", comparable: false })}>{f("reset")}</Button><Button className="h-9" data-testid={ids.filterApply} onClick={() => { change(draft); setOpen(false); setDraft(null); }}>{f("apply", { count: preview })}</Button></div>
      </DialogContent>}
    </Dialog>
    {items.length === 0 ? <section data-testid={ids.catalogGlobalEmpty} className="rounded-lg border border-dashed p-8 text-center"><h2 className="font-semibold">{t("empty.globalTitle")}</h2><p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{t("empty.globalDesc")}</p></section>
      : filtered.length === 0 ? <section data-testid={ids.catalogFilteredEmpty} className="rounded-lg border border-dashed p-8 text-center"><h2 className="font-semibold">{t("empty.filteredTitle")}</h2><p className="mt-2 text-xs text-muted-foreground">{active.map(([, label]) => label).join(" · ")}</p><div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm"><Button type="button" variant="outline" onClick={() => { setSearchDraft({ query, value: "" }); change({ q: "", family: "", cap: [], price: "", ctx: "", comparable: false }); }}>{t("empty.clear")}</Button>{filters.price && (() => { const count = modelCatalogBrowserRules.filter(items, { ...filters, price: "" }).length; return count > 0 && <Button type="button" variant="outline" onClick={() => change({ price: "" })}>{f("emptyRemovePrice", { count })}</Button>; })()}{filters.comparable && (() => { const count = modelCatalogBrowserRules.filter(items, { ...filters, comparable: false }).length; return count > 0 && <Button type="button" variant="outline" onClick={() => change({ comparable: false })}>{f("emptyIncludeNonComparable", { count })}</Button>; })()}{filters.q && <AppLink href={{ pathname: "/", query: { q: filters.q } }} locale={locale} className="text-focus">{t("empty.searchInSites", { query: filters.q })} →</AppLink>}</div></section>
      : <div className="overflow-hidden rounded-[10px] border bg-surface"><div className="hidden grid-cols-[minmax(0,2fr)_0.7fr_1fr_1fr_0.8fr_1fr_2rem] gap-x-3 border-b bg-surface-muted/40 px-3 py-2 text-[10px] font-medium tracking-wide text-muted-foreground uppercase sm:grid"><span>{t("columns.model")}</span><span>{t("columns.sites")}</span><span>{t("columns.input")}</span><span>{t("columns.output")}</span><span>{t("columns.context")}</span><span>{f("capabilities")}</span><span><span className="sr-only">{t("offers.expand")}</span></span></div>{filtered.map((item, index) => renderRow(item, index))}</div>}
    <p className="text-[10px] text-muted-foreground">{t("keyboardHint")}</p>
  </section>;
}
