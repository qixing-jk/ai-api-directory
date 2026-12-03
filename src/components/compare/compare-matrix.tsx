"use client";

import { CircleHelp } from "lucide-react";
import { useTranslations } from "next-intl";
import { AppLink } from "~/components/navigation/app-link";
import type { ReactNode } from "react";
import { ExternalLink } from "~/components/navigation/external-link";
import { BrandMark } from "~/components/directory/brand-mark";
import { CopyControl } from "~/components/directory/copy-control";
import { HubBadge, VerificationLabel } from "~/components/directory/site-badges";
import { compareTestIds as ids } from "./test-ids";
import {
  focusTargetFor,
  removeQuery,
  RemoveSiteLink,
} from "./compare-actions";
import type { LocaleCode } from "~/i18n/locales";
import type {
  CompareCellViewModel,
  CompareRowViewModel,
  CompareSectionViewModel,
  SiteComparisonViewModel,
} from "~/view-models/site-comparison";

const toneText = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  success: "text-success",
  warning: "text-warning",
} as const;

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

function RowLabel({ row }: { row: CompareRowViewModel }) {
  const t = useTranslations("SiteCompare");
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="text-xs text-muted-foreground">{row.label}</span>
      {row.hint && (
        <span
          tabIndex={0}
          role="note"
          aria-label={`${t("hintLabel")}: ${row.hint}`}
          title={row.hint}
          className="inline-grid size-4 place-items-center rounded-full text-muted-foreground"
        >
          <CircleHelp className="size-3" aria-hidden="true" />
        </span>
      )}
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
        <li key={note.label} className="flex flex-wrap gap-x-2 text-xs leading-5 text-muted-foreground">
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
  mobile = false,
}: {
  view: SiteComparisonViewModel;
  slug: string;
  locale: LocaleCode;
  importActions?: Record<string, ReactNode>;
  mobile?: boolean;
}) {
  const t = useTranslations("SiteCompare");
  const site = view.sites.find((entry) => entry.slug === slug)!;
  const remove = (
    <RemoveSiteLink
      slug={site.slug}
      name={site.name}
      href={{ pathname: "/compare", query: removeQuery(view, site.slug) }}
      focusTarget={focusTargetFor(view, site.slug)}
      compact={mobile}
    />
  );
  if (mobile) {
    return (
      <div className="flex min-w-0 items-center gap-2.5">
        <BrandMark
          slug={site.slug}
          name={site.name}
          className="size-8 rounded-md text-[10px]"
        />
        <div className="min-w-0 flex-1">
          <AppLink
            href={{ pathname: "/sites/[slug]", params: { slug: site.slug } }}
            locale={locale}
            className="block truncate text-sm font-semibold tracking-tight hover:text-brand"
          >
            {site.name}
          </AppLink>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <HubBadge status={site.hubSupport} />
            <VerificationLabel status={site.verification} />
          </div>
        </div>
        {remove}
      </div>
    );
  }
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
              href={{ pathname: "/sites/[slug]", params: { slug: site.slug }, hash: "import" }}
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
          {remove}
        </div>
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
  const t = useTranslations("SiteCompare");
  const names = view.sites.map((site) => site.name).join(", ");
  return (
    <>
      <div data-testid={ids.desktopMatrix} className="hidden md:block">
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">{t("matrix.caption", { names })}</caption>
          <colgroup>
            <col className="w-[10.5rem]" />
            {view.sites.map((site) => (
              <col key={site.slug} />
            ))}
          </colgroup>
          <thead className="sticky top-14 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/90">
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
            const rows = visibleRows(section, differencesOnly);
            return (
              <tbody key={section.key}>
                <tr>
                  <th
                    colSpan={view.sites.length + 1}
                    scope="colgroup"
                    className="border-y bg-surface-muted/50 px-3 py-2 text-left text-xs font-semibold tracking-tight"
                  >
                    {section.title}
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
                          <CompareCellValue
                            value={value}
                            same={row.same}
                          />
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

      <div
        data-testid={ids.mobileMatrix}
        className="space-y-7 md:hidden"
      >
        <section aria-labelledby="compare-roster-heading">
          <h2
            id="compare-roster-heading"
            className="mb-2 text-xs font-semibold tracking-tight text-muted-foreground"
          >
            {t("matrix.siteRoster")}
          </h2>
          <ul className="divide-y border-y">
            {view.sites.map((site) => (
              <li key={site.slug} className="py-2">
                <SiteIdentity
                  view={view}
                  slug={site.slug}
                  locale={locale}
                  importActions={importActions}
                  mobile
                />
              </li>
            ))}
          </ul>
        </section>
        {view.sections.map((section) => {
          const rows = visibleRows(section, differencesOnly);
          return (
            <section key={section.key} aria-labelledby={`compare-${section.key}`}>
              <h2
                id={`compare-${section.key}`}
                className="mb-2 text-sm font-semibold tracking-tight"
              >
                {section.title}
              </h2>
              <dl className="divide-y border-y">
                {rows.length === 0 ? (
                  <div className="py-3 text-xs text-muted-foreground">
                    {t("sectionSame")}
                  </div>
                ) : (
                  rows.map((row) => (
                    <div key={row.key} className="py-3">
                      <dt className="flex flex-wrap items-center gap-x-1.5">
                        <span className="text-xs font-medium text-muted-foreground">
                          {row.label}
                        </span>
                        {row.hint && (
                          <span
                            tabIndex={0}
                            role="note"
                            aria-label={`${t("hintLabel")}: ${row.hint}`}
                            title={row.hint}
                            className="inline-grid size-4 place-items-center text-muted-foreground"
                          >
                            <CircleHelp className="size-3" aria-hidden="true" />
                          </span>
                        )}
                        {row.same && (
                          <span className="rounded-sm border px-1 font-mono text-[10px] text-muted-foreground">
                            {t("same")}
                          </span>
                        )}
                      </dt>
                      <dd className="mt-1.5">
                        {row.same ? (
                          <p className="text-sm text-muted-foreground">
                            {row.values[0]?.display ?? "—"}
                          </p>
                        ) : (
                          <ul className="space-y-1.5">
                            {row.values.map((value, index) => (
                              <li
                                key={`${row.key}-${view.sites[index]?.slug ?? index}`}
                                className="flex items-start gap-2"
                              >
                                <BrandMark
                                  slug={view.sites[index]?.slug ?? ""}
                                  name={view.sites[index]?.name ?? ""}
                                  className="mt-0.5 size-6 rounded text-[8px]"
                                />
                                <div className="min-w-0 flex-1">
                                  <span className="sr-only">
                                    {view.sites[index]?.name}:{" "}
                                  </span>
                                  <CompareCellValue
                                    value={value}
                                    same={row.same}
                                          />
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </dd>
                    </div>
                  ))
                )}
              </dl>
              {section.notes.length > 0 && (
                <div className="mt-2">
                  <SectionNotes section={section} siteCount={view.sites.length} />
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
