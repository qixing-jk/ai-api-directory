import type { LocaleCode } from "~/i18n/locales";
import type { PublicDirectorySiteDto } from "~/contracts/public/directory";
import { loadMessages } from "~/i18n/messages";
import type {
  DirectoryViewModel,
  SiteDetailViewModel,
} from "~/view-models/directory";
import { loadPublicDirectory } from "./published-source";

// Protocol labels describe the listed endpoints and come from their reviewed public docs.
const endpointProtocols: Partial<
  Record<string, SiteDetailViewModel["protocol"]>
> = {
  openai: "openai",
  anthropic: "anthropic_messages",
  "google-gemini": "openai_compatible",
  openrouter: "openai_compatible",
  deepseek: "openai_compatible",
  siliconflow: "openai_compatible",
  groq: "openai_compatible",
  "together-ai": "openai_compatible",
};

export async function readDirectoryViewModel(
  locale: LocaleCode,
): Promise<DirectoryViewModel> {
  const [{ directory }, messages] = await Promise.all([
    loadPublicDirectory(),
    loadMessages(locale),
  ]);
  return {
    exportJson: JSON.stringify(directory, null, 2),
    imports: directory.sites.map((site) => ({
      site,
      json: JSON.stringify({ ...directory, sites: [site] }, null, 2),
    })),
    sites: directory.sites.map((site) => buildSiteViewModel(site, messages)),
  };
}

export async function readSiteDetailViewModel(
  locale: LocaleCode,
  slug: string,
): Promise<SiteDetailViewModel | null> {
  const [{ directory, sources }, messages] = await Promise.all([
    loadPublicDirectory(),
    loadMessages(locale),
  ]);
  const site = directory.sites.find((entry) => entry.slug === slug);
  if (!site) return null;
  return {
    ...buildSiteViewModel(site, messages),
    protocol:
      site.verificationStatus === "official_docs"
        ? endpointProtocols[slug]
        : undefined,
    allApiHub: site.allApiHub,
    endpoints: [
      { kind: "api", url: site.apiBaseUrl },
      { kind: "console", url: site.consoleUrl },
      { kind: "homepage", url: site.homepageUrl },
    ],
    sources: sources.get(slug) ?? [],
    importJson: JSON.stringify({ ...directory, sites: [site] }, null, 2),
    importSite: site,
  };
}

function buildSiteViewModel(
  site: PublicDirectorySiteDto,
  messages: Awaited<ReturnType<typeof loadMessages>>,
) {
  const summaries: Record<string, string> = messages.Directory.summaries;
  return {
    slug: site.slug,
    name: site.name,
    summary: summaries[site.slug] ?? messages.Directory.summaryUnavailable,
    hostname: new URL(site.homepageUrl).hostname,
    apiBaseUrl: site.apiBaseUrl,
    searchText:
      `${site.name} ${site.slug} ${site.homepageUrl} ${site.apiBaseUrl} ${site.consoleUrl}`.toLowerCase(),
    category: site.siteCategory,
    hubSupport: site.allApiHub.supportStatus,
    verification: site.verificationStatus,
    updatedAt: site.updatedAt,
    updatedDate: site.updatedAt.slice(0, 10),
  };
}
