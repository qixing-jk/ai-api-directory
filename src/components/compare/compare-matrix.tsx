"use client";

import { ChevronDown, CircleHelp, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { ExternalLink } from "~/components/navigation/external-link";
import { BrandMark } from "~/components/directory/brand-mark";
import { CopyControl } from "~/components/directory/copy-control";
import { HubBadge, VerificationLabel } from "~/components/directory/site-badges";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import type { LocaleCode } from "~/i18n/locales";
import type {
  CompareCellViewModel,
  CompareRowViewModel,
  CompareSectionViewModel,
  SiteComparisonViewModel,
} from "~/view-models/site-comparison";
import { compareTestIds as ids } from "./test-ids";

const toneText = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  success: "text-success",
  warning: "text-warning",
} as const;

export function countHiddenRows(
  view: SiteComparisonViewModel,
  differencesOnly: boolean,
) {
  if (!differencesOnly) return 0;
  return view.sections.reduce(
    (total, section) =>
      total + section.rows.filter((row) => row.same).length,
    0,
  );
}

function CompareCellValue({
  value,
  same,
}: {
  value: CompareCellViewModel;
  same: boolean;
}) {
  const display = value.display ?? "—";
  const tone = same ? "muted" : value.tone ?? "default";
  const text = <span className="wrap-anywhere">{display}</span>;
  let body: ReactNode = text;
  if (value.details && value.details.length > 0) {
    body = (
      <details className="min-w-0">
        <summary className="cursor-pointer text-xs text-focus marker:text-muted-foreground">
          {display}
        </summary>
        <ul className="mt-1 space-y-1">
          {value.details.map((detail) => (
            <li key={detail.href}>
              <ExternalLink
                href={detail.href}
                className="text-xs leading-5 wrap-anywhere text-focus hover:underline [&_svg]:size-3"
              >
                {detail.label}
              </ExternalLink>
            </li>
          ))}
        </ul>
      </details>
    );
  } else if (value.copyText) {
    body = (
      <CopyControl
        kind="address"
        text={value.copyText}
        testId={`${ids.page}-copy-${value.copyText}`}
        accessibleLabel={value.copyLabel}
        compact
      >
        {value.href && value.linkKind === "external" ? (
          <ExternalLink
            href={value.href}
            showIcon={false}
            className="min-w-0 text-xs text-focus hover:underline"
          >
            {text}
          </ExternalLink>
        ) : (
          text
        )}
      </CopyControl>
    );
  } else if (value.href) {
    body =
      value.linkKind === "external" ? (
        <ExternalLink
          href={value.href}
          className="text-xs text-focus hover:underline [&_svg]:size-3"
        >
          {text}
        </ExternalLink>
      ) : (
        <a href={value.href} className="text-focus hover:underline">
          {text}
        </a>
      );
  }
  return (
    <div className={`min-w-0 text-sm leading-5 ${toneText[tone]}`}>
      {body}
      {value.secondary && (
        <span
          className={`mt-0.5 block text-xs ${
            value.tone === "warning" ? "text-warning" : "text-muted-foreground"
          }`}
        >
          {value.secondary}
        </span>
      )}
    </div>
  );
}

function HintPopover({ hint, rowKey }: { hint: string; rowKey: string }) {
  const t = useTranslations("SiteCompare");
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label={t("hintLabel")}
        data-testid={ids.hint(rowKey)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
        className="inline-grid size-4 place-items-center rounded-full text-muted-foreground hover:text-foreground"
      >
        <CircleHelp className="size-3" aria-hidden="true" />
      </button>
      {open && (
        <span
          id={panelId}
          role="note"
          className="absolute top-[calc(100%+0.375rem)] left-0 z-20 w-56 rounded-md border bg-surface-elevated px-2.5 py-2 text-xs leading-5 font-normal text-muted-foreground shadow-md"
        >
          <span className="flex items-start justify-between gap-2">
            <span>{hint}</span>
            <button
              type="button"
              aria-label={t("hintClose")}
              onClick={() => setOpen(false)}
              className="mt-0.5 grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-surface-muted"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </span>
        </span>
      )}
    </span>
  );
}

function RowLabel({ row }: { row: CompareRowViewModel }) {
  const t = useTranslations("SiteCompare");
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="text-xs text-muted-foreground">{row.label}</span>
      {row.hint && <HintPopover hint={row.hint} rowKey={row.key} />}
      {row.same && (
        <span className="rounded-sm border px-1 font-mono text-[10px] text-muted-foreground">
          {t("same")}
        </span>
      )}
    </span>
  );
}

function visibleRows(
  section: CompareSectionViewModel,
  differencesOnly: boolean,
) {
  return differencesOnly
    ? section.rows.filter((row) => !row.same)
    : section.rows;
}

