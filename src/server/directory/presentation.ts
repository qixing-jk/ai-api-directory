import type { LocaleCode } from "~/i18n/locales";
import type { PublicDirectorySiteDto } from "~/contracts/public/directory";
import { loadMessages } from "~/i18n/messages";
import type {
  DirectoryViewModel,
  SiteDetailViewModel,
} from "~/view-models/directory";
import { loadPublicDirectory } from "./published-source";
import { normalizeCapabilities } from "~/contracts/public/directory-filters";
import { isDirectlyComparableOffer, summarizeDirectoryPrices } from "~/domain/directory/model-pricing";
import { buildPriceHistory, type PriceHistoryMetric, type PriceHistoryWindow, type RoutePriceHistory } from "~/domain/directory/price-history";
import { readPublishedObservationPriceHistory } from "~/server/observations/runtime-store";

// Protocol labels describe the listed endpoints and come from their reviewed public docs.
export const endpointProtocols: Partial<
  Record<string, SiteDetailViewModel["protocol"]>
> = {
  openai: "openai",
  anthropic: "anthropic_messages",
  "google-gemini": "openai_compatible",
  openrouter: "openai_compatible",
  deepseek: "openai_compatible",
  siliconflow: "openai_compatible",
  groq: "openai_compatible",
  "together-ai": "openai_compatible",
};

export async function readDirectoryViewModel(
  locale: LocaleCode,
): Promise<DirectoryViewModel> {
  const [{ directory }, messages] = await Promise.all([
    loadPublicDirectory(),
    loadMessages(locale),
  ]);
  return {
    exportJson: JSON.stringify(directory, null, 2),
    imports: directory.sites.map((site) => ({
      site,
      json: JSON.stringify({ ...directory, sites: [site] }, null, 2),
    })),
    sites: directory.sites.map((site) => buildSiteViewModel(site, messages, directory.generatedAt)),
  };
}

export async function readSiteDetailViewModel(
  locale: LocaleCode,
  slug: string,
  window: PriceHistoryWindow = "90d",
): Promise<SiteDetailViewModel | null> {
  const [{ directory, sources }, messages, history] = await Promise.all([
    loadPublicDirectory(),
    loadMessages(locale),
    readPublishedObservationPriceHistory(),
  ]);
  const site = directory.sites.find((entry) => entry.slug === slug);
  if (!site) return null;
  const modelSiteCounts = new Map<string, number>();
  for (const entry of directory.sites) {
    for (const modelKey of new Set((entry.models ?? []).map((item) => item.modelKey))) modelSiteCounts.set(modelKey, (modelSiteCounts.get(modelKey) ?? 0) + 1);
  }
  return {
    ...buildSiteViewModel(site, messages),
    priceHistoryRange: window,
    protocol:
      site.verificationStatus === "official_docs"
        ? endpointProtocols[slug]
        : undefined,
    allApiHub: site.allApiHub,
    endpoints: [
      { kind: "api", url: site.apiBaseUrl },
      { kind: "console", url: site.consoleUrl },
      { kind: "homepage", url: site.homepageUrl },
    ],
    sources: sources.get(slug) ?? [],
    importJson: JSON.stringify({ ...directory, sites: [site] }, null, 2),
    importSite: site,
    models: (site.models ?? []).map((item) => ({
      ...item,
      capabilities: normalizeCapabilities(item.capabilities),
      siteCount: modelSiteCounts.get(item.modelKey) ?? 1,
      priceHistory: historyFor(history, item, slug, window, directory.generatedAt),
    })),
  };
}

function historyFor(
  history: readonly RoutePriceHistory[],
  model: NonNullable<PublicDirectorySiteDto["models"]>[number],
  siteSlug: string,
  window: PriceHistoryWindow,
  referenceAt: string,
) {
  const route = history.find((record) => record.siteSlug === siteSlug && record.modelKey === model.modelKey && record.routeModelId === model.routeModelId);
  const observations = (route?.series ?? []).flatMap((series) => series.points.map((point) => ({
    currency: series.currency,
    billingUnit: series.billingUnit,
    isComparableTokenPrice: series.crossSiteComparable,
    observedAt: point.observedAt,
    evidenceLevel: point.evidenceLevel,
    [series.metric]: point.amount,
  })));
  if (route?.quality === "conflict") return { status: "conflict" as const, points: [], hasTrend: false, currencyChanged: false, unitChanged: false, stale: "fresh" as const };
  const primary = buildPriceHistory(observations, model.price, window, referenceAt);
  const relatedMetrics = [...new Set((route?.series ?? []).map(({ metric }) => metric))]
    .filter((metric) => metric !== primary.metric)
    .map((metric) => buildPriceHistory(observations, model.price, window, referenceAt, metric as PriceHistoryMetric))
    .filter(({ points }) => points.length > 0)
    .map(({ status, metric, points, direction, delta, percentChange }) => ({ status, metric, points, direction, delta, percentChange }));
  return relatedMetrics.length ? { ...primary, relatedMetrics } : primary;
}

export function buildSiteViewModel(
  site: PublicDirectorySiteDto,
  messages: Awaited<ReturnType<typeof loadMessages>>,
  referenceAt = site.updatedAt,
) {
  const summaries: Record<string, string> = messages.Directory.summaries;
  const pricing = summarizeDirectoryPrices((site.models ?? []).flatMap((model) => model.price ? [model.price] : []), referenceAt);
  return {
    slug: site.slug,
    name: site.name,
    summary: summaries[site.slug] ?? messages.Directory.summaryUnavailable,
    hostname: new URL(site.homepageUrl).hostname,
    apiBaseUrl: site.apiBaseUrl,
    searchText:
      `${site.name} ${site.slug} ${site.homepageUrl} ${site.apiBaseUrl} ${site.consoleUrl} ${(site.models ?? []).map((model) => `${model.modelKey} ${model.displayName} ${model.family} ${model.routeModelId}`).join(" ")}`.toLowerCase(),
    category: site.siteCategory,
    hubSupport: site.allApiHub.supportStatus,
    verification: site.verificationStatus,
    updatedAt: site.updatedAt,
    updatedDate: site.updatedAt.slice(0, 10),
    modelCount: new Set((site.models ?? []).map((model) => model.modelKey)).size,
    lowestComparableInput: pricing.lowestComparableInput,
    capabilities: normalizeCapabilities((site.models ?? []).flatMap((model) => model.capabilities)),
    comparableModelCount: new Set((site.models ?? []).filter((model) => isDirectlyComparableOffer(model.price)).map((model) => model.modelKey)).size,
    hasNonComparablePrices: (site.models ?? []).some((model) => Boolean(model.price) && !isDirectlyComparableOffer(model.price)),
    pricing,
  };
}
