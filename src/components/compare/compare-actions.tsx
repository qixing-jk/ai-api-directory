"use client";

import { ArrowLeftRight, Plus, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { AppLink } from "~/components/navigation/app-link";
import { CopyControl } from "~/components/directory/copy-control";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { writeSiteComparisonQuery } from "~/contracts/public/site-comparison";
import { MAX_COMPARISON_SITES } from "~/contracts/public/site-comparison";
import type { LocaleCode } from "~/i18n/locales";
import type { ComparisonChoice, SiteComparisonViewModel } from "~/view-models/site-comparison";
import { compareTestIds as ids } from "./test-ids";

export const focusStorageKey = "site-compare-focus";

function queryFor(
  slugs: string[],
  differencesOnly: boolean,
  models: "all" | "shared",
) {
  const params = writeSiteComparisonQuery(new URLSearchParams(), {
    slugs,
    differencesOnly,
    models,
  });
  return Object.fromEntries(params.entries());
}

export function CompareActions({
  view,
  choices,
  locale,
}: {
  view: SiteComparisonViewModel;
  choices: ComparisonChoice[];
  locale: LocaleCode;
}) {
  const t = useTranslations("SiteCompare");
  const [addOpen, setAddOpen] = useState(false);
  const slugs = view.sites.map((site) => site.slug);
  const differencesOnly = view.notices.differencesOnly;
  const models = view.coverage.filter;
  const diffHref = {
    pathname: "/compare" as const,
    query: queryFor(slugs, !differencesOnly, models),
  };
  const editHref = {
    pathname: "/" as const,
    query: {
      select: "1",
      ...(slugs.length > 0 ? { sites: slugs.join(",") } : {}),
    },
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant={differencesOnly ? "default" : "outline"} size="sm">
        <AppLink
          href={diffHref}
          data-testid={ids.diffToggle}
          aria-current={differencesOnly ? "true" : undefined}
          aria-label={differencesOnly ? t("diffOff") : t("diffOn")}
          title={t("diffHint")}
        >
          <ArrowLeftRight className="size-3.5" aria-hidden="true" />
          {t("diffOn")}
        </AppLink>
      </Button>
      <CopyControl
        kind="address"
        text={view.shareUrl}
        testId={ids.share}
        label={t("share")}
        labelCopied={t("shareCopied")}
        manualHint={t("manualShareHint")}
        className="w-auto"
      />
      <AddSiteDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        choices={choices.filter((choice) => !slugs.includes(choice.slug))}
        disabled={slugs.length >= MAX_COMPARISON_SITES}
        current={{ slugs, differencesOnly, models }}
      />
      <AppLink
        href={editHref}
        locale={locale}
        className="ml-auto inline-flex h-8 items-center rounded-md px-2 text-xs font-medium text-focus hover:underline"
      >
        {t("editSelection")}
      </AppLink>
    </div>
  );
}

function AddSiteDialog({
  open,
  onOpenChange,
  choices,
  disabled,
  current,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  choices: ComparisonChoice[];
  disabled: boolean;
  current: { slugs: string[]; differencesOnly: boolean; models: "all" | "shared" };
}) {
  const t = useTranslations("SiteCompare");
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return choices;
    return choices.filter(
      (choice) =>
        choice.name.toLowerCase().includes(needle) ||
        choice.hostname.toLowerCase().includes(needle),
    );
  }, [choices, query]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid={ids.addSite}
          disabled={disabled}
          aria-disabled={disabled}
          title={disabled ? t("addSiteLimit") : undefined}
        >
          <Plus className="size-3.5" aria-hidden="true" />
          {t("addSite")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("addSiteTitle")}</DialogTitle>
          <DialogDescription>
            {disabled ? t("addSiteLimit") : t("addSiteDesc", { max: MAX_COMPARISON_SITES })}
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            data-testid={ids.addSiteSearch}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("addSiteSearch")}
            aria-label={t("addSiteSearch")}
            className="pl-8"
          />
        </div>
        {matches.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t("addSiteEmpty")}
          </p>
        ) : (
          <ul className="divide-y border-y">
            {matches.map((choice) => (
              <li key={choice.slug}>
                <AppLink
                  href={{
                    pathname: "/compare",
                    query: queryFor(
                      [...current.slugs, choice.slug],
                      current.differencesOnly,
                      current.models,
                    ),
                  }}
                  data-testid={ids.addSiteOption(choice.slug)}
                  onClick={() => onOpenChange(false)}
                  className="flex min-h-10 items-center justify-between gap-3 px-1 py-2 text-sm hover:text-brand"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{choice.name}</span>
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {choice.hostname}
                    </span>
                  </span>
                  <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </AppLink>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RemoveSiteLink({
  slug,
  name,
  href,
  focusTarget,
  compact = false,
}: {
  slug: string;
  name: string;
  href: { pathname: "/compare"; query: Record<string, string> };
  focusTarget: string;
  compact?: boolean;
}) {
  const t = useTranslations("SiteCompare");
  return (
    <AppLink
      href={href}
      data-testid={ids.removeSite(slug)}
      aria-label={t("removeSite", { name })}
      title={t("removeSite", { name })}
      onClick={() => {
        try {
          window.sessionStorage.setItem(focusStorageKey, focusTarget);
        } catch {
          // Storage may be unavailable; removal still works without focus transfer.
        }
      }}
      className="inline-grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
    >
      <X className={compact ? "size-4" : "size-3.5"} aria-hidden="true" />
    </AppLink>
  );
}

export function removeQuery(
  view: SiteComparisonViewModel,
  slug: string,
) {
  return queryFor(
    view.sites.map((site) => site.slug).filter((entry) => entry !== slug),
    view.notices.differencesOnly,
    view.coverage.filter,
  );
}

export function focusTargetFor(
  view: SiteComparisonViewModel,
  removedSlug: string,
) {
  const remaining = view.sites.filter((site) => site.slug !== removedSlug);
  const index = view.sites.findIndex((site) => site.slug === removedSlug);
  const next =
    remaining[Math.min(index, remaining.length - 1)] ?? undefined;
  if (remaining.length === 1) return ids.pickerOption(remaining[0]!.slug);
  return next ? ids.siteColumn(next.slug) : ids.addSite;
}
