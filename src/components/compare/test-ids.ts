export const compareTestIds = {
  page: "site-compare-page",
  desktopMatrix: "site-compare-desktop",
  mobileMatrix: "site-compare-mobile",
  summary: "site-compare-summary",
  siteColumn: (slug: string) => `site-compare-column-${slug}`,
  mobileSiteColumn: (slug: string) => `site-compare-mobile-column-${slug}`,
  importSite: (slug: string) => `site-compare-import-${slug}`,

  workspaceEmpty: "site-compare-workspace-empty",
  oneSiteGuide: "site-compare-one-site-guide",
  slot: (index: number) => `site-compare-slot-${index}`,
  slotPickerTrigger: (index: number) => `site-compare-slot-picker-${index}`,
  slotPickerPanel: (index: number) => `site-compare-slot-panel-${index}`,
  slotSearch: (index: number) => `site-compare-slot-search-${index}`,
  slotList: (index: number) => `site-compare-slot-list-${index}`,
  slotOption: (index: number, slug: string) =>
    `site-compare-slot-option-${index}-${slug}`,
  slotSwap: (index: number) => `site-compare-slot-swap-${index}`,
  slotMoveLeft: (index: number) => `site-compare-slot-left-${index}`,
  slotMoveRight: (index: number) => `site-compare-slot-right-${index}`,
  slotRemove: (index: number) => `site-compare-slot-remove-${index}`,
  slotLimit: "site-compare-slot-limit",
  suggestion: (slug: string) => `site-compare-suggestion-${slug}`,
  preset: (slugs: string[]) => `site-compare-preset-${slugs.join("-")}`,

  diffToggle: "site-compare-diff-toggle",
  diffHidden: "site-compare-diff-hidden",
  collapsedGroup: (key: string) => `site-compare-collapsed-${key}`,
  share: "site-compare-share",
  manualShare: "site-compare-share-manual",
  download: "site-compare-download",

  coverageSection: "site-compare-coverage",
  coverageRow: "site-compare-coverage-row",
  coverageCell: (slug: string, modelKey: string) =>
    `site-compare-cell-${slug}-${modelKey}`,
  coverageShared: "site-compare-models-shared",
  coverageAll: "site-compare-models-all",
  coverageShowMore: "site-compare-coverage-show-more",
  coverageSearch: "site-compare-coverage-search",
  hint: (key: string) => `site-compare-hint-${key}`,
  notice: "site-compare-notice",
  empty: "site-compare-empty",

  mobilePairBar: "site-compare-pair-bar",
  pairTrigger: (side: number) => `site-compare-pair-${side}`,
  pairOption: (side: number, slug: string) =>
    `site-compare-pair-option-${side}-${slug}`,
} as const;

export const directoryCompareTestIds = {
  addSite: (slug: string) => `directory-compare-add-${slug}`,
  relation: "directory-compare-relation",
} as const;
