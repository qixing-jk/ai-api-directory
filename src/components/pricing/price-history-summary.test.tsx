import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { PriceHistoryResult } from "~/domain/directory/price-history";
import { PriceHistoryObservations, PriceHistorySummary } from "./price-history-summary";
import { priceHistoryTestIds as ids } from "./test-ids";

const labels = {
  available: "History available",
  single: "One observation",
  empty: "No observations in this range",
  unavailable: "History unavailable",
  conflict: "Conflicting observations",
  not_chartable: "This price cannot be charted",
  price_mismatch: "Current price differs from the history",
  up: "Increasing",
  down: "Decreasing",
  flat: "Unchanged",
  newPrice: "New price",
  free: "Free",
  aging: "Aging data",
  outdated: "Outdated data",
  records: "{count} records",
  table: "View table",
  date: "Date",
  amount: "Amount",
  noConversion: "Values are not converted",
  inputMetric: "Input price",
  outputMetric: "Output price",
  requestMetric: "Request fee",
  change: "Change",
  evidence: "Evidence",
  rangeSummary: "From {min} to {max}",
  sampling: "Sampled",
  evidenceLevels: { listed: "Listed" },
};

const firstPoint = {
  observedAt: "2026-10-01T00:00:00.000Z",
  amount: 1,
  evidenceLevel: "listed" as const,
};
const latestPoint = {
  observedAt: "2026-12-01T00:00:00.000Z",
  amount: 1.0002,
  evidenceLevel: "listed" as const,
};

const available: PriceHistoryResult = {
  status: "available",
  points: [firstPoint, latestPoint],
  hasTrend: true,
  latestObservedAt: latestPoint.observedAt,
  metric: "inputPer1M",
  currencyChanged: true,
  unitChanged: true,
  direction: "up",
  delta: latestPoint.amount - firstPoint.amount,
  percentChange: 0.02,
  stale: "aging",
  relatedMetrics: [{
    status: "single",
    metric: "outputPer1M",
    points: [{ ...latestPoint, amount: 2 }],
  }],
};

function renderSummary(
  history: PriceHistoryResult | undefined,
  options: Partial<Parameters<typeof PriceHistorySummary>[0]> = {},
) {
  return render(
    <PriceHistorySummary
      history={history}
      currency="USD"
      locale="en"
      labels={labels}
      siteName="OpenAI"
      modelName="Example model"
      window="90d"
      {...options}
    />,
  );
}

describe("price history summary", () => {
  it("hides history without display labels or for unavailable and unclassified prices", () => {
    const { rerender } = renderSummary(undefined);
    expect(screen.queryByTestId(ids.summary)).not.toBeInTheDocument();

    rerender(<PriceHistorySummary
      history={available}
      locale="en"
      siteName="OpenAI"
      modelName="Example model"
      window="90d"
    />);
    expect(screen.queryByTestId(ids.summary)).not.toBeInTheDocument();

    for (const history of [
      { ...available, status: "unavailable" as const },
      { ...available, status: "price_mismatch" as const, metric: undefined },
    ]) {
      renderSummary(history);
      expect(screen.queryByTestId(ids.summary)).not.toBeInTheDocument();
    }
  });

  it("renders trend, stale and conversion states, navigates the chart, and opens related tables", async () => {
    const user = userEvent.setup();
    renderSummary(available, { tableId: "history-table", compact: true, variant: "inline" });

    expect(screen.getByTestId(ids.chart)).toHaveAttribute(
      "aria-label",
      expect.stringContaining("History available · Increasing <0.1%"),
    );
    expect(screen.getByText("Aging data")).toBeVisible();
    expect(screen.getByText("Values are not converted")).toBeVisible();
    expect(screen.getByTestId(ids.readout)).toHaveTextContent("$1.0002");

    const latestDatum = screen.getByRole("button", { name: /Dec 1, 2026/ });
    fireEvent.keyDown(latestDatum, { key: "ArrowLeft" });
    expect(screen.getByTestId(ids.readout)).toHaveTextContent("$1.00");
    fireEvent.keyDown(latestDatum, { key: "ArrowRight" });
    expect(screen.getByTestId(ids.readout)).toHaveTextContent("$1.0002");

    await user.click(screen.getByTestId(ids.expand));
    expect(screen.getByTestId(ids.table)).toBeVisible();
    expect(screen.getByTestId(ids.metricTable("outputPer1M"))).toBeVisible();
    expect(screen.getByText("From $1.00 to $1.0002")).toBeVisible();
    expect(screen.getAllByText("Listed").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("cell", { name: /\+/ }).length).toBeGreaterThan(0);
  });

  it("renders empty, conflict, mismatch, and non-chartable states without a graph", async () => {
    const user = userEvent.setup();
    const states: PriceHistoryResult[] = [
      { ...available, status: "empty", points: [], direction: undefined, relatedMetrics: undefined },
      { ...available, status: "conflict", points: [], direction: undefined, relatedMetrics: undefined },
      { ...available, status: "price_mismatch" },
      { ...available, status: "not_chartable", points: [], direction: undefined, relatedMetrics: undefined },
      { ...available, status: "single", points: [latestPoint], direction: "new", stale: "outdated" },
      { ...available, status: "single", points: [latestPoint], direction: "free", currencyChanged: false, unitChanged: false },
      { ...available, status: "single", points: [latestPoint], direction: "flat", percentChange: null },
      { ...available, status: "single", points: [latestPoint], direction: "down", percentChange: -2 },
    ];

    for (const history of states) {
      const { unmount } = renderSummary(history, { variant: "chart", currency: undefined });
      expect(screen.getByTestId(ids.summary)).toBeVisible();
      if (history.points.length) expect(screen.getByTestId(ids.chart)).toBeVisible();
      else expect(screen.queryByTestId(ids.chart)).not.toBeInTheDocument();
      expect(screen.queryByTestId(ids.expand)).not.toBeInTheDocument();
      expect(screen.getByTestId(ids.trend)).toBeVisible();
      unmount();
    }

    renderSummary({ ...available, status: "single", points: [latestPoint], direction: "flat" }, {
      variant: "inline",
    });
    await user.click(screen.getByTestId(ids.expand));
    expect(screen.getByTestId(ids.table)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "View table" }));
    expect(screen.queryByTestId(ids.table)).not.toBeInTheDocument();
  });

  it("opens a linked details table and renders observations directly", () => {
    window.history.replaceState(null, "", "/en/models/example#history-table");
    const { rerender } = renderSummary(available, { variant: "details", tableId: "history-table" });
    expect(screen.getByTestId(ids.table)).toBeVisible();
    expect(screen.getByTestId(ids.metricTable("outputPer1M"))).toBeVisible();

    window.history.replaceState(null, "", "/en/models/example#other-table");
    fireEvent(window, new Event("hashchange"));
    expect(screen.queryByTestId(ids.table)).toBeInTheDocument();

    rerender(
      <PriceHistoryObservations
        history={available}
        currency="USD"
        locale="zh-cn"
        labels={labels}
        siteName="OpenAI"
        modelName="Example model"
        window="all"
      />,
    );
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getAllByText(/2026年/).length).toBeGreaterThan(0);
  });
});
