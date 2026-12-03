"use client";

import {
  ChevronDown,
  Download,
  LayoutGrid,
  ListFilter,
  SearchX,
  Table2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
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
import type { LocaleCode } from "~/i18n/locales";
import type { DirectoryViewModel } from "~/view-models/directory";
import { DirectorySearch } from "./directory-search";
import { AppLink } from "~/components/navigation/app-link";
import { SiteCards, SiteComparison } from "./directory-results";
import { categoryOptions, hubOptions } from "./filter-options";
import { JsonDownload } from "./json-download";
import { directoryTestIds as ids } from "./test-ids";

const filterKeys = ["q", "type", "hub"] as const;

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
  const home = useTranslations("PublicHome");
  const params = useSearchParams();
  const pathname = usePathname();
  const query = params.get("q") ?? "";
  const category = params.get("type") ?? "";
  const hub = params.get("hub") ?? "";
  const view = params.get("view") === "table" ? "table" : "grid";
  const active = filterKeys.flatMap((key) => {
    const value = params.get(key);
    if (!value) return [];
    const label =
      key === "type" && categoryOptions.some((option) => option === value)
        ? t(`categories.${value}`)
        : key === "hub" && hubOptions.some((option) => option === value)
          ? t(`hub.${value}`)
          : value;
    return [{ key, label }];
  });
  const keyword = query.trim().toLowerCase();
  const sites = model.sites.filter(
    (site) =>
      (!keyword || site.searchText.includes(keyword)) &&
      (!category || site.category === category) &&
      (!hub || site.hubSupport === hub),
  );
  const modelSearchHit = Boolean(keyword) && model.sites.some((site) => site.searchText.includes(keyword) && site.modelCount > 0);

  function navigate(
    updates: Partial<Record<(typeof filterKeys)[number] | "view", string>>,
  ) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (next.toString() !== params.toString()) {
      window.history.pushState(
        null,
        "",
        `${pathname}${next.size ? `?${next}` : ""}`,
      );
    }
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
            ? navigate({ q: "", type: "", hub: "" })
            : window.location.reload()
        }
      >
        {t(model.sites.length ? "clear" : "refresh")}
      </Button>
      {modelSearchHit && (
        <AppLink
          href={{ pathname: "/models", query: { q: query.trim() } }}
          locale={locale}
          data-testid={ids.modelSearch}
          className="inline-flex text-sm font-medium text-brand hover:underline"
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
        <DirectorySearch query={query} onSearch={(q) => navigate({ q })} />
      </section>
      <section
        aria-label={t("resultsLabel")}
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
            <div className="flex flex-wrap items-center gap-2">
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
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 sm:gap-x-3">
              <p
                role="status"
                className="basis-full font-mono text-xs text-muted-foreground tabular-nums sm:basis-auto"
              >
                {t("count", { count: sites.length })}
              </p>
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
                  onClick={() => navigate({ [key]: "" })}
                >
                  <span className="truncate">{label}</span>
                  <X
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Button>
              ))}
            </div>
          )}
          {(["grid", "table"] as const).map((mode) => (
            <TabsContent key={mode} value={mode} className="mt-5 min-w-0">
              {view === mode && (
                <div
                  key={JSON.stringify([query, category, hub])}
                  className="directory-reveal"
                >
                  {sites.length === 0 ? (
                    empty
                  ) : mode === "grid" ? (
                    <SiteCards
                      sites={sites}
                      locale={locale}
                      importActions={importActions}
                    />
                  ) : (
                    <SiteComparison
                      sites={sites}
                      locale={locale}
                      importActions={importActions}
                    />
                  )}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </section>
    </>
  );
}
