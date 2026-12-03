import type { PublicDirectorySiteDto } from "~/contracts/public/directory";
import type { DirectorySiteViewModel } from "~/view-models/directory";
import type { SitePricingSummary } from "~/domain/directory/site-comparison";
import type { SiteComparisonQuery } from "~/contracts/public/site-comparison";

export type CompareTone = "default" | "muted" | "success" | "warning";

export type CompareCellLink = {
  href: string;
  kind: "internal" | "external";
};

export type CompareDetailLink = {
  label: string;
  href: string;
};

export type CompareCellViewModel = {
  display?: string;
  secondary?: string;
  tone?: CompareTone;
  missing?: boolean;
  href?: string;
  linkKind?: "internal" | "external";
  copyText?: string;
  copyLabel?: string;
  note?: string;
  detailLabel?: string;
  details?: CompareDetailLink[];
};

export type CompareRowViewModel = {
  key: string;
  label: string;
  hint?: string;
  values: CompareCellViewModel[];
  same: boolean;
};

export type CompareNoteViewModel = {
  label: string;
  body: string;
  siteCount: number;
};

export type CompareSectionKey = "glance" | "endpoints" | "verification" | "models";

export type CompareSectionViewModel = {
  key: CompareSectionKey;
  title: string;
  rows: CompareRowViewModel[];
  sameRowCount: number;
  notes: CompareNoteViewModel[];
};

export type CompareSiteViewModel = {
  slug: string;
  name: string;
  hostname: string;
  summary: string;
  category: string;
  categoryLabel: string;
  hubSupport: DirectorySiteViewModel["hubSupport"];
  hubLabel: string;
  verification: DirectorySiteViewModel["verification"];
  verificationLabel: string;
  reviewFreshness: "fresh" | "aging" | "outdated";
  updatedAt: string;
  updatedDate: string;
  protocolLabel?: string;
  endpoints: { kind: "api" | "console" | "homepage"; url: string }[];
  authType: string;
  adapterType: string;
  modelCount: number;
  comparableModelCount: number;
  hasModels: boolean;
  pricing: SitePricingSummary;
  latestObservedFreshness?: "fresh" | "aging" | "outdated";
  families: string[];
  capabilities: string[];
  sources: string[];
  importJson: string;
  importSite: PublicDirectorySiteDto;
};

export type ModelCoverageCellViewModel = {
  offered: boolean;
  primary?: string;
  secondary?: string;
  tone?: CompareTone;
  lowest?: "lowest" | "lowestStale" | "lowestRecent";
  freshness?: "fresh" | "aging" | "outdated";
  routeCount?: number;
  notOfferedLabel?: string;
  unitLabel?: string;
};

export type ModelCoverageRowViewModel = {
  modelKey: string;
  displayName: string;
  family: string;
  coveredSiteCount: number;
  cells: ModelCoverageCellViewModel[];
};

export type SiteComparisonCoverageViewModel = {
  rows: ModelCoverageRowViewModel[];
  totalModels: number;
  sharedModels: number;
  uniqueModels: number;
  currencies: string[];
  filter: "all" | "shared";
  initialCount: number;
};

export type SiteComparisonSummaryViewModel = {
  sharedModels: number;
  totalModels: number;
  hubPrefillCount: number;
  currencies: string[];
  latestObservedAt?: string;
  latestObservedDate?: string;
};

export type SiteComparisonNoticesViewModel = {
  ignoredSites: number;
  truncatedSites: number;
  sitesWithoutModels: string[];
  allPricesStale: boolean;
  mixedCurrencies: boolean;
  differencesOnly: boolean;
};

export type SiteComparisonViewModel = {
  sites: CompareSiteViewModel[];
  sections: CompareSectionViewModel[];
  coverage: SiteComparisonCoverageViewModel;
  summary: SiteComparisonSummaryViewModel;
  notices: SiteComparisonNoticesViewModel;
  generatedAt: string;
  shareUrl: string;
};

export type ComparisonChoice = {
  slug: string;
  name: string;
  hostname: string;
  category: string;
  categoryLabel: string;
  modelCount: number;
  hubSupport: DirectorySiteViewModel["hubSupport"];
  searchText: string;
};

export type ComparisonPreset = {
  slugs: string[];
  names: string[];
  sharedModelCount: number;
};

export type SiteComparisonContext = {
  view: SiteComparisonViewModel | null;
  choices: ComparisonChoice[];
  presets: ComparisonPreset[];
  publishedCount: number;
  query: SiteComparisonQuery;
  shareUrl: string;
};
