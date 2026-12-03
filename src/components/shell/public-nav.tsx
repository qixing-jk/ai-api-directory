"use client";

import { AppLink } from "~/components/navigation/app-link";
import { usePathname } from "~/i18n/navigation";
import type { LocaleCode } from "~/i18n/locales";

type PublicNavLabels = {
  sites: string;
  models: string;
  compare: string;
  navigation: string;
};

function activeSection(pathname: string) {
  if (pathname === "/compare") return "compare";
  if (pathname === "/models" || pathname === "/models/[modelKey]") return "models";
  return "sites";
}

export function PublicNav({
  locale,
  labels,
  mobile = false,
}: {
  locale: LocaleCode;
  labels: PublicNavLabels;
  mobile?: boolean;
}) {
  const pathname = usePathname();
  const active = activeSection(pathname);
  const items = [
    { key: "sites", href: "/", label: labels.sites },
    { key: "models", href: "/models", label: labels.models },
    { key: "compare", href: "/compare", label: labels.compare },
  ] as const;
  return mobile ? (
    <nav
      aria-label={labels.navigation}
      className="grid h-10 grid-cols-3 border-b text-sm sm:hidden"
    >
      {items.map((item) => {
        const current = active === item.key;
        return (
          <AppLink
            key={item.key}
            href={item.href}
            locale={locale}
            aria-current={current ? "page" : undefined}
            className={`grid place-items-center border-b-2 ${
              current
                ? "border-primary font-medium"
                : "border-transparent text-muted-foreground"
            }`}
          >
            {item.label}
          </AppLink>
        );
      })}
    </nav>
  ) : (
    <nav
      aria-label={labels.navigation}
      className="hidden items-center gap-3 border-l pl-4 text-sm sm:flex"
    >
      {items.map((item) => {
        const current = active === item.key;
        return (
          <AppLink
            key={item.key}
            href={item.href}
            locale={locale}
            aria-current={current ? "page" : undefined}
            className={
              current
                ? "font-medium text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }
          >
            {item.label}
          </AppLink>
        );
      })}
    </nav>
  );
}
