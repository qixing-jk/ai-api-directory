import { notFound } from "next/navigation";
import { SiteDetail } from "~/components/directory/site-detail";
import type { LocaleCode } from "~/i18n/locales";
import { buildDirectorySiteMetadata } from "~/seo/directory";
import { readSiteDetailViewModel } from "~/server/directory/presentation";
import { DirectoryImportAction } from "~/features/directory/import-action";
import { getTranslations } from "next-intl/server";
import { buildAbsoluteUrl, localizedPath } from "~/seo/url";
import { buildWebPage, PublicPage } from "~/seo/json-ld";
import { directorySitePath } from "~/seo/directory";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: LocaleCode; slug: string }>; searchParams: Promise<{ range?: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale, slug } = await params;
  const site = await readSiteDetailViewModel(locale, slug);
  if (!site) notFound();
  return buildDirectorySiteMetadata(locale, site);
}

export default async function SitePage({ params, searchParams }: Props) {
  const [{ locale, slug }, query] = await Promise.all([params, searchParams]);
  const range = query.range === "30d" || query.range === "all" ? query.range : "90d";
  const [model, t] = await Promise.all([
    readSiteDetailViewModel(locale, slug, range),
    getTranslations({ locale, namespace: "PublicNav" }),
  ]);
  if (!model) notFound();
  const siteUrl = buildAbsoluteUrl(localizedPath(locale, directorySitePath(slug)));
  return (
    <PublicPage data={buildWebPage({
      name: model.name,
      description: model.summary,
      url: siteUrl,
      breadcrumbs: [
        { name: t("directory"), url: buildAbsoluteUrl(localizedPath(locale, "/")) },
        { name: model.name, url: siteUrl },
      ],
      mainEntity: { "@type": "Service", name: model.name, description: model.summary, url: siteUrl },
    })}>
      <SiteDetail
        model={model}
        locale={locale}
        importAction={
          <DirectoryImportAction
            site={model.importSite}
            json={model.importJson}
          />
        }
      />
    </PublicPage>
  );
}
