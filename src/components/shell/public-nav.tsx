"use client";

import { AppLink } from "~/components/navigation/app-link";
import { usePathname } from "~/i18n/navigation";
import type { LocaleCode } from "~/i18n/locales";

export function PublicNav({ locale, labels, mobile = false }: { locale: LocaleCode; labels: { sites: string; models: string; navigation: string }; mobile?: boolean }) {
  const pathname = usePathname();
  const modelsActive = pathname === "/models" || pathname === "/models/[modelKey]";
  return mobile ? <nav aria-label={labels.navigation} className="grid h-10 grid-cols-2 border-b text-sm sm:hidden">
      <AppLink href="/" locale={locale} aria-current={!modelsActive ? "page" : undefined} className={`grid place-items-center border-b-2 ${!modelsActive ? "border-primary font-medium" : "border-transparent text-muted-foreground"}`}>{labels.sites}</AppLink>
      <AppLink href="/models" locale={locale} aria-current={modelsActive ? "page" : undefined} className={`grid place-items-center border-b-2 ${modelsActive ? "border-primary font-medium" : "border-transparent text-muted-foreground"}`}>{labels.models}</AppLink>
    </nav> : <nav aria-label={labels.navigation} className="hidden items-center gap-3 border-l pl-4 text-sm sm:flex">
      <AppLink href="/" locale={locale} aria-current={!modelsActive ? "page" : undefined} className={!modelsActive ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"}>{labels.sites}</AppLink>
      <AppLink href="/models" locale={locale} aria-current={modelsActive ? "page" : undefined} className={modelsActive ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"}>{labels.models}</AppLink>
    </nav>
}
