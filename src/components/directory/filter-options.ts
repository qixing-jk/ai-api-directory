import type { DirectorySiteViewModel } from "~/view-models/directory";

export const categoryOptions = [
  "model_provider",
  "inference_platform",
  "api_aggregator",
  "api_gateway",
] as const satisfies readonly DirectorySiteViewModel["category"][];
export const hubOptions = [
  "full_account",
  "bookmark_only",
  "managed_site",
  "unknown",
] as const satisfies readonly DirectorySiteViewModel["hubSupport"][];
