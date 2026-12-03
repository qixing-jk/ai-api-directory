export const allApiHubSupportStatuses = [
  "full_account",
  "bookmark_only",
  "managed_site",
  "unknown",
] as const;

export const allApiHubAuthTypes = ["access_token", "cookie", "none"] as const;

export type AllApiHubMetadata = {
  readonly siteType: string;
  readonly supportStatus: (typeof allApiHubSupportStatuses)[number];
  readonly defaultAuthType: (typeof allApiHubAuthTypes)[number];
};
