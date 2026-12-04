import "server-only";
import type { DirectorySiteCategory } from "~/contracts/public/directory";
import { publicDirectoryUrlSchema } from "~/contracts/shared/public-url";
import { isSyntheticDirectorySite } from "~/domain/directory/site-policy";
import type {
  EndpointCandidateWriteInput,
  ModelCandidateWriteInput,
  ModelRouteCandidateWriteInput,
  ObservationCandidateEntry,
  PriceCandidateWriteInput,
  SiteCandidateWriteInput,
} from "~/domain/observation/candidates";
import { findSensitiveObservationField } from "~/domain/observation/policy";
import { ObservationPublicationError } from "~/domain/observation/review";
import { createProjectionRebuildPlan } from "~/domain/publishing/projection-plan";
import {
  projectionFamily,
  projectionRebuildReason,
} from "~/domain/publishing/types";
import {
  directoryProjectionRecordSchema,
  mapDirectoryProjectionPayload,
  type DirectoryProjectionRecord,
} from "~/server/db/mappers/public-projection";
import { curatedDirectoryRecords } from "~/server/directory/curated";

export const directoryProjection = {
  key: "directory:observations",
  locale: "und",
  family: projectionFamily.indexList,
  policyVersion: "observation-directory-v1",
} as const;

export type DirectoryProjectionSnapshot = {
  readonly version: number;
  readonly records: readonly DirectoryProjectionRecord[];
};

export const emptyDirectoryProjection: DirectoryProjectionSnapshot = {
  version: 0,
  records: [],
};

const primaryEndpointKinds = ["homepage", "console", "api", "docs"] as const;
type PrimaryEndpointKind = (typeof primaryEndpointKinds)[number];

function siteCategory(
  site: SiteCandidateWriteInput,
): DirectorySiteCategory | undefined {
  switch (site.siteType) {
    case "model_provider":
      return "model_provider";
    case "aggregator":
      return "api_aggregator";
    case "relay":
    case "gateway":
      return "api_gateway";
  }
  if (site.category === "ai_gateway") return "api_gateway";
}

function safePublicUrl(input: string): string {
  const parsed = publicDirectoryUrlSchema.safeParse(input);
  if (!parsed.success || findSensitiveObservationField(input))
    throw new ObservationPublicationError();
  return parsed.data;
}

function matchesSiteOrigin(site: DirectoryProjectionRecord["site"], origin: string) {
  return [site.homepageUrl, site.consoleUrl, site.apiBaseUrl].some(
    (url) => new URL(url).origin === origin,
  );
}

export function resolvePublishedSiteSlugAliases(
  entries: readonly ObservationCandidateEntry[],
  previousRecords: readonly DirectoryProjectionRecord[],
  publishedRecords: readonly DirectoryProjectionRecord[],
) {
  const aliases: Record<string, string> = {};
  const known = new Map(
    curatedDirectoryRecords
      .filter(({ publicationStatus }) => publicationStatus === "published")
      .map(({ site, sources }) => [site.slug, { site, sources: [...sources] }]),
  );
  for (const record of previousRecords) known.set(record.site.slug, record);
  for (const entry of entries) {
    if (entry.kind !== "site") continue;
    const origin = new URL(entry.payload.origin).origin;
    const prior = known.get(entry.payload.siteKey) ??
      Array.from(known.values()).find(({ site }) => matchesSiteOrigin(site, origin));
    const published = publishedRecords.find(({ site }) => site.slug === entry.payload.siteKey) ??
      publishedRecords.find(({ site }) => matchesSiteOrigin(site, origin));
    const existing = prior ?? published;
    if (existing) aliases[entry.payload.siteKey] = existing.site.slug;
  }
  return aliases;
}

export function resolvePublishedBatchSiteSlugAliases(
  batches: readonly {
    metadata?: { batchId?: string };
    entries: readonly ObservationCandidateEntry[];
    review: { status?: string; publication?: { publishedAt: string } } | null;
  }[],
) {
  let directory = emptyDirectoryProjection;
  return [...batches]
    .filter(({ review }) => review?.status === "approved" && review.publication)
    .sort((left, right) => Date.parse(left.review!.publication!.publishedAt) - Date.parse(right.review!.publication!.publishedAt) ||
      (left.metadata?.batchId ?? "").localeCompare(right.metadata?.batchId ?? ""))
    .map((batch) => {
      const previousRecords = directory.records;
      const published = rebuildDirectoryProjection(
        batch.metadata?.batchId ?? "",
        batch.entries,
        directory,
        batch.review!.publication!.publishedAt,
      );
      const siteSlugAliases = resolvePublishedSiteSlugAliases(batch.entries, previousRecords, published.records);
      directory = published;
      return { ...batch, siteSlugAliases };
    });
}

