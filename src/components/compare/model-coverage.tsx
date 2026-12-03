"use client";

import { ChevronDown, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { BrandMark } from "~/components/directory/brand-mark";
import { Button } from "~/components/ui/button";
import { writeSiteComparisonQuery } from "~/contracts/public/site-comparison";
import type { LocaleCode } from "~/i18n/locales";
import type {
  ModelCoverageCellViewModel,
  SiteComparisonViewModel,
} from "~/view-models/site-comparison";
import { compareTestIds as ids } from "./test-ids";

function filterQuery(
  view: SiteComparisonViewModel,
  models: "all" | "shared",
) {
  return Object.fromEntries(
    writeSiteComparisonQuery(new URLSearchParams(), {
      slugs: view.sites.map((site) => site.slug),
      differencesOnly: view.notices.differencesOnly,
      models,
    }).entries(),
  );
}

function CoverageCell({
  cell,
  siteName,
  slug,
  modelKey,
  compact,
}: {
  cell: ModelCoverageCellViewModel;
  siteName: string;
  slug: string;
  modelKey: string;
  compact?: boolean;
}) {
  const t = useTranslations("SiteCompare");
  if (!cell.offered) {
    return (
      <span
        data-testid={ids.coverageCell(slug, modelKey)}
        className="text-sm text-muted-foreground"
      >
        —
        <span className="sr-only">
          {siteName} {cell.notOfferedLabel}
        </span>
      </span>
    );
  }
  const warning = cell.tone === "warning" || cell.freshness === "aging" || cell.freshness === "outdated";
  const unit = cell.unitLabel;
  return (
    <div
      data-testid={ids.coverageCell(slug, modelKey)}
      className="min-w-0 text-xs leading-5"
    >
      <div className={warning ? "text-warning" : "text-foreground"}>
        <span className="flex flex-wrap items-baseline gap-x-1 whitespace-nowrap">
          <span className="font-mono tabular-nums">{cell.primary}</span>
          {unit && (
            <span className="text-[10px] font-normal text-muted-foreground">
              {unit}
            </span>
          )}
        </span>
        {cell.secondary && (
          <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1 whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums">
            <span>{cell.secondary}</span>
            {unit && (
              <span className="text-[10px] font-normal text-muted-foreground">
                {unit}
              </span>
            )}
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {cell.lowest && (
          <span
            className={`text-[10px] font-medium ${
              cell.lowest === "lowestStale" ? "text-warning" : "text-success"
            }`}
          >
            {t(`value.${cell.lowest}`)}
          </span>
        )}
        {cell.freshness === "outdated" && (
          <span className="text-[10px] text-warning">
            {t("value.outdated")}
          </span>
        )}
        {cell.freshness === "aging" && (
          <span className="text-[10px] text-warning">{t("value.aging")}</span>
        )}
        {!compact && (cell.routeCount ?? 0) > 1 && (
          <span className="text-[10px] text-muted-foreground">
            {t("value.routeCount", { count: cell.routeCount ?? 0 })}
          </span>
        )}
      </div>
    </div>
  );
}

export function ModelCoverage({
  view,
  locale,
}: {
  view: SiteComparisonViewModel;
  locale: LocaleCode;
}) {
  const t = useTranslations("SiteCompare");
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const { coverage } = view;
  const needle = query.trim().toLowerCase();
  const rows = needle
    ? coverage.rows.filter((row) =>
        `${row.displayName} ${row.modelKey} ${row.family}`
          .toLowerCase()
          .includes(needle),
      )
    : coverage.rows;
  const visible = expanded ? rows : rows.slice(0, coverage.initialCount);
  const remaining = rows.length - visible.length;
  const searchActive = needle.length > 0;
  const allHref = {
    pathname: "/compare" as const,
    query: filterQuery(view, "all"),
  };
  const sharedHref = {
    pathname: "/compare" as const,
    query: filterQuery(view, "shared"),
  };
  const total = view.sites.length;
  return (
    <section
      data-testid={ids.coverageSection}
      aria-labelledby="compare-coverage-heading"
      className="min-w-0"
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2
            id="compare-coverage-heading"
            className="text-base font-semibold tracking-tight"
          >
            {t("section.coverage")}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("coverage.summary", {
              models: coverage.totalModels,
              shared: coverage.sharedModels,
              unique: coverage.uniqueModels,
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              data-testid={ids.coverageSearch}
              placeholder={t("coverage.searchPlaceholder")}
              aria-label={t("coverage.searchPlaceholder")}
              className="h-8 w-44 rounded-md border bg-surface py-1 pr-2 pl-8 text-xs"
            />
          </label>
          <div
            role="group"
            aria-label={t("coverage.scope")}
            className="inline-flex items-center gap-0.5 rounded-md border bg-surface-muted p-0.5"
          >
            <AppLink
              href={allHref}
              locale={locale}
              data-testid={ids.coverageAll}
              aria-current={coverage.filter === "all" ? "page" : undefined}
              className={`rounded px-2 py-1 text-xs ${
                coverage.filter === "all"
                  ? "bg-surface font-semibold text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t("coverage.all", { count: coverage.totalModels })}
            </AppLink>
            <AppLink
              href={sharedHref}
              locale={locale}
              data-testid={ids.coverageShared}
              aria-current={coverage.filter === "shared" ? "page" : undefined}
              className={`rounded px-2 py-1 text-xs ${
                coverage.filter === "shared"
                  ? "bg-surface font-semibold text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t("coverage.shared", { count: coverage.sharedModels })}
            </AppLink>
          </div>
        </div>
      </div>
      {view.notices.sitesWithoutModels.length > 0 && (
        <ul className="mb-3 space-y-0.5">
          {view.notices.sitesWithoutModels.map((name) => (
            <li key={name} className="text-xs text-warning">
              {t("coverage.siteNoModels", { name })}
            </li>
          ))}
        </ul>
      )}
      {coverage.totalModels === 0 ? (
        <div
          data-testid={ids.empty}
          className="rounded-[10px] border border-dashed bg-surface px-5 py-10 text-center"
        >
          <h3 className="text-sm font-semibold">{t("coverage.emptyTitle")}</h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-5 text-muted-foreground">
            {t("coverage.emptyDesc")}
          </p>
          <AppLink
            href="/models"
            locale={locale}
            className="mt-3 inline-flex text-xs font-medium text-focus hover:underline"
          >
            {t("coverage.browseModels")} →
          </AppLink>
        </div>
      ) : rows.length === 0 ? (
        searchActive ? (
          <div className="rounded-[10px] border border-dashed bg-surface px-5 py-10 text-center">
            <h3 className="text-sm font-semibold">
              {t("coverage.noMatchTitle")}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-5 text-muted-foreground">
              {t("coverage.noMatchDesc")}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => setQuery("")}
            >
              {t("coverage.clearSearch")}
            </Button>
          </div>
        ) : (
          <div className="rounded-[10px] border border-dashed bg-surface px-5 py-10 text-center">
            <h3 className="text-sm font-semibold">
              {t("coverage.sharedEmptyTitle")}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-5 text-muted-foreground">
              {t("coverage.sharedEmptyDesc")}
            </p>
            <AppLink
              href={allHref}
              locale={locale}
              className="mt-3 inline-flex text-xs font-medium text-focus hover:underline"
            >
              {t("coverage.showAll", { count: coverage.totalModels })} →
            </AppLink>
          </div>
        )
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-[10px] border bg-surface shadow-xs md:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <caption className="sr-only">
                {t("section.coverage")} ·{" "}
                {t("coverage.summary", {
                  models: coverage.totalModels,
                  shared: coverage.sharedModels,
                  unique: coverage.uniqueModels,
                })}
              </caption>
              <colgroup>
                <col className="w-[16rem]" />
                <col className="w-[5.5rem]" />
                {view.sites.map((site) => (
                  <col key={site.slug} />
                ))}
              </colgroup>
              <thead className="border-b bg-surface-muted/50">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left text-xs font-medium">
                    {t("coverage.model")}
                  </th>
                  <th scope="col" className="px-2 py-2 text-left text-xs font-medium">
                    {t("coverage.coverageLabel")}
                  </th>
                  {view.sites.map((site) => (
                    <th
                      key={site.slug}
                      scope="col"
                      className="px-3 py-2 text-left text-xs font-medium"
                    >
                      <span className="block truncate">{site.name}</span>
                      {!site.hasModels && (
                        <span className="mt-0.5 block text-[10px] font-normal text-warning">
                          {t("value.noModels")}
                        </span>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr
                    key={row.modelKey}
                    data-testid={ids.coverageRow}
                    className="border-b last:border-b-0"
                  >
                    <th scope="row" className="px-3 py-2.5 text-left font-normal">
                      <AppLink
                        href={{
                          pathname: "/models/[modelKey]",
                          params: { modelKey: row.modelKey },
                        }}
                        locale={locale}
                        className="text-sm font-medium hover:text-brand"
                      >
                        {row.displayName}
                      </AppLink>
                      <span className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
                        {row.modelKey} · {row.family}
                      </span>
                    </th>
                    <td className="px-2 py-2.5 align-top font-mono text-xs text-muted-foreground tabular-nums">
                      {t("coverage.coveredCompact", {
                        covered: row.coveredSiteCount,
                        total,
                      })}
                    </td>
                    {row.cells.map((cell, index) => (
                      <td
                        key={`${row.modelKey}-${view.sites[index]?.slug ?? index}`}
                        className="px-3 py-2.5 align-top"
                      >
                        <CoverageCell
                          cell={cell}
                          siteName={view.sites[index]?.name ?? ""}
                          slug={view.sites[index]?.slug ?? ""}
                          modelKey={row.modelKey}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y border-y md:hidden">
            {visible.map((row) => (
              <li key={row.modelKey} data-testid={ids.coverageRow} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <AppLink
                    href={{
                      pathname: "/models/[modelKey]",
                      params: { modelKey: row.modelKey },
                    }}
                    locale={locale}
                    className="text-sm font-medium hover:text-brand"
                  >
                    {row.displayName}
                  </AppLink>
                  <span className="text-[11px] text-muted-foreground">
                    {t("coverage.covered", {
                      covered: row.coveredSiteCount,
                      total,
                    })}
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                  {row.modelKey} · {row.family}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {row.cells.flatMap((cell, index) =>
                    cell.offered
                      ? [
                          <li
                            key={`${row.modelKey}-${view.sites[index]?.slug ?? index}`}
                            className="flex items-start gap-2"
                          >
                            <BrandMark
                              slug={view.sites[index]?.slug ?? ""}
                              name={view.sites[index]?.name ?? ""}
                              className="mt-0.5 size-5 rounded text-[8px]"
                            />
                            <div className="min-w-0">
                              <span className="text-[10px] text-muted-foreground">
                                {view.sites[index]?.name}
                              </span>
                              <CoverageCell
                                cell={cell}
                                siteName={view.sites[index]?.name ?? ""}
                                slug={view.sites[index]?.slug ?? ""}
                                modelKey={row.modelKey}
                              />
                            </div>
                          </li>,
                        ]
                      : [],
                  )}
                </ul>
              </li>
            ))}
          </ul>
          {remaining > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid={ids.coverageShowMore}
                onClick={() => setExpanded(true)}
              >
                <ChevronDown className="size-3.5" aria-hidden="true" />
                {t("coverage.showMore", { count: remaining })}
              </Button>
              <p className="text-[11px] text-muted-foreground">
                {t("coverage.capNote", { count: coverage.initialCount })}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
