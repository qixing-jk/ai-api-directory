import type { PublicDirectorySiteDto } from "~/contracts/public/directory";

export type DirectorySiteViewModel = {
  slug: string;
  name: string;
  summary: string;
  hostname: string;
  apiBaseUrl: string;
  searchText: string;
  category: PublicDirectorySiteDto["siteCategory"];
  hubSupport: PublicDirectorySiteDto["allApiHub"]["supportStatus"];
  verification: PublicDirectorySiteDto["verificationStatus"];
  updatedAt: string;
  updatedDate: string;
  modelCount: number;
  lowestComparableInput?: { amount: number; currency: string; age: "fresh" | "aging" | "outdated"; observedAt: string };
  capabilities: string[];
  comparableModelCount: number;
  hasNonComparablePrices: boolean;
  pricing: import("~/domain/directory/model-pricing").DirectoryPriceSummary;
};

export type DirectoryViewModel = {
  sites: DirectorySiteViewModel[];
  exportJson: string;
  imports: { site: PublicDirectorySiteDto; json: string }[];
};

export type SiteDetailViewModel = DirectorySiteViewModel & {
  priceHistoryRange: import("~/domain/directory/price-history").PriceHistoryWindow;
  protocol?: "openai" | "openai_compatible" | "anthropic_messages";
  allApiHub: PublicDirectorySiteDto["allApiHub"];
  endpoints: { kind: "homepage" | "console" | "api"; url: string }[];
  sources: string[];
  importJson: string;
  importSite: PublicDirectorySiteDto;
  models: (NonNullable<PublicDirectorySiteDto["models"]>[number] & { siteCount?: number; priceHistory?: import("~/domain/directory/price-history").PriceHistoryResult })[];
};
