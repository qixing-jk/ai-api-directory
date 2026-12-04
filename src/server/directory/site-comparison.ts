import { cache } from "react";
import { createTranslator } from "next-intl";
import type { LocaleCode } from "~/i18n/locales";
import { getLocaleByCode } from "~/i18n/locales";
import { normalizeCapabilities } from "~/contracts/public/directory-filters";
import {
  readSiteComparisonQuery,
  writeSiteComparisonQuery,
  type SiteComparisonQuery,
} from "~/contracts/public/site-comparison";
import {
  buildModelCoverage,
  latestObservation,
  summarizeSitePricing,
  type ModelCoverageCell,
  type SitePricingSummary,
} from "~/domain/directory/site-comparison";
import { classifyObservationFreshness } from "~/domain/directory/model-pricing";
import { loadMessages } from "~/i18n/messages";
import { comparePath } from "~/seo/site-comparison";
import { buildAbsoluteUrl, localizedPath } from "~/seo/url";
import type {
  CompareCellViewModel,
  CompareNoteViewModel,
  CompareRowViewModel,
  CompareSectionViewModel,
  CompareSiteViewModel,
  ComparisonChoice,
  ComparisonPreset,
  ModelCoverageCellViewModel,
  ModelCoverageRowViewModel,
  SiteComparisonContext,
  SiteComparisonViewModel,
} from "~/view-models/site-comparison";
import { buildSiteViewModel, endpointProtocols } from "./presentation";
import { loadPublicDirectory } from "./published-source";

type Messages = Awaited<ReturnType<typeof loadMessages>>;

function siteTranslator(locale: string, messages: Messages) {
  return createTranslator({ locale, messages, namespace: "SiteCompare" });
}

type Translate = ReturnType<typeof siteTranslator>;

function money(locale: string, currency: string, amount: number) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(amount);
}

function latestObservedFreshness(
  site: { models?: readonly { price?: { observedAt: string } }[] },
  referenceAt: string,
) {
  const observed = latestObservation(
    (site.models ?? []).map((model) => model.price?.observedAt),
  );
  return observed
    ? classifyObservationFreshness(observed, referenceAt)
    : undefined;
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url.replace(/^[a-z]+:\/\//, "").split("/")[0] ?? url;
  }
}

function sameRow(values: CompareCellViewModel[]) {
  if (values.length < 2) return false;
  const signatures = values.map(
    (value) =>
      `${value.display ?? ""}\u0000${value.secondary ?? ""}\u0000${value.missing ? "1" : "0"}`,
  );
  return signatures.every((signature) => signature === signatures[0]);
}

function row(
  key: string,
  label: string,
  values: CompareCellViewModel[],
  hint?: string,
): CompareRowViewModel {
  return { key, label, hint, values, same: sameRow(values) };
}

function missing(display = "—", secondary?: string): CompareCellViewModel {
  return { display, secondary, missing: true, tone: "muted" };
}

function priceCell(
  t: Translate,
  locale: string,
  summary: SitePricingSummary,
): CompareCellViewModel {
  if (!summary.lowestInput) return missing(t("value.noComparable"));
  const { amount, currency, age } = summary.lowestInput;
  return {
    display: `${money(locale, currency, amount)} ${t("value.per1m")}`,
    secondary:
      age === "outdated"
        ? t("value.outdated")
        : age === "aging"
          ? t("value.aging")
          : undefined,
    tone: age === "fresh" ? "default" : "warning",
  };
}

function rangeCell(
  t: Translate,
  locale: string,
  summary: SitePricingSummary,
  which: "input" | "output",
): CompareCellViewModel {
  const value = which === "input" ? summary.inputRange : summary.outputRange;
  if (!value) return missing(t("value.noComparable"));
  return {
    display: t("value.range", {
      min: money(locale, value.currency, value.min),
      max: money(locale, value.currency, value.max),
    }),
  };
}

function groupedNotes(
  sites: CompareSiteViewModel[],
  pick: (site: CompareSiteViewModel) => { label: string; body: string },
): CompareNoteViewModel[] {
  const grouped = new Map<string, CompareNoteViewModel>();
  for (const site of sites) {
    const { label, body } = pick(site);
    const entry = grouped.get(label) ?? { label, body, siteCount: 0 };
    entry.siteCount += 1;
    grouped.set(label, entry);
  }
  return [...grouped.values()].sort(
    (left, right) => right.siteCount - left.siteCount,
  );
}

