import type { AdminBatchDisplay } from "~/contracts/admin/observation-queue";
import { findSensitiveObservationField } from "~/domain/observation/policy";
import type { ObservationCandidateEntry } from "~/domain/observation/candidates";

export type ObservationQueueIndex = {
  display: AdminBatchDisplay;
  zeroSecretCheck: boolean;
  searchFields: string[];
  searchTerms: string[];
};

export function buildObservationQueueIndex(
  entries: readonly ObservationCandidateEntry[],
): ObservationQueueIndex {
  const sites = entries
    .filter((entry) => entry.kind === "site")
    .map(({ payload }) => payload);
  const endpoints = entries
    .filter((entry) => entry.kind === "endpoint")
    .map(({ payload }) => ({
      url: payload.publicUrl ?? payload.origin,
      kind: payload.endpointKind,
    }));
  const origin = sites[0]?.origin ?? endpoints[0]?.url;
  const zeroSecretCheck = entries.every((entry, index) => {
    if (entry.kind !== "site") return findSensitiveObservationField(entry) === null;
    const { payload, ...fields } = entry;
    return findSensitiveObservationField(fields) === null &&
      findSensitiveObservationField(payload, ["observations", String(index)]) === null;
  });
  const domain = origin ? URL.parse(origin)?.host ?? null : null;
  const names = sites.map(({ displayName }) => displayName);
  const siteTypes = sites.map(({ siteType }) => siteType);
  const searchFields = [
    domain,
    ...names,
    ...endpoints.map(({ url }) => url),
  ].filter((field): field is string => field !== null).map((field) => field.toLowerCase());
  const searchTerms = new Set<string>();
  for (const field of searchFields) {
    const characters = Array.from(field);
    for (let length = 1; length <= 3; length++) {
      for (let start = 0; start <= characters.length - length; start++) {
        searchTerms.add(characters.slice(start, start + length).join(""));
      }
    }
  }

  return {
    display: {
      domain,
      names,
      siteTypes,
      endpoints,
    },
    zeroSecretCheck,
    searchFields,
    searchTerms: [...searchTerms],
  };
}
