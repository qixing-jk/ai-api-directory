import { ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import type { LocaleCode } from "~/i18n/locales";
import type { DirectorySiteViewModel } from "~/view-models/directory";
import { getLocaleByCode } from "~/i18n/locales";
import { BrandMark } from "./brand-mark";
import { CopyControl } from "./copy-control";
import { HubBadge, VerificationLabel } from "./site-badges";
import { directoryCompareTestIds as compareIds } from "~/components/compare/test-ids";
import { MAX_COMPARISON_SITES } from "~/contracts/public/site-comparison";
import { cn } from "~/lib/cn";
import { directoryTestIds as ids } from "./test-ids";

export type DirectorySelection = {
  selected: string[];
  disabled: boolean;
  describedBy?: string;
  onToggle: (slug: string) => void;
};

type ResultsProps = {
  sites: DirectorySiteViewModel[];
  locale: LocaleCode;
  importActions?: Record<string, ReactNode>;
  selection?: DirectorySelection;
};

function SelectionToggle({
  site,
  selection,
}: {
  site: DirectorySiteViewModel;
  selection: DirectorySelection;
}) {
  const t = useTranslations("Directory.compare");
  const checked = selection.selected.includes(site.slug);
  const disabled = !checked && selection.disabled;
  return (
    <label
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-md",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
      )}
      title={disabled ? t("maxHint", { max: MAX_COMPARISON_SITES }) : undefined}
    >
      <input
        type="checkbox"
        data-testid={compareIds.selection(site.slug)}
        checked={checked}
        disabled={disabled}
        aria-describedby={selection.describedBy}
        aria-label={
          checked
            ? t("deselectSite", { name: site.name })
            : t("selectSite", { name: site.name })
        }
        onChange={() => selection.onToggle(site.slug)}
        className="size-[18px] cursor-pointer accent-[var(--primary)] disabled:cursor-not-allowed"
      />
    </label>
  );
}

const columns = [
  { key: "service", width: "w-[16%]" },
  { key: "api", width: "w-[33%]" },
  { key: "compatibility", width: "w-[13%]" },
  { key: "verification", width: "w-[17%]" },
  { key: "updated", width: "w-[8%]" },
  { key: "action", width: "w-[13%]" },
] as const;

function SiteName({
  site,
  locale,
  card,
}: {
  site: DirectorySiteViewModel;
  locale: LocaleCode;
  card?: boolean;
}) {
  const Heading = card ? "h2" : "div";
  return (
    <div className="min-w-0">
      <Heading className={card ? "text-base leading-5" : undefined}>
        <AppLink
          locale={locale}
          href={{ pathname: "/sites/[slug]", params: { slug: site.slug } }}
          data-testid={ids.detail(site.slug)}
          className="block truncate font-semibold tracking-tight transition-colors hover:text-brand"
          title={site.name}
        >
          {site.name}
        </AppLink>
      </Heading>
      <p
        title={site.hostname}
        className="mt-0.5 truncate font-mono text-xs text-muted-foreground tabular-nums"
      >
        {site.hostname}
      </p>
    </div>
  );
}

function SiteImportLink({
  site,
  locale,
}: {
  site: DirectorySiteViewModel;
  locale: LocaleCode;
}) {
  const t = useTranslations("Directory");
  return (
    <Button asChild variant="outline" size="sm">
      <AppLink
        locale={locale}
        href={{
          pathname: "/sites/[slug]",
          params: { slug: site.slug },
          hash: "import",
        }}
        data-testid={ids.import(site.slug)}
      >
        {t("exportToHub")}
        <span className="sr-only">({site.name})</span>
        <ArrowUpRight className="size-3" aria-hidden="true" />
      </AppLink>
    </Button>
  );
}

