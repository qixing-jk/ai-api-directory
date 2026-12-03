import { Grid2X2Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { LocaleSwitcher } from "~/components/shell/locale-switcher";
import { ThemeToggle } from "~/components/shell/theme-toggle";
import { Badge } from "~/components/ui/badge";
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
        <div className="mx-auto flex h-14 max-w-[76rem] items-center justify-between gap-3 px-4 sm:px-6">
          <AppLink
            href="/"
            locale={locale}
            className="flex items-center gap-2.5 text-sm font-semibold tracking-tight"
          >
            <span className="grid size-6 place-items-center rounded-md bg-primary text-primary-foreground">
              <Grid2X2Plus className="size-3.5" aria-hidden="true" />
            </span>
            AI API Directory
            <Badge
              variant="outline"
              className="hidden rounded-full bg-surface-muted/70 text-[10px] text-muted-foreground sm:inline-flex"
            >
              {t("registry")}
            </Badge>
          </AppLink>
          <div className="flex items-center gap-1">
            <LocaleSwitcher currentLocale={locale} />
            <ThemeToggle />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
