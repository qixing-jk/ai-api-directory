"use client";

import {
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Columns3,
  Cpu,
  History,
  Plug2,
  SquareTerminal,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { ExternalLink } from "~/components/navigation/external-link";
import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "~/components/ui/card";
import { getLocaleByCode, type LocaleCode } from "~/i18n/locales";
import type { SiteDetailViewModel } from "~/view-models/directory";
import { PriceHistorySummary } from "~/components/pricing/price-history-summary";
import { priceHistoryTestIds } from "~/components/pricing/test-ids";
import { BrandMark } from "./brand-mark";
import { CopyControl } from "./copy-control";
import { OfflineImport } from "./offline-import";
import { HubBadge, VerificationLabel } from "./site-badges";
import { directoryTestIds as ids } from "./test-ids";
import { directoryCompareTestIds as compareIds } from "~/components/compare/test-ids";

const endpointPrefixes = {
  api: "BASE",
  console: "CONSOLE",
  homepage: "WEB",
} as const;

function Endpoints({ model }: { model: SiteDetailViewModel }) {
  const t = useTranslations("Directory");
  return (
    <section aria-labelledby="endpoints-heading">
      <div className="overflow-hidden rounded-[10px] border bg-surface shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-surface-muted/45 px-4 py-3.5">
          <h2
            id="endpoints-heading"
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <SquareTerminal
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            {t("endpointsTitle")}
          </h2>
          {model.protocol && (
            <Badge
              variant="outline"
              data-testid={ids.protocol}
              className="bg-surface"
            >
              {t(`protocols.${model.protocol}`)}
            </Badge>
          )}
        </div>
        <dl className="divide-y bg-background/35">
          {model.endpoints.map(({ kind, url }) => (
            <div
              key={kind}
              className="grid grid-cols-[3.8rem_minmax(0,1fr)] items-start gap-2 px-3 py-2.5 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-3 sm:px-4"
            >
              <dt className="self-start pt-1">
                <span className="sr-only">{t(`endpoints.${kind}`)}</span>
                <Badge
                  variant="secondary"
                  aria-hidden="true"
                  className="h-5 border border-border bg-surface-muted/80 px-1.5 font-mono text-[10px] text-muted-foreground sm:px-2"
                >
                  {endpointPrefixes[kind]}
                </Badge>
              </dt>
              <dd className="min-w-0">
                <CopyControl
                  text={url}
                  kind="address"
                  testId={ids.copyEndpoint(kind)}
                  compact
                >
                  <ExternalLink
                    href={url}
                    data-testid={ids.endpoint(kind)}
                    title={url}
                    className="min-w-0 gap-1.5 rounded-sm font-mono text-xs text-foreground tabular-nums transition-colors hover:text-brand [&_svg]:size-3 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
                  >
                    <span className="truncate">{url}</span>
                  </ExternalLink>
                </CopyControl>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
        {t("endpointNote")}
      </p>
    </section>
  );
}

function Models({ model, locale }: { model: SiteDetailViewModel; locale: LocaleCode }) {
  const t = useTranslations("Directory");
  const historyT = useTranslations("PriceHistory");
  const historyLabels = {
    available: historyT("available"), single: historyT("single"), empty: historyT("empty"),
    unavailable: historyT("unavailable"), conflict: historyT("conflict"),
    not_chartable: historyT("notChartable"), price_mismatch: historyT("mismatch"),
    up: historyT("up"), down: historyT("down"), flat: historyT("flat"),
    newPrice: historyT("newPrice"), free: historyT("free"), aging: historyT("aging"),
    outdated: historyT("outdated"), records: historyT("records", { count: "{count}" }), table: historyT("table"),
    date: historyT("date"), amount: historyT("amount"), noConversion: historyT("noConversion"),
    inputMetric: historyT("inputMetric"), outputMetric: historyT("outputMetric"), requestMetric: historyT("requestMetric"),
    change: historyT("change"), evidence: historyT("evidence"), rangeSummary: historyT("rangeSummary", { min: "{min}", max: "{max}" }), sampling: historyT("sampling"),
    evidenceLevels: { claimed: t("modelEvidence.claimed"), listed: t("modelEvidence.listed"), observed: t("modelEvidence.observed"), tested: t("modelEvidence.tested"), manually_confirmed: t("modelEvidence.manuallyConfirmed") },
  };
  if (model.models.length === 0) return null;
  const hasHistory = model.models.some((item) => item.priceHistory?.hasTrend);
  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  const capabilityLabels: Record<string, string> = {
    audio: t("modelCapabilities.audio"),
    chat: t("modelCapabilities.chat"),
    function_calling: t("modelCapabilities.functionCalling"),
    image_generation: t("modelCapabilities.imageGeneration"),
    reasoning: t("modelCapabilities.reasoning"),
    structured_output: t("modelCapabilities.structuredOutput"),
    structured_outputs: t("modelCapabilities.structuredOutput"),
    text: t("modelCapabilities.text"),
    text_generation: t("modelCapabilities.text"),
    tools: t("modelCapabilities.tools"),
    vision: t("modelCapabilities.vision"),
  };
  const evidenceLabels: Record<string, string> = {
    claimed: t("modelEvidence.claimed"),
    listed: t("modelEvidence.listed"),
    observed: t("modelEvidence.observed"),
    tested: t("modelEvidence.tested"),
    manually_confirmed: t("modelEvidence.manuallyConfirmed"),
  };
  const billingLabels: Record<string, string> = {
    per_1m_tokens: t("modelBilling.perMillionTokens"),
    ratio_multiplier: t("modelBilling.ratioMultiplier"),
    per_request: t("modelBilling.perRequest"),
    minimum_recharge: t("modelBilling.minimumRecharge"),
    unknown: t("modelBilling.unknown"),
  };
  const formatPrice = (currency: string, value: number) =>
    new Intl.NumberFormat(formattingLocale, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(value);
  return (
    <section aria-labelledby="models-heading" data-testid={ids.models}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2
        id="models-heading"
        className="flex items-center gap-2 text-base font-semibold tracking-tight"
      >
        <Cpu className="size-4 text-muted-foreground" aria-hidden="true" />
        {t("modelsTitle")}
      </h2>
      {hasHistory && <form method="get" data-testid={priceHistoryTestIds.rangeForm} className="flex items-center gap-1 text-xs">
        <span className="mr-1 text-muted-foreground">{historyT("range")}</span>
        {(["30d", "90d", "all"] as const).map((range) => <button key={range} type="submit" name="range" value={range} aria-pressed={model.priceHistoryRange === range} className={`rounded px-2 py-1 ${model.priceHistoryRange === range ? "bg-surface-muted font-medium" : "text-muted-foreground hover:text-foreground"}`}>{historyT(range)}</button>)}
      </form>}
      </div>
      <ul className="divide-y border-y" aria-label={t("modelsListLabel")}>
        {model.models.map((item) => {
          const price = item.price;
          const priceEntries = price
            ? ([
                ["inputPer1M", "modelPrice.input"],
                ["outputPer1M", "modelPrice.output"],
                ["cacheReadPer1M", "modelPrice.cacheRead"],
                ["cacheWritePer1M", "modelPrice.cacheWrite"],
                ["requestFee", "modelPrice.requestFee"],
                ["minimumRecharge", "modelPrice.minimumRecharge"],
              ] as const).flatMap(([field, label]) => {
                const amount = price[field];
                return amount === undefined ? [] : [{ field, label, amount }];
              })
            : [];
          return (
          <li id={priceHistoryTestIds.modelAnchor(item.modelKey, item.routeModelId)} key={`${item.modelKey}:${item.routeModelId}`} className="py-4">
            <div className="grid min-w-0 gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline">
              <h3 className="min-w-0 wrap-anywhere text-sm font-medium"><AppLink href={{ pathname: "/models/[modelKey]", params: { modelKey: item.modelKey } }} className="hover:text-brand">{item.displayName}</AppLink></h3>
              <AppLink href={{ pathname: "/models/[modelKey]", params: { modelKey: item.modelKey } }} className="text-xs text-muted-foreground hover:text-brand sm:row-span-2 sm:col-start-2">{(item.siteCount ?? 1) > 1 ? t("compareSites", { count: item.siteCount ?? 1 }) : t("viewModelPage")}</AppLink>
              <code className="min-w-0 max-w-full wrap-anywhere font-mono text-xs text-muted-foreground">{item.routeModelId}</code>
            </div>
            <p className="mt-1 min-w-0 wrap-anywhere text-xs text-muted-foreground">
              {item.family}
              {item.contextWindow !== undefined && (
                <>
                  <span aria-hidden="true"> · </span>
                  {t("modelContextWindow", { count: item.contextWindow.toLocaleString(formattingLocale) })}
                </>
              )}
              {item.capabilities.length > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  {item.capabilities
                    .map((capability) => capabilityLabels[capability] ?? capability)
                    .join(formattingLocale === "zh-CN" ? "、" : ", ")}
                </>
              )}
            </p>
            {!item.price && (
              <p className="mt-3 text-xs text-muted-foreground">{t("pricesUnavailable")}</p>
            )}
            {price && (
              <>
                {priceEntries.length > 0 ? (
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                    {priceEntries.map(({ field, label, amount }) => (
                      <div key={field} className="min-w-0">
                        <dt className="text-xs text-muted-foreground">{t(label)}</dt>
                        <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-1 tabular-nums">
                          <span className="font-medium">{formatPrice(price.currency, amount)}</span>
                          {field.endsWith("Per1M") && (
                            <span className="text-xs text-muted-foreground">{t("modelBilling.perMillionTokens")}</span>
                          )}
                          {field === "requestFee" && price.billingUnit === "per_request" && (
                            <span className="text-xs text-muted-foreground">
                              {" "}{t("modelBilling.perRequestUnit")}
                            </span>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="mt-3 text-xs text-muted-foreground">{t("pricesUnavailable")}</p>
                )}
                {price && <PriceHistorySummary history={item.priceHistory} currency={price.currency} locale={locale} labels={historyLabels} siteName={model.name} modelName={item.displayName} window={historyT(model.priceHistoryRange)} tableId={priceHistoryTestIds.tableAnchor(item.modelKey, item.routeModelId)} />}
                <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {price.billingUnit !== "per_1m_tokens" && (
                    <>
                      <span>{billingLabels[price.billingUnit]}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>{evidenceLabels[price.evidenceLevel]}</span>
                  <span aria-hidden="true">·</span>
                  <time
                    dateTime={price.observedAt}
                    title={new Intl.DateTimeFormat(formattingLocale, {
                      dateStyle: "full",
                      timeStyle: "long",
                      timeZone: "UTC",
                    }).format(new Date(price.observedAt))}
                  >
                    {t("modelObservedAt", {
                      date: new Intl.DateTimeFormat(formattingLocale, {
                        dateStyle: "medium",
                        timeZone: "UTC",
                      }).format(new Date(price.observedAt)),
                    })}
                  </time>
                  {!price.isComparableTokenPrice && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{t("modelPriceNotComparable")}</span>
                    </>
                  )}
                </p>
              </>
            )}
          </li>
          );
        })}
      </ul>
      {model.models.some((item) => item.price && item.priceHistory?.status === "unavailable") && <p className="mt-3 text-xs text-muted-foreground">{historyT("accumulating")}</p>}
    </section>
  );
}

function IntegrationMatrix({
  allApiHub,
}: {
  allApiHub: SiteDetailViewModel["allApiHub"];
}) {
  const t = useTranslations("Directory");
  const { supportStatus, defaultAuthType, siteType } = allApiHub;
  return (
    <section
      aria-labelledby="integration-heading"
      data-testid={ids.integration}
    >
      <h2
        id="integration-heading"
        className="mb-3 flex items-center gap-2 text-base font-semibold tracking-tight"
      >
        <Plug2 className="size-4 text-muted-foreground" aria-hidden="true" />
        {t("matrix.title")}
      </h2>
      <dl className="grid gap-px overflow-hidden rounded-[10px] border bg-border shadow-xs sm:grid-cols-2 [&>div]:min-w-0 [&>div]:bg-surface [&>div]:p-3.5 [&_dt]:mb-1.5 [&_dt]:text-xs [&_dt]:text-muted-foreground">
        <div>
          <dt>{t("matrix.support")}</dt>
          <dd>
            <HubBadge status={supportStatus} />
          </dd>
        </div>
        <div>
          <dt>{t("matrix.auth")}</dt>
          <dd>
            <code className="text-sm">{defaultAuthType}</code>
          </dd>
        </div>
        <div>
          <dt>{t("matrix.adapter")}</dt>
          <dd>
            <code className="text-sm wrap-anywhere">{siteType}</code>
          </dd>
        </div>
        <div>
          <dt>{t("matrix.behavior")}</dt>
          <dd className="text-xs leading-5 text-muted-foreground">
            {t(`hubNotes.${supportStatus}`)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function VerificationLedger({ model }: { model: SiteDetailViewModel }) {
  const t = useTranslations("Directory");
  return (
    <section aria-labelledby="evidence-heading" data-testid={ids.ledger}>
      <h2
        id="evidence-heading"
        className="mb-4 flex items-center gap-2 text-base font-semibold tracking-tight"
      >
        <History className="size-4 text-muted-foreground" aria-hidden="true" />
        {t("evidenceTitle")}
      </h2>
      <div className="relative ml-1.5 border-l pb-1 pl-4 sm:pl-5">
        <span
          className="absolute top-1.5 -left-1 size-2 rounded-full bg-brand ring-4 ring-background"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-sm font-medium">
            {t(`verification.${model.verification}`)}
          </h3>
          <time
            dateTime={model.updatedAt}
            title={t("evidenceDate", { date: model.updatedDate })}
            className="font-mono text-xs text-muted-foreground tabular-nums"
          >
            {model.updatedDate}
          </time>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {t(`verificationNotes.${model.verification}`)}
        </p>
        {model.sources.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {model.sources.map((source) => (
              <li key={source}>
                <ExternalLink
                  href={source}
                  className="max-w-full gap-2 font-mono text-xs leading-5 wrap-anywhere text-brand hover:underline [&_svg]:size-3 [&_svg]:shrink-0"
                >
                  <span>{source}</span>
                </ExternalLink>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-4 flex items-start gap-2.5 rounded-lg border bg-surface-muted/40 p-3.5 text-xs leading-5 text-muted-foreground">
        <CircleHelp className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>{t("ledgerNote")}</p>
      </div>
    </section>
  );
}

export function SiteDetail({
  model,
  locale,
  importAction,
}: {
  model: SiteDetailViewModel;
  locale: LocaleCode;
  importAction?: ReactNode;
}) {
  const t = useTranslations("Directory");

  return (
    <main className="mx-auto w-full max-w-[76rem] px-4 pt-6 pb-14 sm:px-6 sm:pt-8">
      <nav
        aria-label={t("breadcrumb")}
        className="mb-7 text-xs text-muted-foreground sm:mb-8"
      >
        <ol className="flex min-w-0 items-center gap-2">
          <li>
            <AppLink
              href="/"
              locale={locale}
              className="rounded-sm hover:text-foreground"
            >
              {t("backToDirectory")}
            </AppLink>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li aria-current="page" className="truncate text-foreground">
            {model.name}
          </li>
        </ol>
      </nav>
      <header className="mb-6 border-b pb-6 sm:mb-8 sm:pb-7">
        <div className="flex items-start gap-3.5 sm:gap-4">
          <BrandMark
            slug={model.slug}
            name={model.name}
            className="size-14 rounded-[10px] text-base"
          />
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="text-3xl leading-none font-semibold tracking-[-0.045em] wrap-anywhere sm:text-4xl">
                {model.name}
              </h1>
              <VerificationLabel status={model.verification} badge />
            </div>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
              {model.summary}
            </p>
          </div>
        </div>
        <ul className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground sm:ml-[4.5rem]">
          <li>{t(`categories.${model.category}`)}</li>
          <li className="font-mono tabular-nums before:mr-3 before:text-neutral before:content-['·']">
            {model.hostname}
          </li>
          <li className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-3.5" aria-hidden="true" />
            <span>{t("updated")}</span>
            <time className="font-mono tabular-nums" dateTime={model.updatedAt}>
              {model.updatedDate}
            </time>
          </li>
        </ul>
        <div className="mt-3 sm:ml-[4.5rem]">
          <AppLink
            href={{
              pathname: "/",
              query: { select: "1", sites: model.slug },
            }}
            locale={locale}
            data-testid={compareIds.relation}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-surface px-2.5 text-xs font-medium transition-colors hover:bg-surface-muted"
          >
            <Columns3
              className="size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            {t("compare.relation")}
          </AppLink>
        </div>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <aside
          id="import"
          aria-labelledby="import-heading"
          data-testid={ids.importPanel}
          className="min-w-0 scroll-mt-20 lg:sticky lg:top-20 lg:col-start-2 lg:row-start-1"
        >
          <Card className="gap-4">
            <CardHeader className="gap-2">
              <h2
                id="import-heading"
                className="text-base font-semibold tracking-tight"
              >
                {t("importTitle")}
              </h2>
              <HubBadge status={model.hubSupport} />
              <CardDescription className="leading-5">
                {t(`importSummary.${model.hubSupport}`)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {importAction ?? (
                <OfflineImport json={model.importJson} slug={model.slug} />
              )}
            </CardContent>
          </Card>
        </aside>
        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1 lg:space-y-7">
          <Endpoints model={model} />
          <Models model={model} locale={locale} />
          <IntegrationMatrix allApiHub={model.allApiHub} />
          <VerificationLedger model={model} />
        </div>
      </div>
    </main>
  );
}
