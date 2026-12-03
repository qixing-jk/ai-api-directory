export const MIN_COMPARISON_SITES = 2;
export const MAX_COMPARISON_SITES = 4;

export type SiteComparisonQuery = {
  slugs: string[];
  ignoredCount: number;
  truncatedCount: number;
  differencesOnly: boolean;
  models: "all" | "shared";
};

export type SiteSelectionQuery = {
  slugs: string[];
  selecting: boolean;
  ignoredCount: number;
  truncatedCount: number;
};

function readSlugs(params: URLSearchParams, isPublished: (slug: string) => boolean) {
  const unique = Array.from(
    new Set(
      (params.get("sites") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  );
  const published = unique.filter(isPublished);
  return {
    slugs: published.slice(0, MAX_COMPARISON_SITES),
    ignoredCount: unique.length - published.length,
    truncatedCount: Math.max(0, published.length - MAX_COMPARISON_SITES),
  };
}

export function readSiteComparisonQuery(
  params: URLSearchParams,
  isPublished: (slug: string) => boolean,
): SiteComparisonQuery {
  return {
    ...readSlugs(params, isPublished),
    differencesOnly: params.get("diff") === "1",
    models: params.get("models") === "shared" ? "shared" : "all",
  };
}

export function writeSiteComparisonQuery(
  params: URLSearchParams,
  query: Pick<SiteComparisonQuery, "slugs" | "differencesOnly" | "models">,
): URLSearchParams {
  const result = new URLSearchParams(params);
  result.delete("sites");
  result.delete("diff");
  result.delete("models");
  const slugs = Array.from(new Set(query.slugs)).slice(0, MAX_COMPARISON_SITES);
  if (slugs.length > 0) result.set("sites", slugs.join(","));
  if (query.differencesOnly) result.set("diff", "1");
  if (query.models === "shared") result.set("models", "shared");
  return result;
}

export function readSiteSelectionQuery(
  params: URLSearchParams,
  isPublished: (slug: string) => boolean,
): SiteSelectionQuery {
  const slugs = readSlugs(params, isPublished);
  return {
    ...slugs,
    selecting: params.get("select") === "1" || slugs.slugs.length > 0,
  };
}

export function writeSiteSelectionQuery(
  params: URLSearchParams,
  selection: Pick<SiteSelectionQuery, "slugs" | "selecting">,
): URLSearchParams {
  const result = new URLSearchParams(params);
  result.delete("select");
  result.delete("sites");
  const slugs = Array.from(new Set(selection.slugs)).slice(0, MAX_COMPARISON_SITES);
  if (slugs.length > 0) result.set("sites", slugs.join(","));
  if (selection.selecting) result.set("select", "1");
  return result;
}
