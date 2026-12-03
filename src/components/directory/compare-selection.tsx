"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { AppLink } from "~/components/navigation/app-link";
import { BrandMark } from "~/components/directory/brand-mark";
import { Button } from "~/components/ui/button";
import { MAX_COMPARISON_SITES } from "~/contracts/public/site-comparison";
import type { LocaleCode } from "~/i18n/locales";
import type { DirectorySiteViewModel } from "~/view-models/directory";
import { directoryCompareTestIds as ids } from "~/components/compare/test-ids";

export function CompareInstruction({
  onCancel,
}: {
  onCancel: () => void;
}) {
  const t = useTranslations("Directory.compare");
  return (
    <div
      data-testid={ids.instruction}
      className="hidden flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b py-2.5 text-xs text-muted-foreground sm:flex"
    >
      <p>{t("instructions")}</p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid={ids.cancel}
        onClick={onCancel}
      >
        {t("cancel")}
      </Button>
    </div>
  );
}

export function CompareTray({
  selected,
  hiddenCount,
  locale,
  onRemove,
  onClear,
  onCancel,
  onShowSelected,
}: {
  selected: DirectorySiteViewModel[];
  hiddenCount: number;
  locale: LocaleCode;
  onRemove: (slug: string) => void;
  onClear: () => void;
  onCancel: () => void;
  onShowSelected: () => void;
}) {
  const t = useTranslations("Directory.compare");
  const count = selected.length;
  const full = count >= MAX_COMPARISON_SITES;
  const status =
    count === 0
      ? t("instructions")
      : count === 1
        ? t("needsMore", { count: 1 })
        : full
          ? t("counter", { count, max: MAX_COMPARISON_SITES })
          : t("ready", { count });
  const action = t("action", { count });
  return (
    <div
      data-testid={ids.tray}
      className="sticky bottom-0 z-20 -mx-4 mt-4 border-t bg-surface/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="font-mono text-sm tabular-nums">
          <span className="sr-only">{t("counter", { count, max: MAX_COMPARISON_SITES })}</span>
          <span aria-hidden="true">
            {count}/{MAX_COMPARISON_SITES}
          </span>
        </p>
        <ul className="order-3 flex basis-full items-center gap-1.5 overflow-x-auto pb-0.5 [-webkit-overflow-scrolling:touch] sm:order-none sm:basis-auto sm:flex-1">
          {selected.map((site) => (
            <li key={site.slug} className="shrink-0">
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-surface pr-0.5 pl-1 text-xs">
                <BrandMark
                  slug={site.slug}
                  name={site.name}
                  className="size-6 rounded-full border-0 text-[8px]"
                />
                <span className="max-w-36 truncate">{site.name}</span>
                <button
                  type="button"
                  data-testid={ids.remove(site.slug)}
                  aria-label={t("deselectSite", { name: site.name })}
                  onClick={() => onRemove(site.slug)}
                  className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </span>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid={ids.clear}
            onClick={onClear}
            disabled={count === 0}
            className="hidden sm:inline-flex"
          >
            {t("clear")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="sm:hidden"
            onClick={onCancel}
          >
            {t("cancel")}
          </Button>
          {count >= 2 ? (
            <Button asChild size="sm">
              <AppLink
                href={{
                  pathname: "/compare",
                  query: { sites: selected.map((site) => site.slug).join(",") },
                }}
                locale={locale}
                data-testid={ids.submit}
              >
                {action}
              </AppLink>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              data-testid={ids.submit}
              disabled
              aria-disabled="true"
              aria-describedby={ids.maxHint}
            >
              {action}
            </Button>
          )}
        </div>
      </div>
      <p
        role="status"
        aria-live="polite"
        data-testid={ids.status}
        className="mt-1.5 text-xs text-muted-foreground"
      >
        {full ? status : `${t("counter", { count, max: MAX_COMPARISON_SITES })} · ${status}`}
      </p>
      {full && (
        <p
          id={ids.maxHint}
          data-testid={ids.maxHint}
          className="mt-1 text-xs text-warning"
        >
          {t("maxReached", { max: MAX_COMPARISON_SITES })}
        </p>
      )}
      {hiddenCount > 0 && (
        <div
          data-testid={ids.hiddenNotice}
          className="mt-2 flex flex-wrap items-center gap-2 rounded-md border bg-surface-muted/40 px-3 py-1.5 text-xs text-muted-foreground"
        >
          <span>{t("hidden", { count: hiddenCount })}</span>
          <button
            type="button"
            data-testid={ids.showSelected}
            onClick={onShowSelected}
            className="font-medium text-focus hover:underline"
          >
            {t("showSelected")}
          </button>
        </div>
      )}
    </div>
  );
}
