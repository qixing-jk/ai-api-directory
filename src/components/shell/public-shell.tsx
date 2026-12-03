import { Grid2X2Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { LocaleSwitcher } from "~/components/shell/locale-switcher";
import { ThemeToggle } from "~/components/shell/theme-toggle";
import { PublicNav } from "~/components/shell/public-nav";
import type { LocaleCode } from "~/i18n/locales";

export async function PublicShell({
  children,
  locale,
}: {
  children: ReactNode;
  locale: LocaleCode;
}) {
  const t = await getTranslations({ locale, namespace: "PublicNav" });
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto max-w-[76rem] px-4 sm:px-6">
        <div className="flex h-14 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
          <AppLink
            href="/"
            locale={locale}
            className="flex items-center gap-2.5 text-sm font-semibold tracking-tight"
          >
            <span className="grid size-6 place-items-center rounded-md bg-primary text-primary-foreground">
              <Grid2X2Plus className="size-3.5" aria-hidden="true" />
            </span>
            AI API Directory
          </AppLink>
          <PublicNav locale={locale} labels={{ sites: t("sites"), models: t("models"), compare: t("compare"), navigation: t("primaryNavigation") }} />
          </div>
          <div className="flex items-center gap-1">
            <LocaleSwitcher currentLocale={locale} />
            <ThemeToggle />
          </div>
        </div>
        </div>
        <PublicNav mobile locale={locale} labels={{ sites: t("sites"), models: t("models"), compare: t("compare"), navigation: t("primaryNavigation") }} />
      </header>
      {children}
    </div>
  );
}
