import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DirectoryBrowser } from "~/components/directory/directory-browser";
import { readDirectoryViewModel } from "~/server/directory/presentation";
import { DirectoryImportDialog } from "~/features/directory/import-dialog";
import { buildPublicPageMetadata } from "~/seo/metadata";
import { buildAbsoluteUrl, localizedPath } from "~/seo/url";
import { buildItemList, PublicPage } from "~/seo/json-ld";
import { directorySitePath } from "~/seo/directory";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: "zh-cn" | "en" }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return buildPublicPageMetadata({
    localeCode: locale,
    path: "/",
    title: t("siteName"),
    description: t("publicDescription"),
  });
}

export default async function PublicLocaleHomePage({
  params,
}: {
  params: Promise<{ locale: "zh-cn" | "en" }>;
}) {
  const { locale } = await params;
  const model = await readDirectoryViewModel(locale);
  const publicUrl = buildAbsoluteUrl(localizedPath(locale, "/"));

  return (
    <PublicPage data={buildItemList(model.sites.map((site) => ({
      "@type": "Service",
      name: site.name,
      description: site.summary,
      url: buildAbsoluteUrl(localizedPath(locale, directorySitePath(site.slug))),
    })), publicUrl)}>
      <main>
        <DirectoryBrowser
          model={model}
          locale={locale}
          importActions={Object.fromEntries(
            model.imports.map(({ site, json }) => [
              site.slug,
              <DirectoryImportDialog key={site.slug} site={site} json={json} />,
            ]),
          )}
        />
      </main>
    </PublicPage>
  );
}
