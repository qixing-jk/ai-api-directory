"use client";

import { ChevronDown, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { BrandMark } from "~/components/directory/brand-mark";
import { CopyControl } from "~/components/directory/copy-control";
import { HubBadge } from "~/components/directory/site-badges";
import {
  PriceHistoryObservations,
  PriceHistorySummary,
  type PriceHistoryLabels,
} from "~/components/pricing/price-history-summary";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import type { PriceHistoryWindow } from "~/domain/directory/price-history";
import { getLocaleByCode, type LocaleCode } from "~/i18n/locales";
import type { ModelOfferSortMode } from "~/domain/directory/model-pricing";
import type {
  ModelComparisonCurrencyViewModel,
  ModelOfferViewModel,
} from "~/view-models/models";
import { modelTestIds as ids } from "./test-ids";

const sortModes: ModelOfferSortMode[] = [
  "input_asc",
  "output_asc",
  "blended_asc",
  "observed_desc",
];

const rankKeys: Record<ModelOfferSortMode, "input" | "output" | "blended" | "observed"> = {
  input_asc: "input",
  output_asc: "output",
  blended_asc: "blended",
  observed_desc: "observed",
};

const sortLabelKeys: Record<ModelOfferSortMode, string> = {
  input_asc: "input",
  output_asc: "output",
  blended_asc: "blended",
  observed_desc: "observed",
};

type PanelProps = {
  locale: LocaleCode;
  siteCount: number;
  comparableOffers: ModelOfferViewModel[];
  referenceOffers: ModelOfferViewModel[];
  currencies: ModelComparisonCurrencyViewModel[];
  primaryCurrency?: string;
  compareSlugs: string[];
  initialSort: ModelOfferSortMode;
  initialCurrency: "all" | string;
  initialRange: PriceHistoryWindow;
  importActions?: Record<string, ReactNode>;
};

export function ModelComparisonPanel({
  locale,
  siteCount,
  comparableOffers,
  referenceOffers,
  currencies,
  primaryCurrency,
  compareSlugs,
  initialSort,
  initialCurrency,
  initialRange,
  importActions,
}: PanelProps) {
  const t = useTranslations("Models");
  const d = useTranslations("Directory");
  const historyT = useTranslations("PriceHistory");
  const [sort, setSort] = useState<ModelOfferSortMode>(initialSort);
  const [currency, setCurrency] = useState<"all" | string>(initialCurrency);
  const [range, setRange] = useState<PriceHistoryWindow>(initialRange);

  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  const money = (currencyCode: string | undefined, amount: number | undefined) =>
    amount === undefined || !currencyCode
      ? "—"
      : new Intl.NumberFormat(formattingLocale, {
          style: "currency",
          currency: currencyCode,
          minimumFractionDigits: 2,
          maximumFractionDigits: 4,
        }).format(amount);
  const date = (value: string | undefined) => {
    if (!value || !Number.isFinite(Date.parse(value))) return "—";
    return new Intl.DateTimeFormat(formattingLocale, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(value));
  };

  const historyLabels: PriceHistoryLabels = {
    available: historyT("available"),
    single: historyT("single"),
    empty: historyT("empty"),
    unavailable: historyT("unavailable"),
    conflict: historyT("conflict"),
    not_chartable: historyT("notChartable"),
    price_mismatch: historyT("mismatch"),
    up: historyT("up"),
    down: historyT("down"),
    flat: historyT("flat"),
    newPrice: historyT("newPrice"),
    free: historyT("free"),
    aging: historyT("aging"),
    outdated: historyT("outdated"),
    records: historyT("records", { count: "{count}" }),
    table: historyT("table"),
    date: historyT("date"),
    amount: historyT("amount"),
    noConversion: historyT("noConversion"),
    inputMetric: historyT("inputMetric"),
    outputMetric: historyT("outputMetric"),
    requestMetric: historyT("requestMetric"),
    change: historyT("change"),
    evidence: historyT("evidence"),
    rangeSummary: historyT("rangeSummary", { min: "{min}", max: "{max}" }),
    sampling: historyT("sampling"),
    evidenceLevels: {
      claimed: d("modelEvidence.claimed"),
      listed: d("modelEvidence.listed"),
      observed: d("modelEvidence.observed"),
      tested: d("modelEvidence.tested"),
      manually_confirmed: d("modelEvidence.manuallyConfirmed"),
    },
  };

  const resolvedCurrency =
    currency === "all" || currencies.some((entry) => entry.currency === currency)
      ? currency
      : (primaryCurrency ?? "all");
  const primary = primaryCurrency ?? currencies[0]?.currency;

  const syncUrl = (next: {
    sort?: ModelOfferSortMode;
    currency?: "all" | string;
    range?: PriceHistoryWindow;
  }) => {
    const params = new URLSearchParams(window.location.search);
    const nextSort = next.sort ?? sort;
    const nextCurrency = next.currency ?? resolvedCurrency;
    const nextRange = next.range ?? range;
    if (nextSort === "input_asc") params.delete("sort");
    else params.set("sort", nextSort);
    if (nextCurrency === "all") params.set("currency", "all");
    else if (nextCurrency === primary) params.delete("currency");
    else params.set("currency", nextCurrency);
    if (nextRange === "90d") params.delete("range");
    else params.set("range", nextRange);
    const search = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${search ? `?${search}` : ""}`,
    );
  };

  const sortedGroups = useMemo(() => {
    const groupKeys = resolvedCurrency === "all"
      ? currencies.map(({ currency: code }) => code)
      : [resolvedCurrency];
    return groupKeys
      .map((code) => {
        const groupOffers = comparableOffers
          .filter((offer) => offer.model.price?.currency === code)
          .sort(
            (left, right) =>
              (left.sortRanks?.[rankKeys[sort]] ?? 0) -
              (right.sortRanks?.[rankKeys[sort]] ?? 0),
          );
        const inputs = groupOffers.flatMap(({ model }) =>
          model.price?.inputPer1M === undefined ? [] : [model.price.inputPer1M],
        );
        const minimum = inputs.length ? Math.min(...inputs) : undefined;
        const lowest = new Map<string, string>();
        if (groupOffers.length > 1 && minimum !== undefined) {
          const minima = groupOffers.filter(
            ({ model }) => model.price?.inputPer1M === minimum,
          );
          const fresh = groupOffers.filter(({ age }) => age === "fresh");
          for (const offer of minima) {
            lowest.set(
              `${offer.site.slug}:${offer.model.routeModelId}`,
              offer.age === "fresh" ? t("compare.lowest") : t("compare.lowestStale"),
            );
          }
          if (fresh.length > 0 && minima.every(({ age }) => age !== "fresh")) {
            const freshMinimum = Math.min(
              ...fresh.flatMap(({ model }) =>
                model.price?.inputPer1M === undefined ? [] : [model.price.inputPer1M],
              ),
            );
            for (const offer of fresh.filter(
              ({ model }) => model.price?.inputPer1M === freshMinimum,
            )) {
              lowest.set(
                `${offer.site.slug}:${offer.model.routeModelId}`,
                t("compare.lowestRecent"),
              );
            }
          }
        }
        return { code, offers: groupOffers, lowest };
      })
      .filter((group) => group.offers.length > 0);
  }, [comparableOffers, currencies, resolvedCurrency, sort, t]);

  const summaryCurrency = resolvedCurrency === "all" ? primary : resolvedCurrency;
  const summaryOffers = comparableOffers.filter(
    (offer) => optionCurrencyMatches(offer, summaryCurrency),
  );
  const summaryInputs = summaryOffers.flatMap(({ model }) =>
    model.price?.inputPer1M === undefined ? [] : [model.price.inputPer1M],
  );
  const summaryOutputs = summaryOffers.flatMap(({ model }) =>
    model.price?.outputPer1M === undefined ? [] : [model.price.outputPer1M],
  );
  const summaryLatest = summaryOffers
    .map(({ model }) => model.price?.observedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const hiddenCurrencies = comparableOffers.filter(
    (offer) =>
      resolvedCurrency !== "all" &&
      offer.model.price?.currency !== resolvedCurrency,
  );
  const hiddenCurrencyCodes = [
    ...new Set(
      hiddenCurrencies.map((offer) => offer.model.price?.currency ?? ""),
    ),
  ].filter(Boolean);
  const allOutdated =
    comparableOffers.length > 0 &&
    comparableOffers.every((offer) => offer.age === "outdated");

  return (
    <div data-testid={ids.comparableSection}>
      <h2 className="sr-only">{t("compare.comparableSection")}</h2>
      <dl className="grid grid-cols-2 overflow-hidden rounded-[10px] border bg-surface sm:grid-cols-4">
        {[
          {
            label: t("compare.lowestInput"),
            value:
              summaryInputs.length > 0 && summaryCurrency
                ? `${money(summaryCurrency, Math.min(...summaryInputs))} / 1M`
                : "—",
            sub: summaryCurrency
              ? `${summaryCurrency} · ${t("compare.unitLabel")}`
              : "—",
          },
          {
            label: t("compare.lowestOutput"),
            value:
              summaryOutputs.length > 0 && summaryCurrency
                ? `${money(summaryCurrency, Math.min(...summaryOutputs))} / 1M`
                : "—",
            sub: t("compare.listedCurrency"),
          },
          {
            label: t("compare.comparableSites"),
            value: `${new Set(summaryOffers.map(({ site }) => site.slug)).size} / ${siteCount}`,
            sub: t("comparableOfferCount", { count: summaryOffers.length }),
          },
          {
            label: t("compare.latestObservation"),
            value: date(summaryLatest),
            sub: t("compare.observationCount", { count: summaryOffers.length }),
          },
        ].map((item) => (
          <div key={item.label} className="min-w-0 border-l border-b px-3 py-2.5 first:border-l-0 sm:border-b-0 [&:nth-child(3)]:border-l-0 sm:[&:nth-child(3)]:border-l">
            <dt className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
              {item.label}
            </dt>
            <dd className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
              {item.value}
              <span className="mt-0.5 block truncate font-sans text-[10px] font-normal text-muted-foreground">
                {item.sub}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[10px] border bg-surface px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
            {t("compare.historyWindow")}
          </span>
          <div className="inline-flex items-center gap-0.5 rounded-md border bg-surface-muted p-0.5" role="group" aria-label={t("compare.historyWindow")}>
            {(["30d", "90d", "all"] as const).map((value) => (
              <button
                key={value}
                type="button"
                data-testid={ids.range(value)}
                aria-pressed={range === value}
                onClick={() => {
                  setRange(value);
                  syncUrl({ range: value });
                }}
                className={`rounded px-2 py-1 text-[11px] ${
                  range === value
                    ? "bg-surface font-semibold text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {historyT(value)}
              </button>
            ))}
          </div>
        </div>
        {currencies.length > 1 && (
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
              {t("compare.currency")}
            </span>
            <div className="inline-flex items-center gap-0.5 rounded-md border bg-surface-muted p-0.5" role="group" aria-label={t("compare.currency")}>
              <button
                type="button"
                data-testid={ids.currency("all")}
                aria-pressed={resolvedCurrency === "all"}
                onClick={() => {
                  setCurrency("all");
                  syncUrl({ currency: "all" });
                }}
                className={`rounded px-2 py-1 text-[11px] ${
                  resolvedCurrency === "all"
                    ? "bg-surface font-semibold text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("compare.currencyAll")}
              </button>
              {currencies.map(({ currency: code, offerCount }) => (
                <button
                  key={code}
                  type="button"
                  data-testid={ids.currency(code)}
                  aria-pressed={resolvedCurrency === code}
                  onClick={() => {
                    setCurrency(code);
                    syncUrl({ currency: code });
                  }}
                  className={`rounded px-2 py-1 text-[11px] ${
                    resolvedCurrency === code
                      ? "bg-surface font-semibold text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {code} <span className="font-mono text-[9px] text-muted-foreground">{offerCount}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="ml-auto">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5"
                data-testid={ids.comparisonSort}
              >
                {t("compare.sort.label")} · {t(`compare.sort.${sortLabelKeys[sort]}`)}
                <ChevronDown className="size-3 text-muted-foreground" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              {sortModes.map((mode) => (
                <DropdownMenuItem
                  key={mode}
                  data-testid={ids.comparisonSortOption(mode)}
                  aria-current={sort === mode ? "true" : undefined}
                  onSelect={() => {
                    setSort(mode);
                    syncUrl({ sort: mode });
                  }}
                >
                  {t(`compare.sort.${sortLabelKeys[mode]}`)}
                  {sort === mode && (
                    <span className="ml-auto text-brand" aria-hidden="true">✓</span>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <ul className="mt-3 space-y-1.5" aria-live="polite">
        {resolvedCurrency !== "all" && hiddenCurrencies.length > 0 && (
          <li className="flex flex-wrap items-center gap-2 rounded-md border bg-surface-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <Info className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              {t("compare.hiddenCurrency", {
                currency: resolvedCurrency,
                count: hiddenCurrencies.length,
                currencies: hiddenCurrencyCodes.join(" · "),
              })}
            </span>
            <button
              type="button"
              onClick={() => {
                setCurrency("all");
                syncUrl({ currency: "all" });
              }}
              className="font-medium text-focus hover:underline"
            >
              {t("compare.showAllCurrencies")}
            </button>
          </li>
        )}
        {allOutdated && (
          <li className="rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-warning">
            {t("compare.allOutdatedNotice")}
          </li>
        )}
        {siteCount === 1 && (
          <li className="rounded-md border bg-surface-muted px-3 py-2 text-xs text-muted-foreground">
            {t("compare.singleSiteNotice")}
          </li>
        )}
        {comparableOffers.length === 0 && (
          <li className="rounded-md border bg-surface-muted px-3 py-2 text-xs text-muted-foreground">
            {t("compare.allNonComparableNotice")}
          </li>
        )}
      </ul>

      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold tracking-tight">
          {t("compare.offersTitle")}
        </p>
        <span className="text-[11px] text-muted-foreground">
          {t("compare.instantHint")}
        </span>
      </div>

      {comparableOffers.length > 0 && (
        <div className="mt-2 overflow-hidden rounded-[10px] border bg-surface">
          <div className="hidden gap-3 border-b bg-surface-muted/40 px-3 py-2 text-[10px] font-medium tracking-wide text-muted-foreground uppercase lg:grid lg:grid-cols-[minmax(9.5rem,1fr)_minmax(0,1.5fr)_6.5rem_6.5rem_minmax(0,10rem)_minmax(0,7.5rem)_10.5rem]">
            <span>{t("compare.siteColumn")}</span>
            <span>{t("compare.routeColumn")}</span>
            <span>{t("compare.inputColumn")}</span>
            <span>{t("compare.outputColumn")}</span>
            <span>{t("compare.trendColumn")}</span>
            <span>{t("compare.billingColumn")}</span>
            <span><span className="sr-only">{t("compare.actionColumn")}</span></span>
          </div>
          {sortedGroups.map((group) => (
            <div key={group.code}>
              {sortedGroups.length > 1 && (
                <div className="flex items-center justify-between gap-2 border-b bg-surface-muted/30 px-3 py-1.5">
                  <span className="font-mono text-[11px] font-semibold">{group.code}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {t("compare.unitLabel")} · {t("compare.noConversion")}
                  </span>
                </div>
              )}
              {group.offers.map((offer) => (
                <OfferRow
                  key={`${offer.site.slug}:${offer.model.routeModelId}`}
                  offer={offer}
                  lowest={group.lowest.get(`${offer.site.slug}:${offer.model.routeModelId}`)}
                  range={range}
                  locale={locale}
                  historyLabels={historyLabels}
                  labels={{
                    input: d("modelPrice.input"),
                    output: d("modelPrice.output"),
                    cacheRead: d("modelPrice.cacheRead"),
                    cacheWrite: d("modelPrice.cacheWrite"),
                    requestFee: d("modelPrice.requestFee"),
                    minimumRecharge: d("modelPrice.minimumRecharge"),
                    perRequestUnit: d("modelBilling.perRequestUnit"),
                    staleAging: t("compare.staleAging"),
                    staleOutdated: t("compare.staleOutdated"),
                    notComparable: t("compare.notComparable"),
                    pricesUnavailable: d("pricesUnavailable"),
                    billing: t("compare.unitLabel"),
                    evidence: d("modelEvidence.listed"),
                    copyRouteId: t("copyRouteId"),
                    copiedRouteId: t("copiedRouteId"),
                    observations: t("compare.observations"),
                    hideObservations: t("compare.hideObservations"),
                    details: t("compare.details"),
                  }}
                  importAction={importActions?.[`${offer.site.slug}:${offer.model.routeModelId}`]}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {referenceOffers.length > 0 && (
        <section className="mt-7" aria-label={t("compare.referenceSection")} data-testid={ids.referenceSection}>
          <h2 className="mb-2 text-sm font-semibold tracking-tight">
            {t("compare.referenceSection")}
          </h2>
          <div className="overflow-hidden rounded-[10px] border bg-surface">
            {referenceOffers.map((offer) => (
              <OfferRow
                key={`${offer.site.slug}:${offer.model.routeModelId}`}
                offer={offer}
                range={range}
                locale={locale}
                historyLabels={historyLabels}
                reference
                labels={{
                  input: d("modelPrice.input"),
                  output: d("modelPrice.output"),
                  cacheRead: d("modelPrice.cacheRead"),
                  cacheWrite: d("modelPrice.cacheWrite"),
                  requestFee: d("modelPrice.requestFee"),
                  minimumRecharge: d("modelPrice.minimumRecharge"),
                  perRequestUnit: d("modelBilling.perRequestUnit"),
                  staleAging: t("compare.staleAging"),
                  staleOutdated: t("compare.staleOutdated"),
                  notComparable: t("compare.notComparable"),
                  pricesUnavailable: d("pricesUnavailable"),
                  billing: t("compare.unitLabel"),
                  evidence: d("modelEvidence.listed"),
                  copyRouteId: t("copyRouteId"),
                  copiedRouteId: t("copiedRouteId"),
                  observations: t("compare.observations"),
                  hideObservations: t("compare.hideObservations"),
                  details: t("compare.details"),
                }}
                importAction={importActions?.[`${offer.site.slug}:${offer.model.routeModelId}`]}
              />
            ))}
          </div>
        </section>
      )}

      {compareSlugs.length >= 2 && (
        <AppLink
          href={{ pathname: "/compare", query: { sites: compareSlugs.join(",") } }}
          locale={locale}
          className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-md border bg-surface px-3 text-xs font-medium text-focus hover:bg-surface-muted"
        >
          {d("compareSites", { count: compareSlugs.length })}
        </AppLink>
      )}
    </div>
  );
}

function optionCurrencyMatches(
  offer: ModelOfferViewModel,
  currency: string | undefined,
) {
  return !currency || offer.model.price?.currency === currency;
}

type OfferRowLabels = {
  input: string;
  output: string;
  cacheRead: string;
  cacheWrite: string;
  requestFee: string;
  minimumRecharge: string;
  perRequestUnit: string;
  staleAging: string;
  staleOutdated: string;
  notComparable: string;
  pricesUnavailable: string;
  billing: string;
  evidence: string;
  copyRouteId: string;
  copiedRouteId: string;
  observations: string;
  hideObservations: string;
  details: string;
};

function OfferRow({
  offer,
  lowest,
  range,
  locale,
  historyLabels,
  labels,
  importAction,
  reference = false,
}: {
  offer: ModelOfferViewModel;
  lowest?: string;
  range: PriceHistoryWindow;
  locale: LocaleCode;
  historyLabels: PriceHistoryLabels;
  labels: OfferRowLabels;
  importAction?: ReactNode;
  reference?: boolean;
}) {
  const t = useTranslations("Models");
  const d = useTranslations("Directory");
  const historyT = useTranslations("PriceHistory");
  const [open, setOpen] = useState(false);
  const price = offer.model.price;
  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  const formatPrice = (amount: number) =>
    new Intl.NumberFormat(formattingLocale, {
      style: "currency",
      currency: price?.currency ?? "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(amount);
  const history = offer.priceHistoryByRange?.[range] ?? offer.priceHistory;
  const secondary = (
    [
      ["cacheRead", labels.cacheRead, price?.cacheReadPer1M],
      ["cacheWrite", labels.cacheWrite, price?.cacheWritePer1M],
      ["requestFee", labels.requestFee, price?.requestFee],
      ["minimumRecharge", labels.minimumRecharge, price?.minimumRecharge],
    ] as [string, string, number | undefined][]
  ).filter(([, , amount]) => amount !== undefined);
  const billingLabel = price?.billingUnit === "per_1m_tokens"
    ? labels.billing
    : price?.billingUnit === "per_request"
      ? d("modelBilling.perRequest")
      : price?.billingUnit === "ratio_multiplier"
        ? d("modelBilling.ratioMultiplier")
        : d("modelBilling.unknown");
  const evidenceLabel = (level?: string) => {
    if (level === "manually_confirmed") return d("modelEvidence.manuallyConfirmed");
    const key = `modelEvidence.${level}`;
    return d.has(key) ? d(key) : d("modelEvidence.unknown");
  };
  return (
    <article className="border-b last:border-b-0">
      <div className="grid gap-x-3 gap-y-2 px-3 py-3 lg:grid-cols-[minmax(9.5rem,1fr)_minmax(0,1.5fr)_6.5rem_6.5rem_minmax(0,10rem)_minmax(0,7.5rem)_10.5rem] lg:items-center">
        <div className="flex min-w-0 items-center gap-2 overflow-hidden">
          <BrandMark slug={offer.site.slug} name={offer.site.name} className="size-7 rounded-md text-[10px]" />
          <span className="min-w-0 overflow-hidden">
            <AppLink
              href={{ pathname: "/sites/[slug]", params: { slug: offer.site.slug } }}
              locale={locale}
              className="block truncate text-sm font-medium hover:text-brand"
            >
              {offer.site.name}
            </AppLink>
            <span className="mt-0.5 flex min-w-0 max-w-full flex-wrap items-center gap-1 overflow-hidden [&>*]:max-w-full [&>*]:truncate">
              <HubBadge status={offer.site.allApiHub.supportStatus} />
            </span>
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-1.5">
          <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground" title={offer.model.routeModelId}>
            {offer.model.routeModelId}
          </code>
          <CopyControl
            kind="address"
            text={offer.model.routeModelId}
            testId={ids.routeCopy(offer.site.slug, offer.model.routeModelId)}
            accessibleLabel={labels.copyRouteId}
            accessibleCopiedLabel={labels.copiedRouteId}
            compact
          />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] text-muted-foreground uppercase lg:hidden">{labels.input}</p>
          <p className="flex flex-wrap items-baseline gap-1">
            <span className="font-mono text-sm font-semibold tabular-nums">
              {price?.inputPer1M === undefined ? "—" : formatPrice(price.inputPer1M)}
            </span>
            <span className="text-[11px] text-muted-foreground">/ 1M</span>
            {lowest && (
              <span className="rounded border border-success/25 bg-success/10 px-1 py-0.5 text-[9.5px] font-medium text-success">
                {lowest}
              </span>
            )}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-[10px] text-muted-foreground uppercase lg:hidden">{labels.output}</p>
          <p className="flex flex-wrap items-baseline gap-1">
            <span className="font-mono text-sm font-semibold tabular-nums">
              {price?.outputPer1M === undefined ? "—" : formatPrice(price.outputPer1M)}
            </span>
            <span className="text-[11px] text-muted-foreground">/ 1M</span>
          </p>
        </div>
        <div className="min-w-0">
          <PriceHistorySummary
            history={history}
            currency={price?.currency}
            locale={locale}
            labels={historyLabels}
            siteName={offer.site.name}
            modelName={offer.model.displayName}
            window={historyT(range)}
            variant="chart"
          />
          {history && history.points.length > 0 && (
            <button
              type="button"
              className="mt-1 inline-flex h-6 items-center gap-1 rounded text-[10.5px] font-medium text-muted-foreground hover:text-foreground"
              aria-expanded={open}
              data-testid={ids.observations(offer.site.slug, offer.model.routeModelId)}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? labels.hideObservations : labels.observations}
              <ChevronDown
                className={`size-3 transition-transform ${open ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
        <div className="min-w-0 text-[11px] text-muted-foreground">
          <p className="flex flex-wrap items-center gap-1">
            <span className="rounded-full border bg-surface-muted/50 px-1.5 py-0.5 text-[10px]">
              {billingLabel} · {evidenceLabel(price?.evidenceLevel)}
            </span>
            {offer.age !== "fresh" && (
              <span className="rounded border border-warning/25 bg-warning/10 px-1.5 py-0.5 text-[10px] text-warning">
                {offer.age === "aging" ? labels.staleAging : labels.staleOutdated}
              </span>
            )}
          </p>
          {price && (
            <time
              dateTime={Number.isFinite(Date.parse(price.observedAt)) ? price.observedAt : undefined}
              className="mt-1 block font-mono text-[10px] tabular-nums"
            >
              {Number.isFinite(Date.parse(price.observedAt))
                ? new Intl.DateTimeFormat(formattingLocale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(price.observedAt))
                : "—"}
            </time>
          )}
          {!reference && price && !price.isComparableTokenPrice && (
            <p className="mt-1">{labels.notComparable}</p>
          )}
          {secondary.map(([field, label, amount]) => (
            <p key={field} className="mt-0.5">
              {label}: {formatPrice(amount!)}
              {field === "requestFee"
                ? ` ${labels.perRequestUnit}`
                : field === "cacheRead" || field === "cacheWrite"
                  ? " / 1M"
                  : ""}
            </p>
          ))}
          {(!price ||
            (price.inputPer1M === undefined &&
              price.outputPer1M === undefined &&
              secondary.length === 0)) && (
            <p>{labels.pricesUnavailable}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
          <AppLink
            href={{
              pathname: "/sites/[slug]",
              params: { slug: offer.site.slug },
              query: { range },
              hash: history ? `price-history-table-${offer.model.modelKey}-${offer.model.routeModelId}` : undefined,
            }}
            locale={locale}
            className="text-[11px] text-focus hover:underline"
          >
            {labels.details}
          </AppLink>
          {importAction}
        </div>
      </div>
      {open && history && (
        <div className="border-t bg-surface-muted/20 px-3 py-2">
          <p className="text-[11px] font-semibold">{t("compare.observations")}</p>
          <PriceHistoryObservations
            history={history}
            currency={price?.currency}
            locale={locale}
            labels={historyLabels}
            siteName={offer.site.name}
            modelName={offer.model.displayName}
            window={historyT(range)}
          />
        </div>
      )}
    </article>
  );
}