function primaryEndpoint(
  entries: readonly EndpointCandidateWriteInput[],
  kind: PrimaryEndpointKind,
  previous?: string,
) {
  const candidates = entries.filter(
    (endpoint) => endpoint.endpointKind === kind,
  );
  if (candidates.length === 0) return;
  const newest = Math.max(
    ...candidates.map(({ observedAt }) => Date.parse(observedAt)),
  );
  const urls = candidates
    .filter(({ observedAt }) => Date.parse(observedAt) === newest)
    .map((entry) => {
      const url = safePublicUrl(entry.publicUrl ?? entry.origin);
      // Older intake only stored origins. Preserve a known path on the same origin.
      if (!entry.publicUrl && previous && new URL(previous).origin === url)
        return previous;
      return url;
    });
  if (new Set(urls).size !== 1) throw new ObservationPublicationError();
  return urls[0];
}

function latestPrice(
  candidates: readonly PriceCandidateWriteInput[],
): PriceCandidateWriteInput | undefined {
  if (candidates.length === 0) return undefined;
  const newestAt = Math.max(...candidates.map(({ observedAt }) => Date.parse(observedAt)));
  const newest = candidates.filter(({ observedAt }) => Date.parse(observedAt) === newestAt);
  if (new Set(newest.map((candidate) => JSON.stringify(candidate))).size > 1)
    throw new ObservationPublicationError();
  const [candidate] = newest;
  if (findSensitiveObservationField(candidate)) throw new ObservationPublicationError();
  return candidate;
}

function publicPrice(candidate: PriceCandidateWriteInput) {
  return {
    currency: candidate.currency,
    billingUnit: candidate.billingUnit as
      | "per_1m_tokens"
      | "ratio_multiplier"
      | "per_request"
      | "minimum_recharge"
      | "unknown",
    ...(candidate.inputPer1M !== undefined && { inputPer1M: candidate.inputPer1M }),
    ...(candidate.outputPer1M !== undefined && { outputPer1M: candidate.outputPer1M }),
    ...(candidate.cacheReadPer1M !== undefined && { cacheReadPer1M: candidate.cacheReadPer1M }),
    ...(candidate.cacheWritePer1M !== undefined && { cacheWritePer1M: candidate.cacheWritePer1M }),
    ...(candidate.requestFee !== undefined && { requestFee: candidate.requestFee }),
    ...(candidate.minimumRecharge !== undefined && { minimumRecharge: candidate.minimumRecharge }),
    isComparableTokenPrice: candidate.isComparableTokenPrice,
    observedAt: candidate.observedAt,
    evidenceLevel: candidate.evidenceLevel,
  };
}

