"use client";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { BrandMark } from "~/components/directory/brand-mark";
import { HubBadge } from "~/components/directory/site-badges";
import { Button } from "~/components/ui/button";
import { JsonDownload } from "~/components/directory/json-download";
import { Download } from "lucide-react";
import {
  MAX_COMPARISON_SITES,
  writeSiteComparisonQuery,
} from "~/contracts/public/site-comparison";
import { getLocaleByCode, type LocaleCode } from "~/i18n/locales";
import type {
  SiteComparisonContext,
  SiteComparisonViewModel,
} from "~/view-models/site-comparison";
import { CompareActions, focusStorageKey } from "./compare-actions";
import { CompareMatrix } from "./compare-matrix";
import { ModelCoverage } from "./model-coverage";
import { compareTestIds as ids } from "./test-ids";

function comparisonHref(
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

function canonicalSearch(
  slugs: string[],
  differencesOnly: boolean,
  models: "all" | "shared",
) {
  return [
    slugs.length > 0 ? `sites=${slugs.join(",")}` : "",
    differencesOnly ? "diff=1" : "",
    models === "shared" ? "models=shared" : "",
  ].filter(Boolean).join("&");
}

export function Breadcrumb({ locale }: { locale: LocaleCode }) {
  const t = useTranslations("SiteCompare");
  const d = useTranslations("Directory");
  return (
    <nav
      aria-label={d("breadcrumb")}
      className="mb-6 text-xs text-muted-foreground"
    >
      <ol className="flex min-w-0 items-center gap-2">
        <li>
          <AppLink
            href="/"
            locale={locale}
            className="rounded-sm hover:text-foreground"
          >
            {d("backToDirectory")}
          </AppLink>
        </li>
        <li aria-hidden="true">
          <ChevronRight className="size-3.5" />
        </li>
        <li aria-current="page" className="text-foreground">
          {t("breadcrumb")}
        </li>
      </ol>
    </nav>
  );
}

function SummaryBand({ view }: { view: SiteComparisonViewModel }) {
  const t = useTranslations("SiteCompare");
  const items = [
    {
      key: "shared",
      label: t("summary.shared"),
      value: `${view.summary.sharedModels}/${view.summary.totalModels}`,
    },
    {
      key: "prefill",
      label: t("summary.prefill"),
      value: `${view.summary.hubPrefillCount}/${view.sites.length}`,
    },
    {
      key: "currencies",
      label: t("summary.currencies"),
      value:
        view.summary.currencies.length > 0
          ? view.summary.currencies.join(" · ")
          : "—",
    },
    {
      key: "latest",
      label: t("summary.latest"),
      value: view.summary.latestObservedDate ?? "—",
    },
  ];
  return (
    <dl
      data-testid={ids.summary}
      className="mt-5 grid grid-cols-2 border-y sm:grid-cols-4 [&>div]:min-w-0 [&>div]:px-3 [&>div]:py-2.5"
    >
      {items.map((item, index) => (
        <div
          key={item.key}
          className={`${index >= 2 ? "border-t sm:border-t-0" : ""} ${index % 2 === 1 ? "border-l" : ""} ${index > 0 ? "sm:border-l" : ""} min-w-0`}
        >
          <dt className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
            {item.label}
          </dt>
          <dd className="mt-0.5 truncate font-mono text-sm tabular-nums">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Notices({ view, locale }: { view: SiteComparisonViewModel; locale: LocaleCode }) {
  const t = useTranslations("SiteCompare");
  const join = getLocaleByCode(locale)?.formattingLocale === "zh-CN" ? "、" : ", ";
  const allSame =
    view.notices.differencesOnly &&
    view.sections.every((section) => section.rows.every((row) => row.same));
  const notices: { key: string; text: string }[] = [];
  if (view.notices.truncatedSites > 0) {
    notices.push({
      key: "truncated",
      text: t("maxNotice", {
        max: MAX_COMPARISON_SITES,
        count: view.notices.truncatedSites,
      }),
    });
  }
  if (view.notices.ignoredSites > 0) {
    notices.push({
      key: "ignored",
      text: t("missingNotice", { count: view.notices.ignoredSites }),
    });
  }
  if (view.notices.sitesWithoutModels.length > 0) {
    notices.push({
      key: "no-models",
      text: t("noModelsNotice", {
        names: view.notices.sitesWithoutModels.join(join),
        count: view.notices.sitesWithoutModels.length,
      }),
    });
  }
  if (view.notices.allPricesStale) {
    notices.push({ key: "stale", text: t("staleAll") });
  }
  if (view.notices.mixedCurrencies) {
    notices.push({ key: "currency", text: t("coverage.currencyNote") });
  }
  if (allSame) {
    notices.push({ key: "same", text: t("allSame") });
  }
  if (notices.length === 0) return null;
  return (
    <ul className="mt-4 space-y-1.5" aria-live="polite">
      {notices.map((notice) => (
        <li
          key={notice.key}
          data-testid={ids.notice}
          className={`rounded-md border bg-surface-muted/40 px-3 py-2 text-xs leading-5 ${
            notice.key === "stale" ? "text-warning" : "text-muted-foreground"
          }`}
        >
          {notice.text}
          {notice.key === "same" && (
            <>
              {" "}
              <AppLink
                href={comparisonHref(
                  view.sites.map((site) => site.slug),
                  false,
                  view.coverage.filter,
                )}
                locale={locale}
                className="font-medium text-focus hover:underline"
              >
                {t("diffOff")}
              </AppLink>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function ImportSection({
  view,
  locale,
  importActions,
}: {
  view: SiteComparisonViewModel;
  locale: LocaleCode;
  importActions?: Record<string, ReactNode>;
}) {
  const t = useTranslations("SiteCompare");
  return (
    <section
      data-testid={ids.importSection}
      aria-labelledby="compare-import-heading"
    >
      <h2
        id="compare-import-heading"
        className="text-base font-semibold tracking-tight"
      >
        {t("section.import")}
      </h2>
      <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">
        {t("import.desc")}
      </p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {view.sites.map((site) => (
          <li
            key={site.slug}
            className="flex min-w-0 flex-col gap-2.5 rounded-[10px] border bg-surface p-3.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <BrandMark
                slug={site.slug}
                name={site.name}
                className="size-8 rounded-md text-[10px]"
              />
              <span className="min-w-0 truncate text-sm font-medium">
                {site.name}
              </span>
              <HubBadge status={site.hubSupport} />
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              {site.hubSupport === "unknown"
                ? t("import.unverified")
                : t(`value.importBehavior.${site.hubSupport}`)}
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
              {importActions?.[site.slug] ?? (
                <Button asChild variant="outline" size="sm">
                  <AppLink
                    href={{
                      pathname: "/sites/[slug]",
                      params: { slug: site.slug },
                      hash: "import",
                    }}
                    locale={locale}
                    data-testid={ids.importSite(site.slug)}
                  >
                    {t("import.button")}
                  </AppLink>
                </Button>
              )}
              <AppLink
                href={{ pathname: "/sites/[slug]", params: { slug: site.slug } }}
                locale={locale}
                className="text-xs font-medium text-focus hover:underline"
              >
                {t("import.viewSite")}
              </AppLink>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SiteComparison({
  view,
  choices,
  locale,
  importActions,
}: {
  view: SiteComparisonViewModel;
  choices: SiteComparisonContext["choices"];
  locale: LocaleCode;
  importActions?: Record<string, ReactNode>;
}) {
  const t = useTranslations("SiteCompare");
  const slugs = view.sites.map((site) => site.slug);
  const slugKey = slugs.join(",");
  useEffect(() => {
    const canonical = canonicalSearch(
      view.sites.map((site) => site.slug),
      view.notices.differencesOnly,
      view.coverage.filter,
    );
    if (window.location.search.replace(/^\?/, "") !== canonical) {
      History.prototype.replaceState.call(
        window.history,
        window.history.state,
        "",
        `${window.location.pathname}${canonical ? `?${canonical}` : ""}`,
      );
    }
  }, [view, slugKey]);
  useEffect(() => {
    let target: string | null = null;
    try {
      target = window.sessionStorage.getItem(focusStorageKey);
      if (target) window.sessionStorage.removeItem(focusStorageKey);
    } catch {
      target = null;
    }
    if (!target) return;
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid="${target}"]`),
    );
    const visible = candidates.find((element) => element.offsetParent !== null);
    const fallback = document.querySelector<HTMLElement>(
      `[data-testid="${ids.pickerHeading}"]`,
    );
    (visible ?? fallback)?.focus();
  }, [view, slugKey]);
  return (
    <main
      data-testid={ids.page}
      className="mx-auto w-full max-w-[76rem] px-4 pt-6 pb-16 sm:px-6 sm:pt-8"
    >
      <Breadcrumb locale={locale} />
      <header>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <h1 className="text-3xl leading-none font-semibold tracking-[-0.045em] sm:text-4xl">
            {t("title")}
          </h1>
          <p className="font-mono text-xs text-muted-foreground tabular-nums sm:pt-1">
            {t("count", { count: view.sites.length, max: MAX_COMPARISON_SITES })}
          </p>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          {t("subtitle")}
        </p>
        <SummaryBand view={view} />
        <Notices view={view} locale={locale} />
      </header>
      <div className="mt-5">
        <CompareActions view={view} choices={choices} locale={locale} />
      </div>
      <div className="mt-3">
        <JsonDownload
          filename="site-comparison-public-data.json"
          testId="site-compare-download"
          json={JSON.stringify({
            schemaVersion: "1",
            generatedAt: view.generatedAt,
            sites: view.sites.map((site) => site.importSite),
          }, null, 2)}
        >
          <Download className="size-3.5" aria-hidden="true" />
          {t("downloadSelected")}
        </JsonDownload>
      </div>
      <div className="mt-8 space-y-10">
        <CompareMatrix
          view={view}
          locale={locale}
          differencesOnly={view.notices.differencesOnly}
          importActions={importActions}
        />
        <ModelCoverage view={view} locale={locale} />
        <ImportSection view={view} locale={locale} importActions={importActions} />
      </div>
      <p className="mt-10 border-t pt-4 text-xs leading-5 text-muted-foreground">
        {t("disclaimer")}
      </p>
    </main>
  );
}