function buildSections(
  messages: Messages,
  t: Translate,
  locale: string,
  sites: CompareSiteViewModel[],
): CompareSectionViewModel[] {
  const join = locale === "zh-CN" ? "、" : ", ";
  const glanceRows = [
    row("website", t("row.website"), sites.map((site) => ({ display: site.hostname }))),
    row("category", t("row.category"), sites.map((site) => ({ display: site.categoryLabel }))),
    row(
      "hub",
      t("row.hub"),
      sites.map((site) => ({
        display: site.hubLabel,
        tone: site.hubSupport === "unknown" ? "muted" : "default",
      })),
    ),
    row(
      "verification",
      t("row.verification"),
      sites.map((site) => ({
        display: site.verificationLabel,
        tone: site.verification === "unverified" ? "muted" : "default",
      })),
    ),
    row(
      "models",
      t("row.models"),
      sites.map((site) =>
        site.hasModels
          ? {
              display: t("value.models", { count: site.modelCount }),
              secondary: t("value.comparable", {
                count: site.comparableModelCount,
              }),
            }
          : missing(t("value.noModels")),
      ),
    ),
    row(
      "lowestInput",
      t("row.lowestInput"),
      sites.map((site) =>
        site.hasModels ? priceCell(t, locale, site.pricing) : missing(),
      ),
      t("hint.lowestInput"),
    ),
    row(
      "latestObserved",
      t("row.latestObserved"),
      sites.map((site) =>
        site.pricing.latestObservedAt
          ? {
              display: site.pricing.latestObservedAt.slice(0, 10),
              secondary:
                site.latestObservedFreshness === "outdated"
                  ? t("value.outdated")
                  : site.latestObservedFreshness === "aging"
                    ? t("value.aging")
                    : undefined,
              tone:
                site.latestObservedFreshness === "fresh" ? "default" : "warning",
            }
          : missing(),
      ),
    ),
  ];

  const endpointRows = [
    row(
      "apiBase",
      t("row.apiBase"),
      sites.map((site) => {
        const url = site.endpoints.find(({ kind }) => kind === "api")?.url;
        return url
          ? {
              display: url,
              href: url,
              linkKind: "external" as const,
              copyText: url,
              copyLabel: t("copyAddress"),
            }
          : missing();
      }),
    ),
    row(
      "protocol",
      t("row.protocol"),
      sites.map((site) =>
        site.protocolLabel ? { display: site.protocolLabel } : missing(),
      ),
    ),
    row(
      "console",
      t("row.console"),
      sites.map((site) => {
        const url = site.endpoints.find(({ kind }) => kind === "console")?.url;
        return url ? { display: url, href: url, linkKind: "external" as const } : missing();
      }),
    ),
    row(
      "homepage",
      t("row.homepage"),
      sites.map((site) => {
        const url = site.endpoints.find(({ kind }) => kind === "homepage")?.url;
        return url ? { display: url, href: url, linkKind: "external" as const } : missing();
      }),
    ),
    row(
      "auth",
      t("row.auth"),
      sites.map((site) => (site.authType ? { display: site.authType } : missing())),
    ),
    row(
      "adapter",
      t("row.adapter"),
      sites.map((site) => (site.adapterType ? { display: site.adapterType } : missing())),
    ),
    row(
      "importBehavior",
      t("row.importBehavior"),
      sites.map((site) => ({
        display: t(`value.importBehavior.${site.hubSupport}`),
        tone: site.hubSupport === "unknown" ? "muted" : "default",
      })),
    ),
  ];

  const verificationRows = [
    row(
      "reviewed",
      t("row.reviewed"),
      sites.map((site) => ({
        display: site.updatedDate,
        secondary:
          site.reviewFreshness === "outdated"
            ? t("value.outdated")
            : site.reviewFreshness === "aging"
              ? t("value.aging")
              : undefined,
        tone: site.reviewFreshness === "fresh" ? "default" : "warning",
      })),
      t("hint.reviewed"),
    ),
    row(
      "sources",
      t("row.sources"),
      sites.map((site) =>
        site.sources.length === 0
          ? missing()
          : {
              display: `${t("value.sources", { count: site.sources.length })} · ${hostnameOf(site.sources[0]!)}`,
              details: site.sources.map((url) => ({ label: url, href: url })),
            },
      ),
    ),
  ];

  const modelRows = [
    row(
      "inputRange",
      t("row.inputRange"),
      sites.map((site) =>
        site.hasModels ? rangeCell(t, locale, site.pricing, "input") : missing(),
      ),
      t("hint.range"),
    ),
    row(
      "outputRange",
      t("row.outputRange"),
      sites.map((site) =>
        site.hasModels ? rangeCell(t, locale, site.pricing, "output") : missing(),
      ),
      t("hint.range"),
    ),
    row(
      "currencies",
      t("row.currencies"),
      sites.map((site) =>
        site.pricing.extraCurrencies.length === 0
          ? missing()
          : {
              display: t("value.extraCurrencies", {
                currencies: site.pricing.extraCurrencies
                  .map(({ currency }) => currency)
                  .join(" · "),
              }),
            },
      ),
    ),
    row(
      "families",
      t("row.families"),
      sites.map((site) =>
        site.families.length === 0
          ? missing()
          : { display: site.families.join(join) },
      ),
    ),
    row(
      "capabilities",
      t("row.capabilities"),
      sites.map((site) =>
        site.capabilities.length === 0
          ? missing()
          : {
              display: site.capabilities
                .map((capability) =>
                  capability in messages.Directory.modelCapabilities
                    ? messages.Directory.modelCapabilities[
                        capability as keyof typeof messages.Directory.modelCapabilities
                      ]
                    : capability,
                )
                .join(join),
            },
      ),
    ),
    row(
      "pricingNotes",
      t("row.pricingNotes"),
      sites.map((site) => {
        if (!site.hasModels) return missing();
        if (site.pricing.hasReferencePriceOnly) {
          return { display: t("value.referenceOnly"), tone: "warning" as const };
        }
        const reference = (site.importSite.models ?? []).some(
          (model) =>
            model.price !== undefined &&
            (!model.price.isComparableTokenPrice ||
              model.price.billingUnit !== "per_1m_tokens"),
        );
        return reference
          ? {
              display: t("value.referencePriceMixed"),
              tone: "warning" as const,
            }
          : missing();
      }),
    ),
  ];

  return [
    {
      key: "glance",
      title: t("section.glance"),
      rows: glanceRows,
      sameRowCount: glanceRows.filter((entry) => entry.same).length,
      notes: groupedNotes(sites, (site) => ({
        label: site.hubLabel,
        body: messages.Directory.hubNotes[site.hubSupport],
      })),
    },
    {
      key: "endpoints",
      title: t("section.endpoints"),
      rows: endpointRows,
      sameRowCount: endpointRows.filter((entry) => entry.same).length,
      notes: [],
    },
    {
      key: "verification",
      title: t("section.verification"),
      rows: verificationRows,
      sameRowCount: verificationRows.filter((entry) => entry.same).length,
      notes: groupedNotes(sites, (site) => ({
        label: site.verificationLabel,
        body: messages.Directory.verificationNotes[site.verification],
      })),
    },
    {
      key: "models",
      title: t("section.models"),
      rows: modelRows,
      sameRowCount: modelRows.filter((entry) => entry.same).length,
      notes: [],
    },
  ];
}