function projectSite(
  siteKey: string,
  candidate: SiteCandidateWriteInput | undefined,
  endpoints: readonly EndpointCandidateWriteInput[],
  entries: readonly ObservationCandidateEntry[],
  catalogue: ReadonlyMap<string, DirectoryProjectionRecord>,
  publishedAt: string,
) {
  const origin = candidate && safePublicUrl(candidate.origin);
  const keyed = catalogue.get(siteKey);
  const byOrigin =
    origin &&
    Array.from(catalogue.values()).find(
      ({ site }) => matchesSiteOrigin(site, origin),
    );
  if (keyed && byOrigin && keyed.site.slug !== byOrigin.site.slug)
    throw new ObservationPublicationError();
  const existing = keyed || byOrigin || undefined;
  const previous = existing?.site;
  if (!candidate && !previous) throw new ObservationPublicationError();
  if (
    previous &&
    origin &&
    ![previous.homepageUrl, previous.consoleUrl, previous.apiBaseUrl].some(
      (url) => new URL(url).origin === origin,
    )
  )
    throw new ObservationPublicationError();

  const homepageUrl =
    primaryEndpoint(endpoints, "homepage", previous?.homepageUrl) ??
    previous?.homepageUrl ??
    origin;
  const consoleUrl =
    primaryEndpoint(endpoints, "console", previous?.consoleUrl) ??
    previous?.consoleUrl ??
    homepageUrl;
  const apiBaseUrl =
    primaryEndpoint(endpoints, "api", previous?.apiBaseUrl) ??
    previous?.apiBaseUrl;
  const docsUrl = primaryEndpoint(endpoints, "docs");
  const name = candidate?.displayName ?? previous?.name;
  if (
    !homepageUrl ||
    !consoleUrl ||
    !apiBaseUrl ||
    !name ||
    findSensitiveObservationField(name)
  )
    throw new ObservationPublicationError();
  if (isSyntheticDirectorySite(siteKey, name))
    throw new ObservationPublicationError();
  if (
    [...catalogue.values()].some(
      ({ site }) =>
        site.slug !== previous?.slug &&
        new URL(site.homepageUrl).origin === new URL(homepageUrl).origin,
    )
  )
    throw new ObservationPublicationError();

  const endpointKeys = new Set(endpoints.map(({ endpointKey }) => endpointKey));
  const sources = new Set([
    ...(existing?.sources ?? []),
    homepageUrl,
    apiBaseUrl,
  ]);
  if (docsUrl) sources.add(docsUrl);
  for (const entry of entries) {
    if (entry.kind !== "evidence") continue;
    const evidence = entry.payload;
    if (!evidence.publicSourceUrl) continue;
    if (
      (evidence.targetType === "site" && evidence.targetKey === siteKey) ||
      (evidence.targetType === "endpoint" &&
        endpointKeys.has(evidence.targetKey))
    )
      sources.add(safePublicUrl(evidence.publicSourceUrl));
  }

  const parsed = directoryProjectionRecordSchema.safeParse({
    site: {
      slug: previous?.slug ?? siteKey,
      name,
      // Structural fallback for the export. Page summaries still come from their own locale.
      summary: previous?.summary ?? new URL(homepageUrl).hostname,
      siteCategory:
        previous?.siteCategory ?? (candidate && siteCategory(candidate)),
      homepageUrl,
      consoleUrl,
      apiBaseUrl,
      verificationStatus:
        previous?.apiBaseUrl === apiBaseUrl
          ? previous.verificationStatus
          : "unverified",
      updatedAt: publishedAt,
      allApiHub: candidate?.allApiHub ??
        previous?.allApiHub ?? {
          siteType: "unknown",
          supportStatus: "bookmark_only",
          defaultAuthType: "none",
        },
      ...(previous?.models && { models: previous.models }),
    },
    sources: [...sources],
  });
  if (!parsed.success) throw new ObservationPublicationError();
  return parsed.data;
}

