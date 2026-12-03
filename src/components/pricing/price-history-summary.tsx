'use client';

import { useEffect, useRef } from "react";
import type { LocaleCode } from "~/i18n/locales";
import { priceHistoryChange, type PriceHistoryResult } from "~/domain/directory/price-history";
import { priceHistoryTestIds } from "./test-ids";

export type PriceHistoryLabels = {
  available: string;
  single: string;
  empty: string;
  unavailable: string;
  conflict: string;
  not_chartable: string;
  price_mismatch: string;
  up: string;
  down: string;
  flat: string;
  newPrice: string;
  free: string;
  aging: string;
  outdated: string;
  records: string;
  table: string;
  date: string;
  amount: string;
  noConversion: string;
  inputMetric: string;
  outputMetric: string;
  requestMetric: string;
  change: string;
  evidence: string;
  rangeSummary: string;
  sampling: string;
  evidenceLevels?: Record<string, string>;
};

export function PriceHistorySummary({
  history, currency, locale, labels, siteName, modelName, window, compact = false,
  tableId,
}: {
  history?: PriceHistoryResult;
  currency?: string;
  locale: LocaleCode;
  labels?: PriceHistoryLabels;
  siteName: string;
  modelName: string;
  window: string;
  compact?: boolean;
  tableId?: string;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!tableId) return;
    const openLinkedTable = () => {
      const targetId = decodeURIComponent(new URL(document.URL).hash.slice(1));
      const details = detailsRef.current;
      if (!details || targetId !== tableId) return;
      details.open = true;
      details.scrollIntoView({ block: "start" });
    };
    openLinkedTable();
  }, [tableId]);

  if (!history || !labels || history.status === "unavailable" ||
    history.status === "price_mismatch" && !history.metric) return null;
  const text = ({
    available: labels.available, single: labels.single, empty: labels.empty,
    unavailable: labels.unavailable, conflict: labels.conflict, not_chartable: labels.not_chartable,
    price_mismatch: labels.price_mismatch,
  } as const)[history.status];
  const points = history.points;
  const amount = (value: number) => currency
    ? new Intl.NumberFormat(locale === "zh-cn" ? "zh-CN" : "en-US", {
      style: "currency", currency, maximumFractionDigits: 5,
    }).format(value)
    : String(value);
  const minimum = points.length ? Math.min(...points.map(({ amount: value }) => value)) : 0;
  const maximum = points.length ? Math.max(...points.map(({ amount: value }) => value)) : 0;
  const firstTime = Date.parse(points[0]?.observedAt ?? "");
  const lastTime = Date.parse(points.at(-1)?.observedAt ?? "");
  const xFor = (observedAt: string) => lastTime === firstTime
    ? 50 : 2 + (Date.parse(observedAt) - firstTime) * 96 / (lastTime - firstTime);
  const yFor = (value: number) => maximum === minimum ? 17 : 32 - (value - minimum) * 30 / (maximum - minimum);
  const path = points.length > 1 ? points.map((point, index) => {
    const gap = index > 0 && Date.parse(point.observedAt) - Date.parse(points[index - 1]!.observedAt) > 45 * 86_400_000;
    return `${index === 0 || gap ? "M" : "L"}${xFor(point.observedAt)} ${yFor(point.amount)}`;
  }).join(" ") : undefined;
  const direction = history.direction ? ({
    up: labels.up, down: labels.down, flat: labels.flat, new: labels.newPrice, free: labels.free,
  } as const)[history.direction] : undefined;
  const percent = history.percentChange === undefined || history.percentChange === null ? ""
    : Math.abs(history.percentChange) < 0.05 ? " <0.1%" : ` ${Math.abs(history.percentChange).toFixed(1)}%`;
  const trendLabel = `${text}${direction ? ` · ${direction}` : ""}${percent}`;
  const metricLabel = history.metric === "outputPer1M" ? labels.outputMetric
    : history.metric === "requestFee" ? labels.requestMetric : labels.inputMetric;
  const date = (value: string) => new Intl.DateTimeFormat(
    locale === "zh-cn" ? "zh-CN" : "en-US", { dateStyle: "medium", timeZone: "UTC" },
  ).format(new Date(value));
  const ariaLabel = [
    siteName, modelName, metricLabel, window, trendLabel, labels.records.replace("{count}", String(points.length)),
    points.length ? `${amount(points[0]!.amount)} ${date(points[0]!.observedAt)} → ${amount(points.at(-1)!.amount)} ${date(points.at(-1)!.observedAt)}` : "",
    history.latestObservedAt ? date(history.latestObservedAt) : "",
  ].filter(Boolean).join(" · ");
  const table = !compact && points.length > 0 && <details ref={detailsRef} id={tableId} className="mt-2" data-testid={priceHistoryTestIds.table}>
    <summary className="min-h-9 w-fit cursor-pointer py-1.5 text-muted-foreground underline-offset-2 hover:underline">{labels.table}</summary>
    <p className="mt-2 text-muted-foreground">{labels.rangeSummary.replace("{min}", amount(minimum)).replace("{max}", amount(maximum))}</p>
    <div className="mt-2 max-w-full overflow-x-auto" tabIndex={0}>
      <table className="min-w-full border-collapse text-left text-xs">
        <caption className="sr-only">{`${siteName} · ${modelName} · ${metricLabel} · ${window}`}</caption>
        <thead><tr className="border-b text-muted-foreground">
          <th scope="col" className="px-2 py-1 font-medium">{labels.date}</th>
          <th scope="col" className="px-2 py-1 font-medium">{labels.amount}</th>
          <th scope="col" className="px-2 py-1 font-medium">{labels.change}</th>
          <th scope="col" className="px-2 py-1 font-medium">{labels.evidence}</th>
        </tr></thead>
        <tbody>{points.map((point, index) => {
          const previous = points[index - 1];
          const change = previous ? priceHistoryChange(previous.amount, point.amount) : undefined;
          const percentChange = change?.percentChange;
          const changeLabel = !change ? "—" : change.direction === "flat" ? labels.flat
            : `${change.delta > 0 ? "+" : ""}${amount(change.delta)}${percentChange === null || percentChange === undefined ? ""
              : ` (${Math.abs(percentChange) < 0.05 && change.delta !== 0 ? "<0.1%" : `${percentChange > 0 ? "+" : ""}${percentChange.toFixed(1)}%`})`}`;
          return <tr key={point.observedAt} className="border-b last:border-0">
            <td className="whitespace-nowrap px-2 py-1 font-mono"><time dateTime={point.observedAt}>{date(point.observedAt)}</time></td>
            <td className="px-2 py-1 font-mono tabular-nums">{amount(point.amount)}</td>
            <td className="whitespace-nowrap px-2 py-1 font-mono tabular-nums">{changeLabel}</td>
            <td className="px-2 py-1">{labels.evidenceLevels?.[point.evidenceLevel] ?? point.evidenceLevel}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {history.relatedMetrics?.map((related) => {
      const relatedMetricLabel = related.metric === "outputPer1M" ? labels.outputMetric
        : related.metric === "requestFee" ? labels.requestMetric : labels.inputMetric;
      return <section key={related.metric} className="mt-4" data-testid={priceHistoryTestIds.metricTable(related.metric!)}>
        <h3 className="mb-1 font-medium">{relatedMetricLabel}</h3>
        <div className="max-w-full overflow-x-auto" tabIndex={0}>
          <table className="min-w-full border-collapse text-left text-xs">
            <caption className="sr-only">{`${siteName} · ${modelName} · ${relatedMetricLabel} · ${window}`}</caption>
            <thead><tr className="border-b text-muted-foreground">
              <th scope="col" className="px-2 py-1 font-medium">{labels.date}</th>
              <th scope="col" className="px-2 py-1 font-medium">{labels.amount}</th>
              <th scope="col" className="px-2 py-1 font-medium">{labels.change}</th>
              <th scope="col" className="px-2 py-1 font-medium">{labels.evidence}</th>
            </tr></thead>
            <tbody>{related.points.map((point, index) => {
              const previous = related.points[index - 1];
              const change = previous ? priceHistoryChange(previous.amount, point.amount) : undefined;
              const percentChange = change?.percentChange;
              const changeLabel = !change ? "—" : change.direction === "flat" ? labels.flat
                : `${change.delta > 0 ? "+" : ""}${amount(change.delta)}${percentChange === null || percentChange === undefined ? ""
                  : ` (${Math.abs(percentChange) < 0.05 && change.delta !== 0 ? "<0.1%" : `${percentChange > 0 ? "+" : ""}${percentChange.toFixed(1)}%`})`}`;
              return <tr key={point.observedAt} className="border-b last:border-0">
                <td className="whitespace-nowrap px-2 py-1 font-mono"><time dateTime={point.observedAt}>{date(point.observedAt)}</time></td>
                <td className="px-2 py-1 font-mono tabular-nums">{amount(point.amount)}</td>
                <td className="whitespace-nowrap px-2 py-1 font-mono tabular-nums">{changeLabel}</td>
                <td className="px-2 py-1">{labels.evidenceLevels?.[point.evidenceLevel] ?? point.evidenceLevel}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </section>;
    })}
  </details>;
  return <div className="mt-3 border-t border-border/60 pt-2.5 text-xs" data-testid={priceHistoryTestIds.summary}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {points.length > 0 && <svg viewBox="0 0 100 34" role="img" data-testid={priceHistoryTestIds.chart}
        aria-label={ariaLabel} className={`h-8 w-28 shrink-0 ${history.stale === "outdated" ? "opacity-50" : ""}`}>
        {points.length === 1 && <path d="M45 17 H55" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />}
        {path && <path d={path} fill="none" stroke="currentColor" strokeWidth="2"
          strokeDasharray={history.stale === "outdated" ? "3 2" : undefined} vectorEffect="non-scaling-stroke"
          className={history.stale === "outdated" ? "text-muted-foreground" : "text-brand"} />}
        {points.length <= 8 && points.map((point, index) => <circle key={point.observedAt} cx={xFor(point.observedAt)}
          cy={yFor(point.amount)} r={index === points.length - 1 ? 2.5 : 1.5} fill="currentColor"
          className={index === points.length - 1 ? "text-brand" : "text-muted-foreground"} />)}
      </svg>}
      <span className="font-medium" data-testid={priceHistoryTestIds.trend}>{trendLabel}</span>
      {points.length > 1 && <span className="font-mono tabular-nums text-muted-foreground">{amount(points.at(-2)!.amount)} → {amount(points.at(-1)!.amount)}</span>}
      {history.stale !== "fresh" && <span className="text-warning">{history.stale === "aging" ? labels.aging : labels.outdated}</span>}
      {(history.currencyChanged || history.unitChanged) && <span className="text-muted-foreground">{labels.noConversion}</span>}
      {points.length > 0 && <span className="text-muted-foreground">{labels.records.replace("{count}", String(points.length))}</span>}
    </div>
    {table}
  </div>;
}