function billingLabel(messages: Messages, unit?: string) {
  switch (unit) {
    case "per_1m_tokens":
      return messages.Directory.modelBilling.perMillionTokens;
    case "per_request":
      return messages.Directory.modelBilling.perRequest;
    case "minimum_recharge":
      return messages.Directory.modelBilling.minimumRecharge;
    case "ratio_multiplier":
      return messages.Directory.modelBilling.ratioMultiplier;
    default:
      return messages.Directory.modelBilling.unknown;
  }
}

function coverageCell(
  messages: Messages,
  t: Translate,
  locale: string,
  cell: ModelCoverageCell,
): ModelCoverageCellViewModel {
  if (!cell.offered) {
    return {
      offered: false,
      primary: "—",
      notOfferedLabel: t("value.notOffered"),
      tone: "muted",
    };
  }
  if (cell.status === "comparable" && cell.currency) {
    const input =
      cell.inputPer1M === undefined
        ? undefined
        : `${money(locale, cell.currency, cell.inputPer1M)} ${t("value.inputShort")}`;
    const output =
      cell.outputPer1M === undefined
        ? undefined
        : `${money(locale, cell.currency, cell.outputPer1M)} ${t("value.outputShort")}`;
    return {
      offered: true,
      primary: input ?? output,
      secondary: input && output ? output : undefined,
      unitLabel: t("value.per1m"),
      tone: "default",
      freshness: cell.freshness,
      lowest: cell.lowest,
      routeCount: cell.routeCount,
    };
  }
  if (cell.status === "nonComparable") {
    const amount =
      cell.requestFee ??
      cell.inputPer1M ??
      cell.outputPer1M ??
      cell.minimumRecharge;
    const billing = billingLabel(messages, cell.billingUnit);
    return {
      offered: true,
      primary:
        amount === undefined
          ? billing
          : cell.billingUnit === "per_1m_tokens"
            ? `${cell.currency ? money(locale, cell.currency, amount) : amount} ${billing}`
            : `${cell.currency ? money(locale, cell.currency, amount) : amount} · ${billing}`,
      secondary: t("value.notComparable"),
      tone: "warning",
      freshness: cell.freshness,
      routeCount: cell.routeCount,
    };
  }
  return {
    offered: true,
    primary: t("value.noPublicPrice"),
    tone: "muted",
    routeCount: cell.routeCount,
  };
}

