import type { ModelCatalogSortMode } from "~/domain/directory/model-pricing";

export const directoryCapabilities = [
  "audio", "chat", "image_generation", "reasoning", "structured_output", "text", "tools", "vision",
] as const;
export type DirectoryCapability = (typeof directoryCapabilities)[number];

const capabilityAliases: Record<string, DirectoryCapability> = {
  audio: "audio", chat: "chat", image_generation: "image_generation",
  reasoning: "reasoning", structured_output: "structured_output", structured_outputs: "structured_output",
  text: "text", text_generation: "text", tools: "tools", function_calling: "tools", vision: "vision",
};
export function normalizeCapabilities(values: readonly string[]): DirectoryCapability[] {
  return [...new Set(values.flatMap((value) => capabilityAliases[value] ? [capabilityAliases[value]] : []))].sort();
}

export type PriceTier = "" | "free" | "budget" | "standard" | "premium";
export type ContextTier = "" | "lt_32k" | "gte_32k" | "gte_128k" | "gte_1m";
const priceTiers = new Set<PriceTier>(["", "free", "budget", "standard", "premium"]);
const contextTiers = new Set<ContextTier>(["", "lt_32k", "gte_32k", "gte_128k", "gte_1m"]);
const siteCategories = new Set(["", "model_provider", "inference_platform", "api_aggregator", "api_gateway"]);
const hubStatuses = new Set(["", "full_account", "bookmark_only", "managed_site", "unknown"]);
const directorySorts = new Set(["recommended", "updated_desc", "price_asc", "models_desc", "hub_desc"]);
const views = new Set(["grid", "table"]);
const cleanQuery = (value: string | null) => value?.trim().slice(0, 120) ?? "";
const cleanChoice = <T extends string>(value: string | null, choices: Set<T>): T =>
  (value && choices.has(value as T) ? value : "") as T;
const readCapabilities = (params: URLSearchParams) =>
  normalizeCapabilities(params.getAll("cap").flatMap((value) => value.split(",")));

export type SiteDirectoryFilters = {
  q: string; type: string; hub: string; price: PriceTier; cap: DirectoryCapability[];
  sort: "recommended" | "updated_desc" | "price_asc" | "models_desc" | "hub_desc";
  view: "grid" | "table";
};
export type ModelDirectoryFilters = {
  q: string; family: string; cap: DirectoryCapability[]; price: PriceTier; ctx: ContextTier;
  comparable: boolean; sort: ModelCatalogSortMode;
};

function rewrite(params: URLSearchParams, knownKeys: string[], entries: [string, string][]) {
  const result = new URLSearchParams(params);
  knownKeys.forEach((key) => result.delete(key));
  entries.forEach(([key, value]) => { if (value) result.set(key, value); });
  return result;
}

export const siteFilterQuery = {
  read(params: URLSearchParams): SiteDirectoryFilters {
    const sort = params.get("sort");
    const view = params.get("view");
    return {
      q: cleanQuery(params.get("q")), type: cleanChoice(params.get("type"), siteCategories),
      hub: cleanChoice(params.get("hub"), hubStatuses),
      price: cleanChoice(params.get("price"), priceTiers), cap: readCapabilities(params),
      sort: directorySorts.has(sort ?? "") ? sort as SiteDirectoryFilters["sort"] : "recommended",
      view: views.has(view ?? "") ? view as SiteDirectoryFilters["view"] : "grid",
    };
  },
  write(params: URLSearchParams, filters: SiteDirectoryFilters) {
    return rewrite(params, ["q", "type", "hub", "price", "cap", "sort", "view"], [
      ["q", filters.q.trim().slice(0, 120)], ["type", filters.type], ["hub", filters.hub],
      ["price", filters.price], ["cap", normalizeCapabilities(filters.cap).join(",")],
      ["sort", filters.sort === "recommended" ? "" : filters.sort], ["view", filters.view === "grid" ? "" : filters.view],
    ]);
  },
};

export const modelFilterQuery = {
  read(params: URLSearchParams): ModelDirectoryFilters {
    const sort = params.get("sort");
    return {
      q: cleanQuery(params.get("q")), family: params.get("family")?.trim().slice(0, 120) ?? "",
      cap: readCapabilities(params), price: cleanChoice(params.get("price"), priceTiers),
      ctx: cleanChoice(params.get("ctx"), contextTiers), comparable: params.get("comparable") === "1",
      sort: sort === "input_asc" || sort === "context_desc" || sort === "observed_desc" ? sort : "sites_desc",
    };
  },
  write(params: URLSearchParams, filters: ModelDirectoryFilters) {
    return rewrite(params, ["q", "family", "cap", "price", "ctx", "comparable", "sort"], [
      ["q", filters.q.trim().slice(0, 120)], ["family", filters.family],
      ["cap", normalizeCapabilities(filters.cap).join(",")], ["price", filters.price], ["ctx", filters.ctx],
      ["comparable", filters.comparable ? "1" : ""], ["sort", filters.sort === "sites_desc" ? "" : filters.sort],
    ]);
  },
};
