import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppLink } from "~/components/navigation/app-link";
import { ModelCatalogBrowser } from "~/components/models/model-catalog-browser";
import { modelTestIds } from "~/components/models/test-ids";
import { readModelCatalog } from "~/server/directory/model-presentation";
import { buildModelMetadata } from "~/seo/models";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: "zh-cn" | "en" }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Models" });
  return buildModelMetadata(locale, "/models", t("title"), t("subtitle"));
}

export default async function ModelCatalogPage({ params }: { params: Promise<{ locale: "zh-cn" | "en" }> }) {
  const [{ locale }, { items }] = await Promise.all([params, readModelCatalog()]);
  const t = await getTranslations({ locale, namespace: "Models" });
  return <main className="mx-auto w-full max-w-[76rem] px-4 py-8 sm:px-6">
    <header className="mb-6 border-b pb-6"><p className="font-mono text-xs text-muted-foreground">{t("count", { count: items.length })}</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{t("title")}</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">{t("subtitle")}</p></header>
    {items.length === 0
      ? <section data-testid={modelTestIds.catalogGlobalEmpty} className="rounded-lg border border-dashed p-8 text-center"><h2 className="font-semibold">{t("empty.globalTitle")}</h2><p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{t("empty.globalDesc")}</p><AppLink href="/" locale={locale} className="mt-4 inline-flex text-sm font-medium text-brand">{t("empty.browseSites")} →</AppLink></section>
      : <ModelCatalogBrowser items={items} locale={locale} />}
  </main>;
}
