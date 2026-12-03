import { notFound } from "next/navigation";
import { SiteDetail } from "~/components/directory/site-detail";
import type { LocaleCode } from "~/i18n/locales";
import { buildDirectorySiteMetadata } from "~/seo/directory";
import { readSiteDetailViewModel } from "~/server/directory/presentation";
import { DirectoryImportAction } from "~/features/directory/import-action";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: LocaleCode; slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale, slug } = await params;
  const site = await readSiteDetailViewModel(locale, slug);
  if (!site) notFound();
  return buildDirectorySiteMetadata(locale, site);
}

export default async function SitePage({ params }: Props) {
  const { locale, slug } = await params;
  const model = await readSiteDetailViewModel(locale, slug);
  if (!model) notFound();
  return (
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
  );
}