export function SiteCards({ sites, locale, importActions, selection }: ResultsProps) {
  const t = useTranslations("Directory");
  const formattingLocale = getLocaleByCode(locale)?.formattingLocale ?? locale;
  return (
    <ul
      data-testid={ids.results}
      className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
    >
      {sites.map((site) => (
        <li key={site.slug} data-testid={ids.row} className="min-w-0">
          <Card
            className={cn(
              "h-full gap-4 transition-[background-color,border-color,box-shadow,translate] duration-200 hover:border-border-strong hover:bg-surface-elevated hover:shadow-sm motion-safe:hover:-translate-y-0.5",
              selection?.selected.includes(site.slug) &&
                "border-brand/40 bg-brand/[0.035] hover:border-brand/50",
            )}
          >
            <CardHeader className="flex items-center gap-3">
              <BrandMark slug={site.slug} name={site.name} />
              <SiteName site={site} locale={locale} card />
              {selection && <SelectionToggle site={site} selection={selection} />}
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-3.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <HubBadge status={site.hubSupport} />
                <VerificationLabel status={site.verification} />
              </div>
              <p className="mb-auto line-clamp-2 min-h-10 text-sm leading-5 text-muted-foreground">
                {site.summary}
              </p>
              {site.modelCount > 0 && <div><p className="text-xs tabular-nums text-muted-foreground">{site.lowestComparableInput ? t("cardModelsWithPrice", { count: site.modelCount, price: new Intl.NumberFormat(formattingLocale, { style: "currency", currency: site.lowestComparableInput.currency, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(site.lowestComparableInput.amount) }) : t("cardModelsOnly", { count: site.modelCount })}</p>{site.lowestComparableInput?.age === "outdated" && <span className="mt-1 inline-block text-[10px] text-warning">{t("phase3.stalePrice")}</span>}{site.hasNonComparablePrices && <span className="mt-1 block text-[10px] text-muted-foreground">{t("phase3.referencePrice")}</span>}</div>}
              <Separator />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>{t(`categories.${site.category}`)}</span>
                  <time
                    dateTime={site.updatedAt}
                    title={t("updated")}
                    className="font-mono text-[11px] tabular-nums before:mr-2 before:content-['·']"
                  >
                    {site.updatedDate}
                  </time>
                </div>
                {importActions?.[site.slug] ?? (
                  <SiteImportLink site={site} locale={locale} />
                )}
              </div>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function SiteComparison({ sites, locale, importActions, selection }: ResultsProps) {
  const t = useTranslations("Directory");
  return (
    <div className="overflow-hidden rounded-[10px] border bg-surface shadow-xs">
      <Table
        className={cn("table-fixed", selection ? "min-w-[72rem]" : "min-w-[69rem]")}
        data-testid={ids.results}
      >
        <TableCaption className="sr-only">{t("view.table")}</TableCaption>
        <colgroup>
          {selection && <col className="w-11" />}
          {columns.map(({ key, width }) => (
            <col key={key} className={width} />
          ))}
        </colgroup>
        <TableHeader className="bg-surface-muted/60">
          <TableRow>
            {selection && (
              <TableHead scope="col" className="w-11 pl-3">
                <span className="sr-only">{t("compare.region")}</span>
              </TableHead>
            )}
            {columns.map(({ key }) => (
              <TableHead
                key={key}
                scope="col"
                className="px-3 text-xs text-muted-foreground first:pl-4 last:pr-4 last:text-right"
              >
                {t(`columns.${key}`)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sites.map((site) => (
            <TableRow key={site.slug} data-testid={ids.row} className="h-14">
              {selection && (
                <TableCell className="w-11 pl-3">
                  <SelectionToggle site={site} selection={selection} />
                </TableCell>
              )}
              <TableCell className="px-3 pl-4">
                <div className="flex items-center gap-2.5">
                  <BrandMark
                    slug={site.slug}
                    name={site.name}
                    className="size-8 rounded-md text-[11px]"
                  />
                  <SiteName site={site} locale={locale} />
                </div>
                {site.modelCount > 0 && <div className="mt-1 pl-10"><p className="text-[10px] tabular-nums text-muted-foreground">{site.lowestComparableInput ? t("cardModelsWithPrice", { count: site.modelCount, price: new Intl.NumberFormat(getLocaleByCode(locale)?.formattingLocale ?? locale, { style: "currency", currency: site.lowestComparableInput.currency, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(site.lowestComparableInput.amount) }) : t("cardModelsOnly", { count: site.modelCount })}</p>{site.lowestComparableInput?.age === "outdated" && <span className="text-[10px] text-warning">{t("phase3.stalePrice")}</span>}{site.hasNonComparablePrices && <span className="ml-2 text-[10px] text-muted-foreground">{t("phase3.referencePrice")}</span>}</div>}
              </TableCell>
              <TableCell className="px-3">
                <CopyControl
                  kind="address"
                  text={site.apiBaseUrl}
                  testId={ids.copyEndpoint(`table-${site.slug}`)}
                  compact
                >
                  <code
                    title={site.apiBaseUrl}
                    className="truncate font-mono text-xs tabular-nums"
                  >
                    {site.apiBaseUrl}
                  </code>
                </CopyControl>
              </TableCell>
              <TableCell className="px-3">
                <HubBadge status={site.hubSupport} />
              </TableCell>
              <TableCell className="px-3">
                <VerificationLabel status={site.verification} />
              </TableCell>
              <TableCell className="px-3">
                <time
                  className="font-mono text-xs text-muted-foreground tabular-nums"
                  dateTime={site.updatedAt}
                >
                  {site.updatedDate}
                </time>
              </TableCell>
              <TableCell className="px-3 pr-4 text-right">
                {importActions?.[site.slug] ?? (
                  <SiteImportLink site={site} locale={locale} />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