function sectionAllSame(section: CompareSectionViewModel) {
  return section.rows.length > 0 && section.rows.every((row) => row.same);
}

function SectionNotes({
  section,
  siteCount,
}: {
  section: CompareSectionViewModel;
  siteCount: number;
}) {
  const t = useTranslations("SiteCompare");
  if (section.notes.length === 0) return null;
  return (
    <ul className="space-y-1.5">
      {section.notes.map((note) => (
        <li
          key={note.label}
          className="flex flex-wrap gap-x-2 text-xs leading-5 text-muted-foreground"
        >
          <span className="font-medium text-foreground">{note.label}</span>
          <span className="font-mono tabular-nums">
            {note.siteCount === siteCount
              ? t("allSites")
              : `${note.siteCount}/${siteCount}`}
          </span>
          <span className="basis-full">{note.body}</span>
        </li>
      ))}
    </ul>
  );
}

function SiteIdentity({
  view,
  slug,
  locale,
  importActions,
}: {
  view: SiteComparisonViewModel;
  slug: string;
  locale: LocaleCode;
  importActions?: Record<string, ReactNode>;
}) {
  const t = useTranslations("SiteCompare");
  const site = view.sites.find((entry) => entry.slug === slug)!;
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <BrandMark
        slug={site.slug}
        name={site.name}
        className="size-9 rounded-md text-[11px]"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <AppLink
            href={{ pathname: "/sites/[slug]", params: { slug: site.slug } }}
            locale={locale}
            className="truncate text-sm font-semibold tracking-tight hover:text-brand"
          >
            {site.name}
          </AppLink>
          <ExternalLink
            href={site.endpoints.find(({ kind }) => kind === "homepage")?.url ?? ""}
            showIcon={false}
            className="font-mono text-[10px] text-muted-foreground hover:text-brand"
          >
            {site.hostname}
          </ExternalLink>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <HubBadge status={site.hubSupport} />
          <VerificationLabel status={site.verification} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {importActions?.[site.slug] ?? (
            <AppLink
              href={{
                pathname: "/sites/[slug]",
                params: { slug: site.slug },
                hash: "import",
              }}
              locale={locale}
              className="inline-flex min-h-8 max-w-full items-center rounded-md border px-2 text-xs hover:bg-surface-muted"
            >
              {t("import.button")}
            </AppLink>
          )}
          <AppLink
            href={{ pathname: "/sites/[slug]", params: { slug: site.slug } }}
            locale={locale}
            className="inline-flex min-h-8 items-center px-1.5 text-xs text-focus hover:underline"
          >
            {t("viewDetails")}
          </AppLink>
        </div>
      </div>
    </div>
  );
}

