"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { BrandMark } from "~/components/directory/brand-mark";
import { Button } from "~/components/ui/button";
import {
  MAX_COMPARISON_SITES,
  writeSiteComparisonQuery,
} from "~/contracts/public/site-comparison";
import type { LocaleCode } from "~/i18n/locales";
import type { SiteComparisonContext } from "~/view-models/site-comparison";
import { Breadcrumb } from "./site-comparison";
import { compareTestIds as ids } from "./test-ids";

function hrefFor(
  slugs: string[],
  differencesOnly: boolean,
  models: "all" | "shared",
) {
  return {
    pathname: "/compare" as const,
    query: Object.fromEntries(
      writeSiteComparisonQuery(new URLSearchParams(), {
        slugs,
        differencesOnly,
        models,
      }).entries(),
    ),
  };
}

export function SiteComparisonPicker({
  context,
  locale,
}: {
  context: SiteComparisonContext;
  locale: LocaleCode;
}) {
  const t = useTranslations("SiteCompare");
  const { query, choices, publishedCount } = context;
  const [selected, setSelected] = useState(query.slugs);
  const [filters, setFilters] = useState({
    differencesOnly: query.differencesOnly,
    models: query.models,
  });
  const [showQueryWarnings, setShowQueryWarnings] = useState(true);

  useEffect(() => {
    const canonical = writeSiteComparisonQuery(new URLSearchParams(), {
      slugs: query.slugs,
      differencesOnly: query.differencesOnly,
      models: query.models,
    }).toString().replace(/%2C/g, ",");
    if (window.location.search.replace(/^\?/, "") !== canonical) {
      History.prototype.replaceState.call(
        window.history,
        window.history.state,
        "",
        `${window.location.pathname}${canonical ? `?${canonical}` : ""}`,
      );
    }
  }, [query.differencesOnly, query.models, query.slugs]);

  useEffect(() => {
    function restoreFromHistory() {
      setShowQueryWarnings(false);
      const params = new URLSearchParams(window.location.search);
      setSelected((params.get("sites") ?? "").split(",").filter(Boolean));
      setFilters({
        differencesOnly: params.get("diff") === "1",
        models: params.get("models") === "shared" ? "shared" : "all",
      });
    }
    window.addEventListener("popstate", restoreFromHistory);
    return () => window.removeEventListener("popstate", restoreFromHistory);
  }, []);

  useEffect(() => {
    let focusTarget: string | null = null;
    try {
      focusTarget = window.sessionStorage.getItem("site-compare-focus");
      if (focusTarget) window.sessionStorage.removeItem("site-compare-focus");
    } catch {
      focusTarget = null;
    }
    if (focusTarget) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`[data-testid="${focusTarget}"]`)?.focus(),
      );
    }
  }, [query]);

  function toggle(slug: string) {
    setShowQueryWarnings(false);
    const next = selected.includes(slug)
      ? selected.filter((entry) => entry !== slug)
      : selected.length >= MAX_COMPARISON_SITES
        ? selected
        : [...selected, slug];
    setSelected(next);
    const params = writeSiteComparisonQuery(new URLSearchParams(), {
      slugs: next,
      ...filters,
    });
    const search = params.toString().replace(/%2C/g, ",");
    window.history.pushState(
      null,
      "",
      `${window.location.pathname}${search ? `?${search}` : ""}`,
    );
  }

  function clear() {
    setShowQueryWarnings(false);
    setSelected([]);
    setFilters({ differencesOnly: false, models: "all" });
    window.history.pushState(null, "", window.location.pathname);
  }

  return (
    <main
      data-testid={ids.picker}
      className="mx-auto w-full max-w-[76rem] px-4 pt-6 pb-16 sm:px-6 sm:pt-8"
    >
      <Breadcrumb locale={locale} />
      <header>
        <h1 className="text-3xl leading-none font-semibold tracking-[-0.045em] sm:text-4xl">
          {publishedCount === 0
            ? t("initializing")
            : selected.length === 1
              ? t("oneSelected")
              : t("emptyTitle")}
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          {t("emptyDesc")}
        </p>
        {showQueryWarnings && (query.truncatedCount > 0 || query.ignoredCount > 0) && (
          <ul className="mt-4 space-y-1.5" aria-live="polite">
            {query.truncatedCount > 0 && (
              <li
                data-testid={ids.notice}
                className="rounded-md border bg-surface-muted/40 px-3 py-2 text-xs text-muted-foreground"
              >
                {t("maxNotice", {
                  max: MAX_COMPARISON_SITES,
                  count: query.truncatedCount,
                })}
              </li>
            )}
            {query.ignoredCount > 0 && (
              <li
                data-testid={ids.notice}
                className="rounded-md border bg-surface-muted/40 px-3 py-2 text-xs text-muted-foreground"
              >
                {t("missingNotice", { count: query.ignoredCount })}
              </li>
            )}
          </ul>
        )}
      </header>
      {publishedCount === 0 ? (
        <div
          data-testid={ids.empty}
          className="mt-8 rounded-[10px] border border-dashed bg-surface px-5 py-12 text-center"
        >
          <p className="text-sm text-muted-foreground">{t("browseDirectory")}</p>
          <AppLink
            href="/"
            locale={locale}
            className="mt-3 inline-flex text-xs font-medium text-focus hover:underline"
          >
            {t("browseDirectory")} →
          </AppLink>
        </div>
      ) : (
        <section aria-labelledby="compare-picker-heading" className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="compare-picker-heading"
              tabIndex={-1}
              data-testid={ids.pickerHeading}
              className="text-sm font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {t("pickerTitle")}
            </h2>
            <p className="font-mono text-xs text-muted-foreground tabular-nums">
              {t("pickerHint", {
                count: selected.length,
                max: MAX_COMPARISON_SITES,
              })}
            </p>
          </div>
          <ul className="mt-2 grid divide-y border-y sm:grid-cols-2 sm:gap-x-6">
            {choices.map((choice) => {
              const active = selected.includes(choice.slug);
              const atLimit = selected.length >= MAX_COMPARISON_SITES && !active;
              return (
                <li key={choice.slug}>
                  <button
                    type="button"
                    data-testid={ids.pickerOption(choice.slug)}
                    aria-pressed={active}
                    disabled={atLimit}
                    aria-describedby={atLimit ? ids.pickerLimit : undefined}
                    onClick={() => toggle(choice.slug)}
                    className="flex min-h-10 w-full items-center gap-3 py-2.5 text-left text-sm hover:text-brand"
                  >
                    <span className="sr-only">
                      {active
                        ? t("deselectSite", { name: choice.name })
                        : t("selectSite", { name: choice.name })}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`grid size-[18px] shrink-0 place-items-center rounded-[4px] border ${
                        active
                          ? "border-brand bg-brand text-white"
                          : "border-border bg-surface"
                      }`}
                    >
                      {active ? "✓" : ""}
                    </span>
                    <BrandMark
                      slug={choice.slug}
                      name={choice.name}
                      className="size-8 rounded-md text-[10px]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {choice.name}
                      </span>
                      <span className="block truncate font-mono text-xs text-muted-foreground">
                        {choice.hostname}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {selected.length >= 2 ? (
              <Button asChild>
                <AppLink
                  href={hrefFor(selected, filters.differencesOnly, filters.models)}
                  locale={locale}
                  data-testid={ids.pickerSubmit}
                >
                  {t("pickerSubmit", { count: selected.length })}
                </AppLink>
              </Button>
            ) : (
              <Button
                type="button"
                data-testid={ids.pickerSubmit}
                disabled
                aria-disabled="true"
                title={t("pickerNeed")}
              >
                {t("pickerSubmit", { count: selected.length })}
              </Button>
            )}
            {selected.length > 0 && (
              <button
                type="button"
                data-testid={ids.pickerClear}
                onClick={clear}
                className="text-xs font-medium text-focus hover:underline"
              >
                {t("pickerClear")}
              </button>
            )}
            <span id={ids.pickerLimit} className="sr-only">{t("maxSitesHint", { max: MAX_COMPARISON_SITES })}</span>
            <AppLink
              href="/"
              locale={locale}
              className="ml-auto text-xs font-medium text-focus hover:underline"
            >
              {t("browseDirectory")}
            </AppLink>
          </div>
        </section>
      )}
    </main>
  );
}