function buildPresets(
  sites: readonly { slug: string; name: string; models?: readonly { modelKey: string }[] }[],
): ComparisonPreset[] {
  const modelKeys = new Map<string, Set<string>>();
  for (const site of sites) {
    modelKeys.set(
      site.slug,
      new Set((site.models ?? []).map((model) => model.modelKey)),
    );
  }
  const pairs: ComparisonPreset[] = [];
  for (let left = 0; left < sites.length; left += 1) {
    for (let right = left + 1; right < sites.length; right += 1) {
      const leftKeys = modelKeys.get(sites[left]!.slug)!;
      const rightKeys = modelKeys.get(sites[right]!.slug)!;
      let shared = 0;
      for (const key of leftKeys) if (rightKeys.has(key)) shared += 1;
      pairs.push({
        slugs: [sites[left]!.slug, sites[right]!.slug],
        names: [sites[left]!.name, sites[right]!.name],
        sharedModelCount: shared,
      });
    }
  }
  return pairs
    .filter((pair) => pair.sharedModelCount > 0)
    .sort(
      (left, right) =>
        right.sharedModelCount - left.sharedModelCount ||
        left.names[0]!.localeCompare(right.names[0]!) ||
        left.names[1]!.localeCompare(right.names[1]!),
    )
    .slice(0, 3);
}

/**
 * Reads the public directory once and builds the comparison for the requested
 * slugs. Returns a context even when no site is selected so the page can
 * render the empty slot workspace.
 */
