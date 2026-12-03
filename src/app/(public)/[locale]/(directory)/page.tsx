import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DirectoryBrowser } from "~/components/directory/directory-browser";
import { readDirectoryViewModel } from "~/server/directory/presentation";
import { DirectoryImportDialog } from "~/features/directory/import-dialog";
import {
  buildPageMetadata,
  getPublicDiscoveryLocalePaths,
} from "~/seo/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: "zh-cn" | "en" }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return buildPageMetadata({
    localeCode: locale,
    canonicalPath: `/${locale}`,
    title: t("siteName"),
    description: t("publicDescription"),
    robots: { index: locale === "zh-cn", follow: true },
    localePaths: getPublicDiscoveryLocalePaths(),
  });
}

export default async function PublicLocaleHomePage({
  params,
}: {
  params: Promise<{ locale: "zh-cn" | "en" }>;
}) {
  const { locale } = await params;
  const model = await readDirectoryViewModel(locale);

  return (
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
  );
}
