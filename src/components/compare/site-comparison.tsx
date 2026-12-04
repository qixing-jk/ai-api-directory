"use client";

import {
  ArrowUpRight,
  ChevronRight,
  Columns3,
  Download,
  Plus,
  Search,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { BrandMark } from "~/components/directory/brand-mark";
import { CopyControl } from "~/components/directory/copy-control";
import { JsonDownload } from "~/components/directory/json-download";
import { Button } from "~/components/ui/button";
import {
  MAX_COMPARISON_SITES,
  writeSiteComparisonQuery,
} from "~/contracts/public/site-comparison";
import { getLocaleByCode, type LocaleCode } from "~/i18n/locales";
import type {
  ComparisonChoice,
  SiteComparisonContext,
  SiteComparisonViewModel,
} from "~/view-models/site-comparison";
import { CompareMatrix, countHiddenRows } from "./compare-matrix";
import { CompareSlots, compareFocusStorageKey } from "./compare-slots";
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
  ]
    .filter(Boolean)
    .join("&");
}

export function Breadcrumb({ locale }: { locale: LocaleCode }) {
  const t = useTranslations("SiteCompare");
  const d = useTranslations("Directory");
  return (
    <nav
      aria-label={d("breadcrumb")}
      className="mb-5 text-xs text-muted-foreground"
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
      key: "selected",
      label: t("workspace.selected"),
      value: `${view.sites.length}/${MAX_COMPARISON_SITES}`,
      sub: t("workspace.selectedHint"),
    },
    {
      key: "shared",
      label: t("summary.shared"),
      value: `${view.summary.sharedModels}/${view.summary.totalModels}`,
      sub: t("workspace.sharedHint", { count: view.summary.totalModels }),
    },
    {
      key: "currencies",
      label: t("summary.currencies"),
      value:
        view.summary.currencies.length > 0
          ? view.summary.currencies.join(" · ")
          : "—",
      sub: t("workspace.currencyHint"),
    },
    {
      key: "latest",
      label: t("summary.latest"),
      value: view.summary.latestObservedDate ?? "—",
      sub: t("workspace.latestHint", {
        count: view.sites.filter((site) => site.hasModels).length,
        total: view.sites.length,
      }),
    },
  ];
  return (
    <dl
      data-testid={ids.summary}
      className="mt-5 grid grid-cols-2 overflow-hidden rounded-[10px] border bg-surface sm:grid-cols-4"
    >
      {items.map((item, index) => (
        <div
          key={item.key}
          className={`${index >= 2 ? "border-t sm:border-t-0" : ""} ${
            index % 2 === 1 || index > 0 ? "border-l" : ""
          } min-w-0 px-3 py-2.5`}
        >
          <dt className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
            {item.label}
          </dt>
          <dd className="mt-0.5 truncate font-mono text-sm tabular-nums">
            {item.value}
          </dd>
          <dd className="mt-0.5 truncate text-[10px] text-muted-foreground">
            {item.sub}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Notices({
  view,
  locale,
}: {
  view: SiteComparisonViewModel;
  locale: LocaleCode;
}) {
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

function PresetList({
  context,
  locale,
}: {
  context: SiteComparisonContext;
  locale: LocaleCode;
}) {
  const t = useTranslations("SiteCompare");
  if (context.presets.length === 0) return null;
  return (
    <div className="min-w-0 rounded-[10px] border bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-tight">
          {t("workspace.presetsTitle")}
        </h3>
        <span className="text-[10px] text-muted-foreground">
          {t("workspace.presetsHint")}
        </span>
      </div>
      <ul className="mt-2 space-y-1.5">
        {context.presets.map((preset) => (
          <li key={preset.slugs.join(",")}>
            <AppLink
              href={comparisonHref(preset.slugs, false, "all")}
              locale={locale}
              data-testid={ids.preset(preset.slugs)}
              className="flex min-h-11 items-center gap-2 rounded-md border border-transparent px-1.5 py-1.5 hover:border-border hover:bg-surface-muted/50"
            >
              <span className="flex shrink-0 -space-x-1">
                {preset.slugs.map((slug) => {
                  const choice = context.choices.find((entry) => entry.slug === slug);
                  return (
                    <BrandMark
                      key={slug}
                      slug={slug}
                      name={choice?.name ?? slug}
                      className="size-6 rounded-full border-2 border-surface text-[8px]"
                    />
                  );
                })}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium">
                  {preset.names.join(" + ")}
                </span>
                <span className="block truncate text-[10px] text-muted-foreground">
                  {t("workspace.presetShared", {
                    count: preset.sharedModelCount,
                  })}
                </span>
              </span>
              <span className="shrink-0 text-[10px] font-medium text-focus">
                {t("workspace.fill")} →
              </span>
            </AppLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmptyWorkspace({
  context,
  locale,
}: {
  context: SiteComparisonContext;
  locale: LocaleCode;
}) {
  const t = useTranslations("SiteCompare");
  return (
    <div
      data-testid={ids.workspaceEmpty}
      className="mt-5 grid gap-3 rounded-[10px] border bg-surface p-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:p-5"
    >
      <div className="min-w-0 self-center">
        <p className="font-mono text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
          {t("workspace.emptyEyebrow")}
        </p>
        <h3 className="mt-1.5 text-lg leading-6 font-semibold tracking-tight">
          {t("workspace.emptyTitle")}
        </h3>
        <p className="mt-1.5 max-w-lg text-xs leading-5 text-muted-foreground">
          {t("workspace.emptyDesc")}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() =>
              document
                .querySelector<HTMLElement>(
                  `[data-testid="${ids.slotPickerTrigger(0)}"]`,
                )
                ?.click()
            }
          >
            <Search className="size-3.5" aria-hidden="true" />
            {t("workspace.searchSites")}
          </Button>
          <Button asChild variant="outline" size="sm">
            <AppLink href="/" locale={locale}>
              {t("browseDirectory")}
            </AppLink>
          </Button>
        </div>
      </div>
      <PresetList context={context} locale={locale} />
    </div>
  );
}

function recommendations(
  choices: ComparisonChoice[],
  selected: string[],
  currentCategory: string | undefined,
) {
  return choices
    .filter((choice) => !selected.includes(choice.slug))
    .sort(
      (left, right) =>
        Number(right.category === currentCategory) -
          Number(left.category === currentCategory) ||
        right.modelCount - left.modelCount ||
        left.name.localeCompare(right.name),
    )
    .slice(0, 3);
}

function OneSiteGuide({
  context,
  locale,
}: {
  context: SiteComparisonContext;
  locale: LocaleCode;
}) {
  const t = useTranslations("SiteCompare");
  const view = context.view!;
  const current = view.sites[0]!;
  const suggestions = recommendations(
    context.choices,
    view.sites.map((site) => site.slug),
    current.category,
  );
  return (
    <div
      data-testid={ids.oneSiteGuide}
      className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[10px] border bg-surface px-3.5 py-3"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-1 size-2 shrink-0 rounded-full bg-brand" aria-hidden="true" />
        <p className="min-w-0 text-xs leading-5">
          <span className="font-semibold text-foreground">
            {t("workspace.oneTitle")}
          </span>{" "}
          <span className="text-muted-foreground">
            {t("workspace.oneDesc")}
          </span>
        </p>
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] text-muted-foreground">
            {t("workspace.suggested")}
          </span>
          {suggestions.map((choice) => (
            <AppLink
              key={choice.slug}
              href={comparisonHref(
                [...view.sites.map((site) => site.slug), choice.slug],
                view.notices.differencesOnly,
                view.coverage.filter,
              )}
              locale={locale}
              data-testid={ids.suggestion(choice.slug)}
              className="inline-flex h-7 items-center gap-1 rounded-full border bg-surface px-2 text-[11px] hover:border-brand/40 hover:bg-brand/5"
            >
              <BrandMark
                slug={choice.slug}
                name={choice.name}
                className="size-4 rounded-full border-0 text-[7px]"
                compact
              />
              <span className="max-w-28 truncate">{choice.name}</span>
              <Plus className="size-3 text-muted-foreground" aria-hidden="true" />
            </AppLink>
          ))}
        </div>
      )}
    </div>
  );
}

function WorkspaceToolbar({
  view,
  locale,
  hiddenCount,
}: {
  view: SiteComparisonViewModel;
  locale: LocaleCode;
  hiddenCount: number;
}) {
  const t = useTranslations("SiteCompare");
  const slugs = view.sites.map((site) => site.slug);
  const differencesOnly = view.notices.differencesOnly;
  const models = view.coverage.filter;
  const diffHref = comparisonHref(slugs, !differencesOnly, models);
  const canDiff = view.sites.length > 1;
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        {canDiff ? (
          <AppLink
            href={diffHref}
            locale={locale}
            role="switch"
            aria-checked={differencesOnly}
            aria-current={differencesOnly ? "true" : undefined}
            data-testid={ids.diffToggle}
            aria-label={t("diffHint")}
            className="inline-flex h-8 items-center gap-2 rounded-md px-1 text-xs font-medium"
          >
            <span
              aria-hidden="true"
              className={`relative h-4 w-7 rounded-full transition-colors ${
                differencesOnly ? "bg-primary" : "bg-border-strong"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-white shadow-sm transition-transform ${
                  differencesOnly ? "translate-x-3" : ""
                }`}
              />
            </span>
            {t("diffOn")}
          </AppLink>
        ) : (
          <span className="inline-flex h-8 items-center gap-2 px-1 text-xs text-muted-foreground">
            {t("workspace.diffNeedsTwo")}
          </span>
        )}
        {differencesOnly && (
          <span
            data-testid={ids.diffHidden}
            className="font-mono text-[11px] text-muted-foreground tabular-nums"
          >
            {t("workspace.hiddenCount", { count: hiddenCount })}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CopyControl
          kind="address"
          text={view.shareUrl}
          testId={ids.share}
          label={t("share")}
          labelCopied={t("shareCopied")}
          manualHint={t("manualShareHint")}
          className="w-auto"
        />
        <JsonDownload
          filename="site-comparison-public-data.json"
          testId={ids.download}
          json={JSON.stringify(
            {
              schemaVersion: "1",
              generatedAt: view.generatedAt,
              sites: view.sites.map((site) => site.importSite),
            },
            null,
            2,
          )}
        >
          <Download className="size-3.5" aria-hidden="true" />
          {t("downloadSelected")}
        </JsonDownload>
      </div>
    </div>
  );
}

export function SiteComparison({
  context,
  locale,
  importActions,
}: {
  context: SiteComparisonContext;
  locale: LocaleCode;
  importActions?: Record<string, ReactNode>;
}) {
  const t = useTranslations("SiteCompare");
  const view = context.view;
  const slugs = view?.sites.map((site) => site.slug) ?? context.query.slugs;
  const slugKey = slugs.join(",");
  useEffect(() => {
    const canonical = canonicalSearch(
      slugs,
      view?.notices.differencesOnly ?? context.query.differencesOnly,
      view?.coverage.filter ?? context.query.models,
    );
    if (window.location.search.replace(/^\?/, "") !== canonical) {
      History.prototype.replaceState.call(
        window.history,
        window.history.state,
        "",
        `${window.location.pathname}${canonical ? `?${canonical}` : ""}`,
      );
    }
  }, [context, slugs, slugKey, view]);
  useEffect(() => {
    let target: string | null = null;
    try {
      target = window.sessionStorage.getItem(compareFocusStorageKey);
      if (target) window.sessionStorage.removeItem(compareFocusStorageKey);
    } catch {
      target = null;
    }
    if (!target) return;
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid="${target}"]`),
    );
    const visible = candidates.find(
      (element) => element.offsetParent !== null && !(element as HTMLButtonElement).disabled,
    );
    (visible ?? candidates[0])?.focus();
  }, [view, slugKey]);
  const hiddenCount = view
    ? countHiddenRows(view, view.notices.differencesOnly)
    : 0;
  return (
    <main
      data-testid={ids.page}
      className="mx-auto w-full max-w-[76rem] px-4 pt-6 pb-16 sm:px-6 sm:pt-7"
    >
      <Breadcrumb locale={locale} />
      <header>
        <p className="font-mono text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
          <Columns3 className="mr-1.5 inline size-3" aria-hidden="true" />
          {t("workspace.eyebrow")}
        </p>
        <div className="mt-1.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <h1 className="text-3xl leading-none font-semibold tracking-[-0.045em] sm:text-4xl">
            {t("title")}
          </h1>
          <p className="font-mono text-xs text-muted-foreground tabular-nums sm:pb-0.5">
            {t("count", {
              count: view?.sites.length ?? 0,
              max: MAX_COMPARISON_SITES,
            })}
          </p>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          {t("workspace.subtitle")}
        </p>
      </header>
      {view && <SummaryBand view={view} />}
      {view && <Notices view={view} locale={locale} />}
      <CompareSlots context={context} locale={locale} />
      {!view && <EmptyWorkspace context={context} locale={locale} />}
      {view?.sites.length === 1 && (
        <OneSiteGuide context={context} locale={locale} />
      )}
      {view && (
        <WorkspaceToolbar
          view={view}
          locale={locale}
          hiddenCount={hiddenCount}
        />
      )}
      {view && (
        <div className="mt-6 space-y-8">
          <section aria-labelledby="compare-matrix-heading">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="compare-matrix-heading"
                className="text-base font-semibold tracking-tight"
              >
                {t("workspace.matrixTitle")}
              </h2>
              <span className="text-[11px] text-muted-foreground">
                {t("workspace.matrixHint", { count: view.sites.length })}
              </span>
            </div>
            <CompareMatrix
              view={view}
              locale={locale}
              differencesOnly={view.notices.differencesOnly}
              importActions={importActions}
            />
          </section>
          <ModelCoverage view={view} locale={locale} />
        </div>
      )}
      <p className="mt-10 flex items-start gap-2 border-t pt-4 text-xs leading-5 text-muted-foreground">
        <ArrowUpRight className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {t("disclaimer")}
      </p>
    </main>
  );
}
