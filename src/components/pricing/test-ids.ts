export const priceHistoryTestIds = {
  summary: "price-history-summary",
  chart: "price-history-chart",
  trend: "price-history-trend",
  table: "price-history-table",
  metricTable: (metric: string) => `price-history-metric-${metric}`,
  modelAnchor: (modelKey: string, routeModelId: string) => `model-price-${modelKey}-${routeModelId}`,
  tableAnchor: (modelKey: string, routeModelId: string) => `price-history-table-${modelKey}-${routeModelId}`,
  rangeForm: "price-history-range",
} as const;