function CollapsedGroup({
  section,
  expanded,
  onToggle,
}: {
  section: CompareSectionViewModel;
  expanded: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations("SiteCompare");
  return (
    <button
      type="button"
      data-testid={ids.collapsedGroup(section.key)}
      aria-expanded={expanded}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 border-b bg-surface-muted/40 px-3 py-2 text-left text-xs hover:bg-surface-muted/70"
    >
      <span className="flex items-center gap-2">
        <ChevronDown
          className={`size-3.5 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
        <span className="font-semibold tracking-tight">{section.title}</span>
        <span className="text-muted-foreground">
          {t("section.identicalCount", { count: section.rows.length })}
        </span>
      </span>
      <span className="text-focus">
        {expanded ? t("section.collapse") : t("section.expand")}
      </span>
    </button>
  );
}

function DesktopMatrix({
  view,
  locale,
  differencesOnly,
  importActions,
  expandedGroups,
  toggleGroup,
}: {
  view: SiteComparisonViewModel;
  locale: LocaleCode;
  differencesOnly: boolean;
  importActions?: Record<string, ReactNode>;
  expandedGroups: string[];
  toggleGroup: (key: string) => void;
}) {
  const t = useTranslations("SiteCompare");
  const names = view.sites.map((site) => site.name).join(", ");
  return (
    <div data-testid={ids.desktopMatrix} className="hidden md:block">
      <div className="overflow-hidden rounded-[10px] border bg-surface shadow-xs">
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">{t("matrix.caption", { names })}</caption>
          <colgroup>
            <col className="w-[10.5rem]" />
            {view.sites.map((site) => (
              <col key={site.slug} />
            ))}
          </colgroup>
          <thead className="border-b bg-surface-muted/40">
            <tr>
              <th scope="col" className="p-3 text-left align-bottom">
                <span className="sr-only">{t("matrix.attribute")}</span>
              </th>
              {view.sites.map((site) => (
                <th
                  key={site.slug}
                  scope="col"
                  data-testid={ids.siteColumn(site.slug)}
                  tabIndex={-1}
                  className="border-l border-border p-3 text-left align-top font-normal outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <SiteIdentity
                    view={view}
                    slug={site.slug}
                    locale={locale}
                    importActions={importActions}
                  />
                </th>
              ))}
            </tr>
          </thead>
          {view.sections.map((section) => {
            const allSame = differencesOnly && sectionAllSame(section);
            const expanded = expandedGroups.includes(section.key);
            if (allSame && !expanded) {
              return (
                <tbody key={section.key}>
                  <tr>
                    <td colSpan={view.sites.length + 1} className="p-0">
                      <CollapsedGroup
                        section={section}
                        expanded={false}
                        onToggle={() => toggleGroup(section.key)}
                      />
                    </td>
                  </tr>
                </tbody>
              );
            }
            const rows = allSame ? section.rows : visibleRows(section, differencesOnly);
            return (
              <tbody key={section.key}>
                <tr>
                  <th
                    colSpan={view.sites.length + 1}
                    scope="colgroup"
                    className="border-y bg-surface-muted/50 px-3 py-2 text-left text-xs font-semibold tracking-tight"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span>{section.title}</span>
                      {allSame && expanded && (
                        <button
                          type="button"
                          onClick={() => toggleGroup(section.key)}
                          className="text-[11px] font-normal text-focus hover:underline"
                        >
                          {t("section.collapse")}
                        </button>
                      )}
                    </span>
                  </th>
                </tr>
                {rows.length === 0 ? (
                  <tr className="border-b">
                    <td
                      colSpan={view.sites.length + 1}
                      className="px-3 py-3 text-xs text-muted-foreground"
                    >
                      {t("sectionSame")}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.key} className="border-b last:border-b-0">
                      <th
                        scope="row"
                        className="px-3 py-2.5 text-left align-top font-normal"
                      >
                        <RowLabel row={row} />
                      </th>
                      {row.values.map((value, index) => (
                        <td
                          key={`${row.key}-${view.sites[index]?.slug ?? index}`}
                          className="border-l border-border px-3 py-2.5 align-top"
                        >
                          <CompareCellValue value={value} same={row.same} />
                        </td>
                      ))}
                    </tr>
                  ))
                )}
                {section.notes.length > 0 && (
                  <tr className="border-b bg-surface-muted/20">
                    <td colSpan={view.sites.length + 1} className="px-3 py-2.5">
                      <SectionNotes section={section} siteCount={view.sites.length} />
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      </div>
    </div>
  );
}

function PairBar({
  view,
  pair,
  setPair,
}: {
  view: SiteComparisonViewModel;
  pair: string[];
  setPair: (pair: string[]) => void;
}) {
  const t = useTranslations("SiteCompare");
  return (
    <div
      data-testid={ids.mobilePairBar}
      className="flex flex-wrap items-center gap-2 rounded-[10px] border bg-surface px-2.5 py-2"
    >
      <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
        {t("mobilePair.label")}
      </span>
      {[0, 1].map((side) => {
        const slug = pair[side] ?? view.sites[side]?.slug;
        const site = view.sites.find((entry) => entry.slug === slug);
        if (!site) return null;
        return (
          <span key={side} className="flex items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid={ids.pairTrigger(side)}
                  className="max-w-[8.5rem] gap-1.5"
                >
                  <BrandMark
                    slug={site.slug}
                    name={site.name}
                    className="size-5 rounded text-[8px]"
                  />
                  <span className="truncate">{site.name}</span>
                  <ChevronDown className="size-3 text-muted-foreground" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-44">
                {view.sites.map((option) => (
                  <DropdownMenuItem
                    key={option.slug}
                    data-testid={ids.pairOption(side, option.slug)}
                    aria-current={option.slug === site.slug ? "true" : undefined}
                    onClick={() => {
                      const next = [...pair];
                      next[side] = option.slug;
                      setPair(next);
                    }}
                  >
                    {option.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {side === 0 && (
              <span className="font-mono text-[10px] text-muted-foreground">VS</span>
            )}
          </span>
        );
      })}
      <span className="basis-full text-[10px] text-muted-foreground">
        {t("mobilePair.note")}
      </span>
    </div>
  );
}

function MobileMatrix({
  view,
  locale,
  differencesOnly,
  importActions,
  expandedGroups,
  toggleGroup,
}: {
  view: SiteComparisonViewModel;
  locale: LocaleCode;
  differencesOnly: boolean;
  importActions?: Record<string, ReactNode>;
  expandedGroups: string[];
  toggleGroup: (key: string) => void;
}) {
  const t = useTranslations("SiteCompare");
  const [pair, setPair] = useState<string[]>(() =>
    view.sites.slice(0, 2).map((site) => site.slug),
  );
  const validPair = pair.filter((slug) =>
    view.sites.some((site) => site.slug === slug),
  );
  for (const site of view.sites) {
    if (validPair.length >= 2) break;
    if (!validPair.includes(site.slug)) validPair.push(site.slug);
  }
  const pairSites = validPair
    .slice(0, 2)
    .map((slug) => view.sites.find((site) => site.slug === slug))
    .filter((site): site is SiteComparisonViewModel["sites"][number] => Boolean(site));
  const indices = pairSites.map((site) => view.sites.findIndex((entry) => entry.slug === site.slug));
  return (
    <div data-testid={ids.mobileMatrix} className="space-y-4 md:hidden">
      {view.sites.length > 1 && <PairBar view={view} pair={validPair} setPair={setPair} />}
      <div className="overflow-hidden rounded-[10px] border bg-surface">
        <div className="grid grid-cols-[5.25rem_repeat(2,minmax(0,1fr))] border-b bg-surface-muted/40">
          <span className="px-2 py-2 text-[10px] text-muted-foreground">
            {t("matrix.attribute")}
          </span>
          {pairSites.map((site) => (
            <span
              key={site.slug}
              data-testid={ids.mobileSiteColumn(site.slug)}
              className="min-w-0 border-l px-2 py-2"
            >
              <span className="flex items-center gap-1.5">
                <BrandMark
                  slug={site.slug}
                  name={site.name}
                  className="size-6 rounded text-[8px]"
                />
                <AppLink
                  href={{ pathname: "/sites/[slug]", params: { slug: site.slug } }}
                  locale={locale}
                  className="truncate text-xs font-semibold hover:text-brand"
                >
                  {site.name}
                </AppLink>
              </span>
              {importActions?.[site.slug] && (
                <span className="mt-1 flex max-w-full text-[10px] [&_button]:h-6 [&_button]:max-w-full [&_button]:px-1.5 [&_button]:text-[10px]">
                  {importActions[site.slug]}
                </span>
              )}
            </span>
          ))}
        </div>
        {view.sections.map((section) => {
          const allSame = differencesOnly && sectionAllSame(section);
          const expanded = expandedGroups.includes(section.key);
          if (allSame && !expanded) {
            return (
              <CollapsedGroup
                key={section.key}
                section={section}
                expanded={false}
                onToggle={() => toggleGroup(section.key)}
              />
            );
          }
          const rows = allSame ? section.rows : visibleRows(section, differencesOnly);
          return (
            <section key={section.key}>
              <h2 className="border-y bg-surface-muted/50 px-2 py-1.5 text-[11px] font-semibold tracking-tight">
                {section.title}
              </h2>
              {rows.length === 0 ? (
                <p className="px-2 py-2 text-xs text-muted-foreground">
                  {t("sectionSame")}
                </p>
              ) : (
                rows.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-[5.25rem_repeat(2,minmax(0,1fr))] border-b last:border-b-0"
                  >
                    <div className="px-2 py-2">
                      <RowLabel row={row} />
                    </div>
                    {indices.map((index, position) => (
                      <div
                        key={`${row.key}-${pairSites[position]?.slug ?? position}`}
                        className="min-w-0 border-l px-2 py-2"
                      >
                        <CompareCellValue
                          value={row.values[index] ?? { display: "—", missing: true }}
                          same={row.same}
                        />
                      </div>
                    ))}
                  </div>
                ))
              )}
              {section.notes.length > 0 && (
                <div className="border-b px-2 py-2">
                  <SectionNotes section={section} siteCount={view.sites.length} />
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function CompareMatrix({
  view,
  locale,
  differencesOnly,
  importActions,
}: {
  view: SiteComparisonViewModel;
  locale: LocaleCode;
  differencesOnly: boolean;
  importActions?: Record<string, ReactNode>;
}) {
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const toggleGroup = (key: string) =>
    setExpandedGroups((groups) =>
      groups.includes(key)
        ? groups.filter((group) => group !== key)
        : [...groups, key],
    );
  return (
    <>
      <DesktopMatrix
        view={view}
        locale={locale}
        differencesOnly={differencesOnly}
        importActions={importActions}
        expandedGroups={expandedGroups}
        toggleGroup={toggleGroup}
      />
      <MobileMatrix
        view={view}
        locale={locale}
        differencesOnly={differencesOnly}
        importActions={importActions}
        expandedGroups={expandedGroups}
        toggleGroup={toggleGroup}
      />
    </>
  );
}