export function rebuildDirectoryProjection(
  batchId: string,
  entries: readonly ObservationCandidateEntry[],
  current: DirectoryProjectionSnapshot,
  publishedAt: string,
): DirectoryProjectionSnapshot {
  const projected = new Map(
    current.records.map((record) => [record.site.slug, record]),
  );
  const catalogue = new Map<string, DirectoryProjectionRecord>();
  for (const { publicationStatus, site, sources } of curatedDirectoryRecords) {
    if (publicationStatus === "published")
      catalogue.set(site.slug, { site, sources: [...sources] });
  }
  for (const [slug, record] of projected) catalogue.set(slug, record);

  const sites = new Map<string, SiteCandidateWriteInput>();
  const endpoints = new Map<string, EndpointCandidateWriteInput[]>();
  const models = new Map<string, ModelCandidateWriteInput>();
  const routes = new Map<string, ModelRouteCandidateWriteInput[]>();
  const prices = new Map<string, PriceCandidateWriteInput[]>();
  for (const entry of entries) {
    if (entry.kind === "site") {
      if (sites.has(entry.payload.siteKey))
        throw new ObservationPublicationError();
      sites.set(entry.payload.siteKey, entry.payload);
    }
    if (
      entry.kind === "endpoint" &&
      primaryEndpointKinds.some((kind) => kind === entry.payload.endpointKind)
    ) {
      const group = endpoints.get(entry.payload.siteKey) ?? [];
      group.push(entry.payload);
      endpoints.set(entry.payload.siteKey, group);
    }
    if (entry.kind === "model") {
      const previous = models.get(entry.payload.canonicalModelKey);
      if (
        previous &&
        Date.parse(previous.observedAt) === Date.parse(entry.payload.observedAt) &&
        JSON.stringify(previous) !== JSON.stringify(entry.payload)
      )
        throw new ObservationPublicationError();
      if (!previous || Date.parse(entry.payload.observedAt) >= Date.parse(previous.observedAt))
        models.set(entry.payload.canonicalModelKey, entry.payload);
    }
    if (entry.kind === "model_route") {
      const group = routes.get(entry.payload.siteKey) ?? [];
      group.push(entry.payload);
      routes.set(entry.payload.siteKey, group);
    }
    if (entry.kind === "price") {
      const group = prices.get(entry.payload.siteKey) ?? [];
      group.push(entry.payload);
      prices.set(entry.payload.siteKey, group);
    }
  }
  const siteKeys = new Set([
    ...sites.keys(),
    ...endpoints.keys(),
    ...routes.keys(),
    ...prices.keys(),
  ]);
  if (siteKeys.size === 0) throw new ObservationPublicationError();
  const updated = new Set<string>();
  for (const siteKey of siteKeys) {
    const record = projectSite(
      siteKey,
      sites.get(siteKey),
      endpoints.get(siteKey) ?? [],
      entries,
      catalogue,
      publishedAt,
    );
    const siteRoutes = routes.get(siteKey) ?? [];
    const sitePrices = prices.get(siteKey) ?? [];
    if (siteRoutes.length > 0 || sitePrices.length > 0) {
      const projectedModels = [...(record.site.models ?? [])];
      for (const route of siteRoutes) {
        const existingModel = projectedModels.find(
          ({ modelKey, routeModelId }) =>
            modelKey === route.canonicalModelKey &&
            routeModelId === route.routeModelId,
        );
        const candidate = models.get(route.canonicalModelKey);
        if (!candidate && !existingModel) throw new ObservationPublicationError();
        const priceCandidates = sitePrices.filter(
          ({ routeModelId }) => routeModelId === route.routeModelId,
        );
        const newestPrice = latestPrice(priceCandidates);
        const model = {
          modelKey: route.canonicalModelKey,
          displayName: candidate?.displayName ?? existingModel!.displayName,
          family: candidate?.family ?? existingModel!.family,
          ...(candidate?.contextWindow ?? existingModel?.contextWindow
            ? { contextWindow: candidate?.contextWindow ?? existingModel?.contextWindow }
            : {}),
          capabilities: [...(candidate?.capabilities ?? existingModel!.capabilities)],
          routeModelId: route.routeModelId,
          ...(newestPrice
            ? { price: publicPrice(newestPrice) }
            : existingModel?.price && !priceCandidates.length
              ? { price: existingModel.price }
              : {}),
        };
        if (findSensitiveObservationField(model)) throw new ObservationPublicationError();
        const index = projectedModels.findIndex(
          ({ modelKey, routeModelId }) =>
            modelKey === route.canonicalModelKey &&
            routeModelId === route.routeModelId,
        );
        if (index === -1) projectedModels.push(model);
        else projectedModels[index] = model;
      }
      for (const price of sitePrices) {
        const index = projectedModels.findIndex(
          ({ routeModelId }) => routeModelId === price.routeModelId,
        );
        if (index === -1)
          throw new ObservationPublicationError();
        const newestPrice = latestPrice(
          sitePrices.filter(({ routeModelId }) => routeModelId === price.routeModelId),
        );
        if (newestPrice)
          projectedModels[index] = {
            ...projectedModels[index],
            price: publicPrice(newestPrice),
          };
      }
      const parsed = directoryProjectionRecordSchema.safeParse({
        ...record,
        site: { ...record.site, models: projectedModels, updatedAt: publishedAt },
      });
      if (!parsed.success) throw new ObservationPublicationError();
      projected.set(parsed.data.site.slug, parsed.data);
      catalogue.set(parsed.data.site.slug, parsed.data);
      continue;
    }
    if (updated.has(record.site.slug)) throw new ObservationPublicationError();
    updated.add(record.site.slug);
    projected.set(record.site.slug, record);
    catalogue.set(record.site.slug, record);
  }
  const plan = createProjectionRebuildPlan({
    commandId: batchId,
    entityId: batchId,
    reason: projectionRebuildReason.publish,
    policyVersion: directoryProjection.policyVersion,
    baseCheckpoint: {
      scope: directoryProjection.key,
      version: current.version,
    },
  });
  return {
    version: plan.nextCheckpoint.version,
    ...mapDirectoryProjectionPayload({ records: [...projected.values()] }),
  };
}