export async function readSiteComparisonContext(
  locale: LocaleCode,
  params: URLSearchParams,
): Promise<SiteComparisonContext> {
  const [{ directory, sources }, messages] = await Promise.all([
    loadPublicDirectory(),
    loadMessages(locale),
  ]);
  const directorySites = new Map(directory.sites.map((site) => [site.slug, site]));
  const query = readSiteComparisonQuery(params, (slug) =>
    directorySites.has(slug),
  );
  const choices: ComparisonChoice[] = directory.sites.map((site) => {
    const hostname = hostnameOf(site.homepageUrl);
    const categoryLabel = messages.Directory.categories[site.siteCategory];
    return {
      slug: site.slug,
      name: site.name,
      hostname,
      category: site.siteCategory,
      categoryLabel,
      modelCount: site.models?.length ?? 0,
      hubSupport: site.allApiHub.supportStatus,
      searchText: `${site.name} ${hostname} ${categoryLabel} ${site.slug}`.toLowerCase(),
    };
  });
  const shareParams = writeSiteComparisonQuery(new URLSearchParams(), {
    slugs: query.slugs,
    differencesOnly: query.differencesOnly,
    models: query.models,
  });
  const shareQuery = [
    shareParams.get("sites") ? `sites=${shareParams.get("sites")}` : "",
    shareParams.get("diff") ? "diff=1" : "",
    shareParams.get("models") ? `models=${shareParams.get("models")}` : "",
  ]
    .filter(Boolean)
    .join("&");
  const shareUrl = `${buildAbsoluteUrl(localizedPath(locale, comparePath()))}${shareQuery ? `?${shareQuery}` : ""}`;
  const selected = query.slugs.flatMap((slug) => {
    const site = directorySites.get(slug);
    return site ? [site] : [];
  });
  const presets = buildPresets(directory.sites);
  if (selected.length < 1) {
    return {
      view: null,
      choices,
      presets,
      publishedCount: directory.sites.length,
      query,
      shareUrl,
    };
  }

  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  const t = siteTranslator(formattingLocale, messages);
  const referenceAt = directory.generatedAt;
  const sites: CompareSiteViewModel[] = selected.map((site) => {
    const base = buildSiteViewModel(site, messages, referenceAt);
    const protocol =
      site.verificationStatus === "official_docs"
        ? endpointProtocols[site.slug]
        : undefined;
    return {
      slug: site.slug,
      name: site.name,
      hostname: base.hostname,
      summary: base.summary,
      category: site.siteCategory,
      categoryLabel: messages.Directory.categories[site.siteCategory],
      hubSupport: site.allApiHub.supportStatus,
      hubLabel: messages.Directory.hub[site.allApiHub.supportStatus],
      verification: site.verificationStatus,
      verificationLabel: messages.Directory.verification[site.verificationStatus],
      reviewFreshness: classifyObservationFreshness(site.updatedAt, referenceAt),
      updatedAt: site.updatedAt,
      updatedDate: site.updatedAt.slice(0, 10),
      protocolLabel: protocol ? messages.Directory.protocols[protocol] : undefined,
      endpoints: [
        { kind: "api" as const, url: site.apiBaseUrl },
        { kind: "console" as const, url: site.consoleUrl },
        { kind: "homepage" as const, url: site.homepageUrl },
      ],
      authType: site.allApiHub.defaultAuthType,
      adapterType: site.allApiHub.siteType,
      modelCount: base.modelCount,
      comparableModelCount: base.comparableModelCount,
      hasModels: base.modelCount > 0,
      pricing: summarizeSitePricing(site.models ?? [], referenceAt),
      latestObservedFreshness: latestObservedFreshness(site, referenceAt),
      families: [...new Set((site.models ?? []).map((model) => model.family))].sort(),
      capabilities: normalizeCapabilities(
        (site.models ?? []).flatMap((model) => model.capabilities),
      ),
      sources: sources.get(site.slug) ?? [],
      importJson: JSON.stringify({ ...directory, sites: [site] }, null, 2),
      importSite: site,
    };
  });

  const sections = buildSections(messages, t, formattingLocale, sites);
  const coverage = buildModelCoverage(
    selected.map((site) => ({
      slug: site.slug,
      siteCategory: site.siteCategory,
      models: site.models,
    })),
    referenceAt,
  );
  const coverageRows: ModelCoverageRowViewModel[] = (
    query.models === "shared"
      ? coverage.rows.filter((entry) => entry.coveredSiteCount === sites.length)
      : coverage.rows
  ).map((entry) => ({
    modelKey: entry.modelKey,
    displayName: entry.displayName,
    family: entry.family,
    coveredSiteCount: entry.coveredSiteCount,
    cells: entry.cells.map((cell) =>
      coverageCell(messages, t, formattingLocale, cell),
    ),
  }));

  const allObservations = selected.flatMap((site) =>
    (site.models ?? []).flatMap((model) =>
      model.price ? [model.price.observedAt] : [],
    ),
  );
  const latestObservedAt = latestObservation(
    sites.map((site) => site.pricing.latestObservedAt),
  );
  const view: SiteComparisonViewModel = {
    sites,
    sections,
    coverage: {
      rows: coverageRows,
      totalModels: coverage.totalModels,
      sharedModels: coverage.sharedModels,
      uniqueModels: coverage.uniqueModels,
      currencies: coverage.currencies,
      filter: query.models,
      initialCount: 60,
    },
    summary: {
      sharedModels: coverage.sharedModels,
      totalModels: coverage.totalModels,
      hubPrefillCount: sites.filter((site) => site.hubSupport === "full_account")
        .length,
      currencies: coverage.currencies,
      latestObservedAt,
      latestObservedDate: latestObservedAt?.slice(0, 10),
    },
    notices: {
      ignoredSites: query.ignoredCount,
      truncatedSites: query.truncatedCount,
      sitesWithoutModels: sites
        .filter((site) => !site.hasModels)
        .map((site) => site.name),
      allPricesStale:
        allObservations.length > 0 &&
        allObservations.every(
          (observedAt) =>
            classifyObservationFreshness(observedAt, referenceAt) === "outdated",
        ),
      mixedCurrencies: coverage.currencies.length >= 2,
      differencesOnly: query.differencesOnly,
    },
    generatedAt: referenceAt,
    shareUrl,
  };
  return {
    view,
    choices,
    presets,
    publishedCount: directory.sites.length,
    query,
    shareUrl,
  };
}

export async function readSiteComparison(
  locale: LocaleCode,
  slugs: string[],
  options: { differencesOnly?: boolean; models?: SiteComparisonQuery["models"] } = {},
): Promise<SiteComparisonViewModel | null> {
  const params = new URLSearchParams();
  if (slugs.length > 0) params.set("sites", slugs.join(","));
  if (options.differencesOnly) params.set("diff", "1");
  if (options.models === "shared") params.set("models", "shared");
  const context = await readSiteComparisonContext(locale, params);
  return context.view;
}

/**
 * Request-scoped deduplication so the page and its metadata share one
 * directory read per render.
 */
export const readSiteComparisonContextCached = cache(
  (locale: LocaleCode, search: string) =>
    readSiteComparisonContext(locale, new URLSearchParams(search)),
);
