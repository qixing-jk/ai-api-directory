"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import type { LocaleCode } from "~/i18n/locales";
import { priceHistoryPointChange, type PriceHistoryResult } from "~/view-models/directory-interactions";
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

function metricLabel(
  labels: PriceHistoryLabels,
  metric: PriceHistoryResult["metric"],
) {
  return metric === "outputPer1M"
    ? labels.outputMetric
    : metric === "requestFee"
      ? labels.requestMetric
      : labels.inputMetric;
}

function formatAmount(
  value: number,
  currency: string | undefined,
  locale: LocaleCode,
) {
  return currency
    ? new Intl.NumberFormat(locale === "zh-cn" ? "zh-CN" : "en-US", {
        style: "currency",
        currency,
        maximumFractionDigits: 5,
      }).format(value)
    : String(value);
}

function HistoryTable({
  points,
  relatedMetrics,
  labels,
  currency,
  locale,
  siteName,
  modelName,
  window,
  tableId,
  detailsRef,
  metric,
}: {
  points: PriceHistoryResult["points"];
  relatedMetrics?: PriceHistoryResult["relatedMetrics"];
  labels: PriceHistoryLabels;
  currency?: string;
  locale: LocaleCode;
  siteName: string;
  modelName: string;
  window: string;
  tableId?: string;
  detailsRef?: RefObject<HTMLDivElement | null>;
  metric?: PriceHistoryResult["metric"];
}) {
  const amount = (value: number) => formatAmount(value, currency, locale);
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale === "zh-cn" ? "zh-CN" : "en-US", {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(value));
  const minimum = points.length ? Math.min(...points.map(({ amount: value }) => value)) : 0;
  const maximum = points.length ? Math.max(...points.map(({ amount: value }) => value)) : 0;
  const changeLabel = (index: number, source: PriceHistoryResult["points"]) => {
    const previous = source[index - 1];
    const point = source[index]!;
    const change = previous ? priceHistoryPointChange(previous.amount, point.amount) : undefined;
    const percentChange = change?.percentChange;
    if (!change) return "—";
    if (change.direction === "flat") return labels.flat;
    return `${change.delta > 0 ? "+" : ""}${amount(change.delta)}${
      percentChange === null || percentChange === undefined
        ? ""
        : ` (${
            Math.abs(percentChange) < 0.05 && change.delta !== 0
              ? "<0.1%"
              : `${percentChange > 0 ? "+" : ""}${percentChange.toFixed(1)}%`
          })`
    }`;
  };
  const table = (source: PriceHistoryResult["points"], captionMetric: string) => (
    <div className="max-w-full overflow-x-auto" tabIndex={0}>
      <table className="min-w-full border-collapse text-left text-xs">
        <caption className="sr-only">{`${siteName} · ${modelName} · ${captionMetric} · ${window}`}</caption>
        <thead>
          <tr className="border-b text-muted-foreground">
            <th scope="col" className="px-2 py-1 font-medium">{labels.date}</th>
            <th scope="col" className="px-2 py-1 font-medium">{labels.amount}</th>
            <th scope="col" className="px-2 py-1 font-medium">{labels.change}</th>
            <th scope="col" className="px-2 py-1 font-medium">{labels.evidence}</th>
          </tr>
        </thead>
        <tbody>
          {source.map((point, index) => (
            <tr key={point.observedAt} className="border-b last:border-0">
              <td className="px-2 py-1 font-mono whitespace-nowrap">
                <time dateTime={point.observedAt}>{date(point.observedAt)}</time>
              </td>
              <td className="px-2 py-1 font-mono tabular-nums">{amount(point.amount)}</td>
              <td className="px-2 py-1 font-mono whitespace-nowrap tabular-nums">
                {changeLabel(index, source)}
              </td>
              <td className="px-2 py-1">
                {labels.evidenceLevels?.[point.evidenceLevel] ?? point.evidenceLevel}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div ref={detailsRef} id={tableId} data-testid={priceHistoryTestIds.table}>
      <h3 className="mt-1 mb-1 text-xs font-medium">
        {metricLabel(labels, metric)}
      </h3>
      <p className="text-muted-foreground">
        {labels.rangeSummary.replace("{min}", amount(minimum)).replace("{max}", amount(maximum))}
      </p>
      <div className="mt-2">{table(points, metricLabel(labels, metric))}</div>
      {relatedMetrics?.map((related) => (
        <section
          key={related.metric}
          className="mt-4"
          data-testid={priceHistoryTestIds.metricTable(related.metric!)}
        >
          <h3 className="mb-1 font-medium">{metricLabel(labels, related.metric)}</h3>
          <div className="max-w-full overflow-x-auto" tabIndex={0}>
            <table className="min-w-full border-collapse text-left text-xs">
              <caption className="sr-only">{`${siteName} · ${modelName} · ${metricLabel(labels, related.metric)} · ${window}`}</caption>
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th scope="col" className="px-2 py-1 font-medium">{labels.date}</th>
                  <th scope="col" className="px-2 py-1 font-medium">{labels.amount}</th>
                  <th scope="col" className="px-2 py-1 font-medium">{labels.change}</th>
                  <th scope="col" className="px-2 py-1 font-medium">{labels.evidence}</th>
                </tr>
              </thead>
              <tbody>
                {related.points.map((point, index) => (
                  <tr key={point.observedAt} className="border-b last:border-0">
                    <td className="px-2 py-1 font-mono whitespace-nowrap">
                      <time dateTime={point.observedAt}>{date(point.observedAt)}</time>
                    </td>
                    <td className="px-2 py-1 font-mono tabular-nums">{amount(point.amount)}</td>
                    <td className="px-2 py-1 font-mono whitespace-nowrap tabular-nums">
                      {changeLabel(index, related.points)}
                    </td>
                    <td className="px-2 py-1">
                      {labels.evidenceLevels?.[point.evidenceLevel] ?? point.evidenceLevel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

export function PriceHistorySummary({
  history,
  currency,
  locale,
  labels,
  siteName,
  modelName,
  window,
  compact = false,
  variant = "details",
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
  variant?: "details" | "inline" | "chart";
  tableId?: string;
}) {
  const detailsRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activePoint, setActivePoint] = useState<number | null>(null);
  const gradientId = useId().replace(/[:]/g, "");
  useEffect(() => {
    if (!tableId) return;
    const openLinkedTable = () => {
      const targetId = decodeURIComponent(new URL(document.URL).hash.slice(1));
      if (targetId !== tableId) return;
      setOpen(true);
    };
    openLinkedTable();
    globalThis.window.addEventListener("hashchange", openLinkedTable);
    return () => globalThis.window.removeEventListener("hashchange", openLinkedTable);
  }, [tableId]);

  if (!history || !labels || history.status === "unavailable" ||
    history.status === "price_mismatch" && !history.metric) return null;
  const text = ({
    available: labels.available, single: labels.single, empty: labels.empty,
    unavailable: labels.unavailable, conflict: labels.conflict, not_chartable: labels.not_chartable,
    price_mismatch: labels.price_mismatch,
  } as const)[history.status];
  const points = history.points;
  const amount = (value: number) => formatAmount(value, currency, locale);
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
  const area = path ? `${path} L${xFor(points.at(-1)!.observedAt)} 34 L${xFor(points[0]!.observedAt)} 34 Z` : undefined;
  const direction = history.direction ? ({
    up: labels.up, down: labels.down, flat: labels.flat, new: labels.newPrice, free: labels.free,
  } as const)[history.direction] : undefined;
  const percent = history.percentChange === undefined || history.percentChange === null ? ""
    : Math.abs(history.percentChange) < 0.05 ? " <0.1%" : ` ${Math.abs(history.percentChange).toFixed(1)}%`;
  const trendLabel = `${text}${direction ? ` · ${direction}` : ""}${percent}`;
  const metricLabelText = metricLabel(labels, history.metric);
  const date = (value: string) => new Intl.DateTimeFormat(
    locale === "zh-cn" ? "zh-CN" : "en-US", { dateStyle: "medium", timeZone: "UTC" },
  ).format(new Date(value));
  const ariaLabel = [
    siteName, modelName, metricLabelText, window, trendLabel, labels.records.replace("{count}", String(points.length)),
    points.length ? `${amount(points[0]!.amount)} ${date(points[0]!.observedAt)} → ${amount(points.at(-1)!.amount)} ${date(points.at(-1)!.observedAt)}` : "",
    history.latestObservedAt ? date(history.latestObservedAt) : "",
  ].filter(Boolean).join(" · ");
  const readoutIndex = activePoint === null
    ? points.length - 1
    : Math.max(0, Math.min(activePoint, points.length - 1));
  const readout = points[readoutIndex];
  const openTable = () => setOpen(true);

  return (
    <div className="mt-2 text-xs" data-testid={priceHistoryTestIds.summary}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {points.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <svg
              viewBox="0 0 100 34"
              role="group"
              aria-label={ariaLabel}
              data-testid={priceHistoryTestIds.chart}
              className={`h-9 w-32 shrink-0 ${history.stale === "outdated" ? "opacity-60" : ""}`}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="var(--brand)" stopOpacity="0.22" />
                  <stop offset="1" stopColor="var(--brand)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {area && <path d={area} fill={`url(#${gradientId})`} />}
              {points.length === 1 && <path d="M45 17 H55" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />}
              {path && <path d={path} fill="none" stroke="currentColor" strokeWidth="2"
                strokeDasharray={history.stale === "outdated" ? "3 2" : undefined} vectorEffect="non-scaling-stroke"
                className={history.stale === "outdated" ? "text-muted-foreground" : "text-brand"} />}
              {points.map((point, index) => (
                <circle
                  key={point.observedAt}
                  cx={xFor(point.observedAt)}
                  cy={yFor(point.amount)}
                  r={index === readoutIndex ? 2.8 : 1.8}
                  fill="currentColor"
                  role="button"
                  tabIndex={0}
                  aria-label={`${date(point.observedAt)} · ${amount(point.amount)} · ${
                    labels.evidenceLevels?.[point.evidenceLevel] ?? point.evidenceLevel
                  }`}
                  onMouseEnter={() => setActivePoint(index)}
                  onMouseLeave={() => setActivePoint(null)}
                  onFocus={() => setActivePoint(index)}
                  onBlur={() => setActivePoint(null)}
                  onPointerDown={() => setActivePoint(index)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight") {
                      event.preventDefault();
                      setActivePoint(Math.min(index + 1, points.length - 1));
                    } else if (event.key === "ArrowLeft") {
                      event.preventDefault();
                      setActivePoint(Math.max(index - 1, 0));
                    }
                  }}
                  className={`${index === readoutIndex ? "text-brand" : "text-muted-foreground"} cursor-pointer outline-none focus-visible:stroke-2 focus-visible:stroke-focus`}
                />
              ))}
            </svg>
            {readout && (
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums" data-testid={priceHistoryTestIds.readout}>
                {date(readout.observedAt)} · {amount(readout.amount)} ·{" "}
                {labels.evidenceLevels?.[readout.evidenceLevel] ?? readout.evidenceLevel}
              </span>
            )}
          </div>
        )}
        <span className="font-medium" data-testid={priceHistoryTestIds.trend}>{trendLabel}</span>
        {points.length > 1 && <span className="font-mono tabular-nums text-muted-foreground">{amount(points.at(-2)!.amount)} → {amount(points.at(-1)!.amount)}</span>}
        {history.stale !== "fresh" && <span className="text-warning">{history.stale === "aging" ? labels.aging : labels.outdated}</span>}
        {(history.currencyChanged || history.unitChanged) && <span className="text-muted-foreground">{labels.noConversion}</span>}
        {points.length > 0 && <span className="text-muted-foreground">{labels.records.replace("{count}", String(points.length))}</span>}
        {open && variant === "inline" && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-[10px] font-medium text-muted-foreground hover:text-foreground"
          >
            {labels.table}
          </button>
        )}
      </div>
      {variant === "chart" ? null : variant === "details" ? (
        <details
          open={open}
          onToggle={(event) => setOpen(event.currentTarget.open)}
          className="mt-2"
          data-testid={priceHistoryTestIds.details}
        >
          <summary
            data-testid={priceHistoryTestIds.toggle}
            className="min-h-9 w-fit cursor-pointer py-1.5 text-muted-foreground underline-offset-2 hover:underline"
            onClick={(event) => {
              event.preventDefault();
              setOpen((value) => !value);
            }}
          >
            {labels.table}
          </summary>
          {open && (
            <HistoryTable
              points={points}
              relatedMetrics={history.relatedMetrics}
              labels={labels}
              currency={currency}
              locale={locale}
              siteName={siteName}
              modelName={modelName}
              window={window}
              tableId={tableId}
              detailsRef={detailsRef}
              metric={history.metric}
            />
          )}
        </details>
      ) : (
        <>
          {!open && (
            <button
              type="button"
              onClick={openTable}
              aria-expanded={open}
              data-testid={priceHistoryTestIds.expand}
              className="mt-1.5 inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[10.5px] font-medium text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              {labels.table}
              <span aria-hidden="true">▾</span>
            </button>
          )}
          {open && (
            <HistoryTable
              points={points}
              relatedMetrics={history.relatedMetrics}
              labels={labels}
              currency={currency}
              locale={locale}
              siteName={siteName}
              modelName={modelName}
              window={window}
              tableId={tableId}
              metric={history.metric}
            />
          )}
        </>
      )}
      {compact && null}
    </div>
  );
}

export function PriceHistoryObservations({
  history,
  currency,
  locale,
  labels,
  siteName,
  modelName,
  window,
  tableId,
}: {
  history: PriceHistoryResult;
  currency?: string;
  locale: LocaleCode;
  labels: PriceHistoryLabels;
  siteName: string;
  modelName: string;
  window: string;
  tableId?: string;
}) {
  return (
    <HistoryTable
      points={history.points}
      relatedMetrics={history.relatedMetrics}
      labels={labels}
      currency={currency}
      locale={locale}
      siteName={siteName}
      modelName={modelName}
      window={window}
      tableId={tableId}
      metric={history.metric}
    />
  );
}
