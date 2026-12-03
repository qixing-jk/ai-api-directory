import "server-only";
import type { DirectorySiteCategory } from "~/contracts/public/directory";
import { publicDirectoryUrlSchema } from "~/contracts/shared/public-url";
import { isSyntheticDirectorySite } from "~/domain/directory/site-policy";
import type {
  EndpointCandidateWriteInput,
  ObservationCandidateEntry,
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
  const byHomepage =
    origin &&
    Array.from(catalogue.values()).find(
      ({ site }) => new URL(site.homepageUrl).origin === origin,
    );
  if (keyed && byHomepage && keyed.site.slug !== byHomepage.site.slug)
    throw new ObservationPublicationError();
  const existing = keyed || byHomepage || undefined;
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
  }
  const siteKeys = new Set([...sites.keys(), ...endpoints.keys()]);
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
