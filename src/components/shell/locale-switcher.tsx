"use client";

import { Check, Languages } from "lucide-react";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { useSearchParams } from "next/navigation";
import { AppLink } from "~/components/navigation/app-link";
import { shellTestIds } from "~/components/shell/test-ids";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { usePathname } from "~/i18n/navigation";
import { getLocaleByCode, locales, type LocaleCode } from "~/i18n/locales";

export function LocaleSwitcher({
  currentLocale,
}: {
  currentLocale: LocaleCode;
}) {
  const t = useTranslations("PublicNav");
  const pathname = usePathname();
  const params = useParams<{ slug?: string; modelKey?: string }>();
  const searchParams = useSearchParams();
  const href = pathname === "/sites/[slug]" && params.slug
    ? { pathname: "/sites/[slug]" as const, params: { slug: params.slug } }
    : pathname === "/models/[modelKey]" && params.modelKey
      ? { pathname: "/models/[modelKey]" as const, params: { modelKey: params.modelKey } }
      : pathname === "/models"
        ? { pathname: "/models" as const, query: Object.fromEntries(searchParams.entries()) }
        : pathname === "/compare"
          ? { pathname: "/compare" as const, query: Object.fromEntries(searchParams.entries()) }
          : pathname === "/"
            ? { pathname: "/" as const, query: Object.fromEntries(searchParams.entries()) }
            : "/";
  const currentLocaleDefinition = getLocaleByCode(currentLocale);
  const currentLocaleLabel =
    currentLocaleDefinition?.nativeLabel ?? currentLocale;
  const label = t("language");

  return (
    // Non-modal: a navigation menu must not apply aria-hidden to the page while
    // it is open. Doing so during hydration mutates server-rendered nodes that
    // React has not hydrated yet and triggers a hydration mismatch.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`${label}: ${currentLocaleLabel}`}
          title={`${label}: ${currentLocaleLabel}`}
          data-testid={shellTestIds.localeMenuTrigger}
        >
          <Languages className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        {locales.map((locale) => {
          const active = locale.urlCode === currentLocale;

          return (
            <DropdownMenuItem key={locale.urlCode} asChild>
              <AppLink
                href={href}
                locale={locale.urlCode}
                aria-current={active ? "page" : undefined}
                className="w-full"
                data-testid={shellTestIds.localeMenuOption(locale.urlCode)}
              >
                <span>{locale.nativeLabel}</span>
                {active ? (
                  <Check
                    className="ml-auto h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : null}
              </AppLink>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
