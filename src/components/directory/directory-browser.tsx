"use client";

import {
  ChevronDown,
  Columns3,
  Download,
  LayoutGrid,
  ListFilter,
  SearchX,
  Table2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import type { LocaleCode } from "~/i18n/locales";
import type { DirectoryViewModel } from "~/view-models/directory";
import { siteFilterQuery, normalizeCapabilities, type SiteDirectoryFilters } from "~/contracts/public/directory-filters";
import {
  MAX_COMPARISON_SITES,
  readSiteSelectionQuery,
  writeSiteSelectionQuery,
} from "~/contracts/public/site-comparison";
import { filterDirectorySites, sortDirectorySites } from "~/domain/directory/model-pricing";
import { DirectorySearch } from "./directory-search";
import { AppLink } from "~/components/navigation/app-link";
import { SiteCards, SiteComparison } from "./directory-results";
import { CompareInstruction, CompareTray } from "./compare-selection";
import { categoryOptions, hubOptions } from "./filter-options";
import { JsonDownload } from "./json-download";
import { directoryTestIds as ids } from "./test-ids";
import { directoryCompareTestIds as compareIds } from "~/components/compare/test-ids";

function DirectoryFilter({
  filter,
  label,
  value,
  options,
  onChange,
}: {
  filter: "type" | "hub";
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          data-testid={filter === "type" ? ids.category : ids.hub}
        >
          {label}
          <ChevronDown
            className="size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              data-testid={ids.filterOption(filter, option.value)}
              value={option.value}
            >
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DirectoryBrowser({
  model,
  locale,
  importActions,
}: {
  model: DirectoryViewModel;
  locale: LocaleCode;
  importActions?: Record<string, ReactNode>;
}) {
  const t = useTranslations("Directory");
  const compare = useTranslations("Directory.compare");
  const home = useTranslations("PublicHome");
  const params = useSearchParams();
  const pathname = usePathname();
  const filters = useMemo(() => siteFilterQuery.read(new URLSearchParams(params.toString())), [params]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draft, setDraft] = useState<SiteDirectoryFilters | null>(null);
  const [searchResetKey, setSearchResetKey] = useState(0);
  const query = filters.q;
  const category = filters.type;
  const hub = filters.hub;
  const view = filters.view;
  const facets = useMemo(() => filterDirectorySites(model.sites, filters), [filters, model.sites]);
  const sites = sortDirectorySites(facets, filters.sort);
  const selection = useMemo(
    () =>
      readSiteSelectionQuery(
        new URLSearchParams(params.toString()),
        (slug) => model.sites.some((site) => site.slug === slug),
      ),
    [params, model.sites],
  );
  const selectedSlugs = selection.slugs;
  const selectedSites = selectedSlugs.flatMap(
    (slug) => model.sites.find((site) => site.slug === slug) ?? [],
  );
  const hiddenSelectedCount = selectedSites.filter(
    (site) => !facets.some((entry) => entry.slug === site.slug),
  ).length;
  const active = [
    filters.q && { key: "q", label: filters.q },
    filters.type && { key: "type", label: t(`categories.${filters.type}`) },
    filters.hub && { key: "hub", label: t(`hub.${filters.hub}`) },
    filters.price && { key: "price", label: t(`phase3.priceTiers.${filters.price}`) },
    ...filters.cap.map((cap, index) => ({ key: `cap:${index}`, label: t.has(`modelCapabilities.${cap}`) ? t(`modelCapabilities.${cap}`) : cap })),
  ].filter(Boolean) as { key: string; label: string }[];
  useEffect(() => {
    const current = new URLSearchParams(window.location.search);
    const canonical = siteFilterQuery.write(current, filters).toString();
    if (canonical !== current.toString()) {
      const url = `${pathname}${canonical ? `?${canonical}` : ""}`;
      window.history.replaceState(null, "", url);
    }
  }, [filters, pathname]);
  const modelSearchHit = sites.length === 0 && Boolean(query.trim());
  const withoutPriceCount = filters.price ? filterDirectorySites(model.sites, { ...filters, price: "" }).length : 0;

  function navigate(
    updates: Partial<Record<"q" | "type" | "hub" | "price" | "cap" | "sort" | "view", string>>,
    replace = false,
  ) {
    const patch = { ...updates } as Record<string, string>;
    const nextFilters = { ...filters, ...patch } as SiteDirectoryFilters;
    if (updates.cap !== undefined) nextFilters.cap = updates.cap ? normalizeCapabilities(updates.cap.split(",")) : [];
    const next = siteFilterQuery.write(new URLSearchParams(params.toString()), nextFilters);
    if (next.toString() !== params.toString()) {
      window.history[replace ? "replaceState" : "pushState"](
        null,
        "",
        `${pathname}${next.size ? `?${next}` : ""}`,
      );
    }
  }

  function applySelection(nextSlugs: string[], selecting: boolean, replace = false) {
    const next = writeSiteSelectionQuery(
      new URLSearchParams(params.toString()),
      { slugs: nextSlugs, selecting },
    );
    const search = next.toString().replace(/%2C/g, ",");
    const url = `${pathname}${next.size ? `?${search}` : ""}`;
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
  }

  function toggleSelectionMode() {
    applySelection([], !selection.selecting);
  }

  function toggleSelection(slug: string) {
    if (selectedSlugs.includes(slug)) {
      applySelection(
        selectedSlugs.filter((entry) => entry !== slug),
        true,
      );
      return;
    }
    if (selectedSlugs.length >= MAX_COMPARISON_SITES) return;
    applySelection([...selectedSlugs, slug], true);
  }

  function clearSelection() {
    applySelection([], true);
  }

  function cancelSelection() {
    applySelection([], false);
  }

  function showSelected() {
    navigate({ q: "", type: "", hub: "", price: "", cap: "" });
  }

  function clearAllFilters() {
    setSearchResetKey((key) => key + 1);
    navigate({ q: "", type: "", hub: "", price: "", cap: "", sort: "" });
  }

  function removeFilter(key: string) {
    if (key.startsWith("cap:")) navigate({ cap: filters.cap.filter((_, index) => index !== Number(key.slice(4))).join(",") });
    else navigate({ [key]: "" });
    window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLButtonElement>(`[data-testid="${ids.clearAll}"]`) ?? document.querySelector<HTMLInputElement>(`[data-testid="${ids.search}"]`);
      target?.focus();
    });
  }

  const empty = (
    <div
      data-testid={ids.empty}
      className="rounded-[10px] border border-dashed bg-surface px-5 py-12 text-center sm:py-16"
    >
      <div className="mx-auto mb-4 grid size-10 place-items-center rounded-lg border bg-surface-muted text-muted-foreground">
        <SearchX className="size-4" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-semibold tracking-tight">
        {t(model.sites.length ? "emptyTitle" : "initializingTitle")}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        {t(model.sites.length ? "emptyDescription" : "initializingDescription")}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
      <Button
        variant="outline"
        data-testid={model.sites.length ? ids.clear : ids.retry}
        onClick={() =>
          model.sites.length
            ? clearAllFilters()
            : window.location.reload()
        }
      >
        {t(model.sites.length ? "clear" : "refresh")}
      </Button>
      {withoutPriceCount > 0 && (
        <Button type="button" variant="outline" onClick={() => navigate({ price: "" })}>{t("phase3.emptyRemovePrice", { count: withoutPriceCount })}</Button>
      )}
      {modelSearchHit && (
        <AppLink
          href={{ pathname: "/models", query: { q: query.trim() } }}
          locale={locale}
          data-testid={ids.modelSearch}
          className="inline-flex text-sm font-medium text-focus hover:underline"
        >
          {t("searchModels", { query: query.trim() })} →
        </AppLink>
      )}
      </div>
    </div>
  );

  return (
    <>
      <section className="directory-hero isolate px-4 pt-11 pb-10 text-center sm:px-6 sm:pt-16 sm:pb-14">
        <Badge
          variant="outline"
          className="h-6 gap-2 rounded-full bg-surface/80 px-2.5 text-[11px] text-muted-foreground shadow-xs"
        >
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-success"
          />
          {home("eyebrow")}
        </Badge>
        <h1 className="mx-auto mt-4 max-w-4xl text-[clamp(2.1rem,5.6vw,3.6rem)] leading-[1.09] font-semibold tracking-[-0.055em] text-balance">
          {home("title")}
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-sm leading-6 text-pretty text-muted-foreground sm:text-base">
          {home("description")}
        </p>
        <DirectorySearch key={searchResetKey} query={query} onSearch={(q, replace) => navigate({ q }, replace)} />
      </section>
      <section
        aria-label={t("phase3.region")}
        className="mx-auto w-full max-w-[76rem] px-4 pb-14 sm:px-6"
      >
        <Tabs
          className="gap-0"
          value={view}
          onValueChange={(value) =>
            navigate({ view: value === "table" ? value : "" })
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-y py-3.5">
            <div className="hidden flex-wrap items-center gap-2 md:flex">
              <ListFilter
                aria-hidden="true"
                className="mr-0.5 size-4 text-muted-foreground"
              />
              <DirectoryFilter
                filter="type"
                label={t("allCategories")}
                value={category}
                options={[
                  { value: "", label: t("allCategories") },
                  ...categoryOptions.map((value) => ({
                    value,
                    label: t(`categories.${value}`),
                  })),
                ]}
                onChange={(type) => navigate({ type })}
              />
              <DirectoryFilter
                filter="hub"
                label={t("allCompatibility")}
                value={hub}
                options={[
                  { value: "", label: t("allCompatibility") },
                  ...hubOptions.map((value) => ({
                    value,
                    label: t(`hub.${value}`),
                  })),
                ]}
                onChange={(hub) => navigate({ hub })}
              />
              <label className="sr-only" htmlFor="directory-price-select">{t("phase3.price")}</label>
              <select id="directory-price-select" data-testid={ids.price} aria-label={t("phase3.price")} value={filters.price} onChange={(event) => navigate({ price: event.target.value })} className="h-9 rounded-md border bg-surface px-2 text-xs text-foreground">
                <option value="">{t("phase3.allPrices")}</option>
                {(["free", "budget", "standard", "premium"] as const).map((tier) => <option key={tier} value={tier}>{t(`phase3.priceTiers.${tier}`)}</option>)}
              </select>
              <fieldset className="flex flex-wrap items-center gap-1.5" aria-label={t("phase3.capabilities")}>
                {normalizeCapabilities(model.sites.flatMap((site) => site.capabilities)).map((cap) => <Button key={cap} type="button" size="sm" variant={filters.cap.includes(cap) ? "default" : "outline"} aria-pressed={filters.cap.includes(cap)} data-testid={ids.filterOptionFor("cap", cap)} onClick={() => navigate({ cap: filters.cap.includes(cap) ? filters.cap.filter((value) => value !== cap).join(",") : normalizeCapabilities([...filters.cap, cap]).join(",") })}>{t.has(`modelCapabilities.${cap}`) ? t(`modelCapabilities.${cap}`) : cap}</Button>)}
              </fieldset>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 sm:gap-x-3">
              <label className="flex h-9 items-center gap-2 rounded-md border bg-surface px-2 text-xs"><span className="sr-only">{t("phase3.sort")}</span><select data-testid={ids.sort} aria-label={t("phase3.sort")} className="bg-surface text-foreground" value={filters.sort} onChange={(event) => navigate({ sort: event.target.value })}>{(["recommended", "updated_desc", "price_asc", "models_desc", "hub_desc"] as const).map((sort) => <option key={sort} value={sort}>{t(`phase3.sorts.${sort}`)}</option>)}</select></label>
              <Button type="button" variant="outline" className="md:hidden" data-testid={ids.drawerTrigger} onClick={() => { setDraft(filters); setDrawerOpen(true); }}>{t("phase3.filters")}{active.length > 0 && <span className="font-mono">{active.length}</span>}</Button>
              <p
                role="status"
                data-testid={ids.resultCount}
                className="basis-full font-mono text-xs text-muted-foreground tabular-nums sm:basis-auto"
              >
                {t("count", { count: sites.length })}
              </p>
              <Button
                type="button"
                size="sm"
                variant={selection.selecting ? "default" : "outline"}
                aria-pressed={selection.selecting}
                data-testid={compareIds.toggle}
                onClick={toggleSelectionMode}
              >
                <Columns3 className="size-3.5" aria-hidden="true" />
                {selection.selecting
                  ? compare("toggleActive", { count: selectedSlugs.length })
                  : compare("toggle")}
              </Button>
              <TabsList
                aria-label={t("view.label")}
                className="border group-data-horizontal/tabs:h-9"
              >
                <TabsTrigger
                  value="grid"
                  data-testid={ids.view("grid")}
                  className="px-2.5 text-xs"
                >
                  <LayoutGrid className="size-3.5" aria-hidden="true" />
                  {t("view.grid")}
                </TabsTrigger>
                <TabsTrigger
                  value="table"
                  data-testid={ids.view("table")}
                  className="px-2.5 text-xs"
                >
                  <Table2 className="size-3.5" aria-hidden="true" />
                  {t("view.table")}
                </TabsTrigger>
              </TabsList>
              <JsonDownload
                testId={ids.export}
                json={model.exportJson}
                filename="ai-api-directory.json"
              >
                <Download className="size-3.5" aria-hidden="true" />
                {t("exportDirectory")}
              </JsonDownload>
            </div>
          </div>
          {selection.selecting && (
            <CompareInstruction onCancel={cancelSelection} />
          )}
          {active.length > 0 && model.sites.length > 0 && (
            <div
              aria-label={t("activeFilters")}
              className="directory-reveal mt-4 flex flex-wrap items-center gap-2"
            >
              {active.map(({ key, label }) => (
                <Button
                  key={key}
                  variant="secondary"
                  size="sm"
                  className="max-w-full rounded-full border bg-surface-muted/60"
                  data-testid={ids.removeFilter(key)}
                  aria-label={t("removeFilter", { value: label })}
                  onClick={() => removeFilter(key)}
                >
                  <span className="truncate">{label}</span>
                  <X
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Button>
              ))}
                <Button type="button" variant="ghost" size="sm" data-testid={ids.clearAll} onClick={clearAllFilters}>{t("phase3.clearAll")}</Button>
            </div>
          )}
          {(["grid", "table"] as const).map((mode) => (
            <TabsContent key={mode} value={mode} className="mt-5 min-w-0">
              {view === mode && (
                <div
                  key={JSON.stringify(filters)}
                  className={`directory-reveal${selection.selecting ? " pb-28" : ""}`}
                >
                  {sites.length === 0 ? (
                    empty
                  ) : mode === "grid" ? (
                    <SiteCards
                      sites={sites}
                      locale={locale}
                      importActions={importActions}
                      selection={
                        selection.selecting
                          ? {
                              selected: selectedSlugs,
                              disabled: selectedSlugs.length >= MAX_COMPARISON_SITES,
                              describedBy: compareIds.maxHint,
                              onToggle: toggleSelection,
                            }
                          : undefined
                      }
                    />
                  ) : (
                    <SiteComparison
                      sites={sites}
                      locale={locale}
                      importActions={importActions}
                      selection={
                        selection.selecting
                          ? {
                              selected: selectedSlugs,
                              disabled: selectedSlugs.length >= MAX_COMPARISON_SITES,
                              describedBy: compareIds.maxHint,
                              onToggle: toggleSelection,
                            }
                          : undefined
                      }
                    />
                  )}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>
        {selection.selecting && (
          <CompareTray
            selected={selectedSites}
            hiddenCount={hiddenSelectedCount}
            locale={locale}
            onRemove={(slug) =>
              applySelection(
                selectedSlugs.filter((entry) => entry !== slug),
                true,
              )
            }
            onClear={clearSelection}
            onCancel={cancelSelection}
            onShowSelected={showSelected}
          />
        )}
      </section>
      <Dialog open={drawerOpen} onOpenChange={(open) => { setDrawerOpen(open); if (!open) setDraft(null); }}>
        {draft && <DialogContent showCloseButton={false} className="inset-x-0 top-auto bottom-0 flex max-h-[65dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-3 overflow-hidden rounded-b-none px-5 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden">
          <DialogTitle>{t("phase3.filters")}</DialogTitle><DialogDescription>{t("phase3.drawerDescription")}</DialogDescription>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-1">
          <label className="grid gap-2 text-xs font-medium">{t("phase3.sort")}<select aria-label={t("phase3.sort")} data-testid="directory-drawer-sort" value={draft.sort} onChange={(event) => setDraft({ ...draft, sort: event.target.value as SiteDirectoryFilters["sort"] })} className="h-9 rounded-md border bg-surface px-2 text-sm text-foreground">{(["recommended", "updated_desc", "price_asc", "models_desc", "hub_desc"] as const).map((sort) => <option key={sort} value={sort}>{t(`phase3.sorts.${sort}`)}</option>)}</select></label>
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{t("category")}</legend><div className="flex flex-wrap gap-2">{[["", t("allCategories")], ...categoryOptions.map((value) => [value, t(`categories.${value}`)])].map(([value, label]) => <Button key={value || "all"} type="button" className="h-9" size="sm" variant={draft.type === value ? "default" : "outline"} aria-pressed={draft.type === value} data-testid={ids.filterOptionFor("type", value || "all")} onClick={() => setDraft({ ...draft, type: value })}>{label}</Button>)}</div></fieldset>
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{t("compatibility")}</legend><div className="flex flex-wrap gap-2">{[["", t("allCompatibility")], ...hubOptions.map((value) => [value, t(`hub.${value}`)])].map(([value, label]) => <Button key={value || "all"} type="button" className="h-9" size="sm" variant={draft.hub === value ? "default" : "outline"} aria-pressed={draft.hub === value} data-testid={ids.filterOptionFor("hub", value || "all")} onClick={() => setDraft({ ...draft, hub: value })}>{label}</Button>)}</div></fieldset>
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{t("phase3.price")}</legend><div className="flex flex-wrap gap-2">{[["", t("phase3.allPrices")], ...(["free", "budget", "standard", "premium"] as const).map((value) => [value, t(`phase3.priceTiers.${value}`)])].map(([value, label]) => <Button key={value || "all"} type="button" className="h-9" size="sm" variant={draft.price === value ? "default" : "outline"} aria-pressed={draft.price === value} data-testid={ids.filterOptionFor("price", value || "all")} onClick={() => setDraft({ ...draft, price: value as SiteDirectoryFilters["price"] })}>{label}</Button>)}</div></fieldset>
          <fieldset className="grid gap-2"><legend className="text-xs font-medium">{t("phase3.capabilities")}</legend><p className="text-xs text-muted-foreground">{t("phase3.capHint")}</p><div className="flex flex-wrap gap-2">{normalizeCapabilities(model.sites.flatMap((site) => site.capabilities)).map((cap) => <Button key={cap} type="button" className="h-9" size="sm" variant={draft.cap.includes(cap) ? "default" : "outline"} aria-pressed={draft.cap.includes(cap)} data-testid={ids.filterOptionFor("cap", cap)} onClick={() => setDraft({ ...draft, cap: draft.cap.includes(cap) ? draft.cap.filter((value) => value !== cap) : normalizeCapabilities([...draft.cap, cap]) })}>{t.has(`modelCapabilities.${cap}`) ? t(`modelCapabilities.${cap}`) : cap}</Button>)}</div></fieldset>
          </div>
          <div className="flex shrink-0 justify-between gap-2 border-t bg-surface py-3"><Button type="button" variant="outline" data-testid={ids.filterReset} onClick={() => setDraft({ ...draft, type: "", hub: "", price: "", cap: [] })}>{t("phase3.reset")}</Button><Button type="button" data-testid={ids.filterApply} onClick={() => { navigate({ type: draft.type, hub: draft.hub, price: draft.price, cap: draft.cap.join(","), sort: draft.sort }); setDrawerOpen(false); setDraft(null); }}>{t("phase3.apply", { count: filterDirectorySites(model.sites, draft).length })}</Button></div>
        </DialogContent>}
      </Dialog>
    </>
  );
}
