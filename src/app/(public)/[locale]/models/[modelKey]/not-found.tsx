"use client";

import { useTranslations } from "next-intl";
import { useLocale } from "next-intl";
import { AppLink } from "~/components/navigation/app-link";
import type { LocaleCode } from "~/i18n/locales";

export default function ModelNotFound() {
  const locale = useLocale() as LocaleCode;
  const t = useTranslations("Models");
  return <main className="mx-auto max-w-2xl px-4 py-16 text-center"><h1 className="text-2xl font-semibold">{t("empty.notFoundTitle")}</h1><p className="mt-2 text-sm text-muted-foreground">{t("empty.notFoundDesc")}</p><div className="mt-6 flex justify-center gap-4 text-sm"><AppLink href="/models" locale={locale} className="text-brand">{t("empty.allModels")}</AppLink><AppLink href="/" locale={locale} className="text-brand">{t("empty.browseSites")}</AppLink></div></main>;
}
