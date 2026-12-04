"use client";

import {
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  Check,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { BrandMark } from "~/components/directory/brand-mark";
import { HubBadge } from "~/components/directory/site-badges";
import { AppLink } from "~/components/navigation/app-link";
import {
  MAX_COMPARISON_SITES,
  writeSiteComparisonQuery,
} from "~/contracts/public/site-comparison";
import type { LocaleCode } from "~/i18n/locales";
import type {
  ComparisonChoice,
  SiteComparisonContext,
} from "~/view-models/site-comparison";
import { compareTestIds as ids } from "./test-ids";

export const compareFocusStorageKey = "site-compare-focus";

export function comparisonQuery(
  slugs: string[],
  differencesOnly: boolean,
  models: "all" | "shared",
) {
  return Object.fromEntries(
    writeSiteComparisonQuery(new URLSearchParams(), {
      slugs,
      differencesOnly,
      models,
    }).entries(),
  );
}

function comparisonHref(
  slugs: string[],
  differencesOnly: boolean,
  models: "all" | "shared",
) {
  return { pathname: "/compare" as const, query: comparisonQuery(slugs, differencesOnly, models) };
}

function rememberFocus(testId: string) {
  try {
    window.sessionStorage.setItem(compareFocusStorageKey, testId);
  } catch {
    // Focus transfer is optional when storage is unavailable.
  }
}

function visibleSlotCount(count: number) {
  if (count >= MAX_COMPARISON_SITES) return MAX_COMPARISON_SITES;
  return Math.max(2, count + 1);
}

function SiteSlot({
  index,
  site,
  choices,
  slugs,
  differencesOnly,
  models,
  locale,
  openIndex,
  setOpenIndex,
}: {
  index: number;
  site: NonNullable<SiteComparisonContext["view"]>["sites"][number];
  choices: ComparisonChoice[];
  slugs: string[];
  differencesOnly: boolean;
  models: "all" | "shared";
  locale: LocaleCode;
  openIndex: number | null;
  setOpenIndex: (index: number | null) => void;
}) {
  const t = useTranslations("SiteCompare");
  const move = (direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slugs.length) return undefined;
    const next = [...slugs];
    [next[index], next[target]] = [next[target]!, next[index]!];
    return { slugs: next, target };
  };
  const movedLeft = move(-1);
  const movedRight = move(1);
  return (
    <div
      data-testid={ids.slot(index)}
      tabIndex={-1}
      className="site-slot relative flex min-w-0 flex-col rounded-[10px] border bg-surface p-3 shadow-xs transition-colors outline-none hover:border-border-strong focus-visible:ring-2 focus-visible:ring-focus"
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className="shrink-0 font-mono text-[9.5px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
          <span className="hidden sm:inline">{t("slot.label", { index: index + 1 })}</span>
          <span className="sm:hidden">{String(index + 1).padStart(2, "0")}</span>
        </span>
        <div className="flex items-center">
          <button
            type="button"
            data-testid={ids.slotSwap(index)}
            aria-label={t("slot.swap", { name: site.name })}
            title={t("slot.swap", { name: site.name })}
            onClick={() => setOpenIndex(openIndex === index ? null : index)}
            className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
          >
            <ArrowLeftRight className="size-3.5" aria-hidden="true" />
          </button>
          {movedLeft ? (
            <AppLink
              href={comparisonHref(movedLeft.slugs, differencesOnly, models)}
              locale={locale}
              onClick={() => rememberFocus(ids.slot(movedLeft.target))}
              data-testid={ids.slotMoveLeft(index)}
              aria-label={t("slot.moveLeft", { name: site.name })}
              title={t("slot.moveLeft", { name: site.name })}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
            </AppLink>
          ) : (
            <button
              type="button"
              disabled
              data-testid={ids.slotMoveLeft(index)}
              aria-label={t("slot.moveLeft", { name: site.name })}
              className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-30"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
            </button>
          )}
          {movedRight ? (
            <AppLink
              href={comparisonHref(movedRight.slugs, differencesOnly, models)}
              locale={locale}
              onClick={() => rememberFocus(ids.slot(movedRight.target))}
              data-testid={ids.slotMoveRight(index)}
              aria-label={t("slot.moveRight", { name: site.name })}
              title={t("slot.moveRight", { name: site.name })}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </AppLink>
          ) : (
            <button
              type="button"
              disabled
              data-testid={ids.slotMoveRight(index)}
              aria-label={t("slot.moveRight", { name: site.name })}
              className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-30"
            >
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          )}
          <AppLink
            href={comparisonHref(
              slugs.filter((slug) => slug !== site.slug),
              differencesOnly,
              models,
            )}
            locale={locale}
            data-testid={ids.slotRemove(index)}
            aria-label={t("slot.remove", { name: site.name })}
            title={t("slot.remove", { name: site.name })}
            onClick={() =>
              rememberFocus(
                slugs.length > 1
                  ? ids.slot(Math.max(0, index - 1))
                  : ids.slotPickerTrigger(0),
              )
            }
            className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden="true" />
          </AppLink>
        </div>
      </div>
      <div className="mt-1.5 flex min-w-0 items-center gap-2.5">
        <BrandMark
          slug={site.slug}
          name={site.name}
          className="size-8 rounded-md text-[10px]"
        />
        <span className="min-w-0">
          <AppLink
            href={{ pathname: "/sites/[slug]", params: { slug: site.slug } }}
            locale={locale}
            className="block truncate text-[13px] font-semibold tracking-tight hover:text-brand"
          >
            {site.name}
          </AppLink>
          <span className="block truncate font-mono text-[10px] text-muted-foreground">
            {site.hostname}
          </span>
        </span>
      </div>
      <div className="mt-2 flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-1.5">
        <span className="max-w-full truncate rounded-full border bg-surface-muted/50 px-2 py-0.5 text-[10px] text-muted-foreground">
          {site.categoryLabel}
        </span>
        <span className="max-w-full truncate text-[10.5px] text-muted-foreground">
          {site.hasModels
            ? t("slot.modelStat", {
                models: site.modelCount,
                comparable: site.comparableModelCount,
              })
            : t("value.noModels")}
        </span>
      </div>
      <SlotPicker
        key={`picker-${index}-${openIndex === index ? "open" : "closed"}`}
        index={index}
        open={openIndex === index}
        onClose={() => setOpenIndex(null)}
        choices={choices}
        slugs={slugs}
        currentSlug={site.slug}
        differencesOnly={differencesOnly}
        models={models}
        locale={locale}
      />
    </div>
  );
}

function SlotPicker({
  index,
  open,
  onClose,
  choices,
  slugs,
  currentSlug,
  differencesOnly,
  models,
  locale,
}: {
  index: number;
  open: boolean;
  onClose: () => void;
  choices: ComparisonChoice[];
  slugs: string[];
  currentSlug?: string;
  differencesOnly: boolean;
  models: "all" | "shared";
  locale: LocaleCode;
}) {
  const t = useTranslations("SiteCompare");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return choices.filter((choice) => {
      const selectedElsewhere =
        slugs.includes(choice.slug) && choice.slug !== currentSlug;
      if (selectedElsewhere) return false;
      return !needle || choice.searchText.includes(needle);
    });
  }, [choices, query, slugs, currentSlug]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  if (!open) return null;
  const activeIndex = Math.min(active, Math.max(0, matches.length - 1));

  const selectedSlugs = (slug: string) => {
    const next = currentSlug
      ? slugs.map((entry, position) => (position === index ? slug : entry))
      : [...slugs.slice(0, index), slug, ...slugs.slice(index)];
    return Array.from(new Set(next)).slice(0, MAX_COMPARISON_SITES);
  };

  const activeSlug = matches[activeIndex]?.slug;

  return (
    <>
      <button
        type="button"
        aria-label={t("slot.closePicker")}
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 z-20 cursor-default bg-transparent"
      />
      <div
        data-testid={ids.slotPickerPanel(index)}
        role="dialog"
        aria-label={t("slot.pickerTitle")}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        className={`absolute top-[calc(100%+0.375rem)] z-30 w-[min(20rem,calc(100vw-2rem))] rounded-[10px] border bg-surface-elevated p-2 shadow-lg ${
          index % 2 === 1 ? "right-0" : "left-0"
        } ${index >= 2 ? "lg:right-0 lg:left-auto" : "lg:left-0 lg:right-auto"}`}
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            data-testid={ids.slotSearch(index)}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeSlug ? `${listId}-${activeSlug}` : undefined
            }
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onClose();
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((value) =>
                  matches.length === 0 ? 0 : (value + 1) % matches.length,
                );
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((value) =>
                  matches.length === 0
                    ? 0
                    : (value - 1 + matches.length) % matches.length,
                );
              } else if (event.key === "Enter" && activeSlug) {
                event.preventDefault();
                document
                  .querySelector<HTMLElement>(
                    `[data-testid="${ids.slotOption(index, activeSlug)}"]`,
                  )
                  ?.click();
              }
            }}
            placeholder={t("slot.searchPlaceholder")}
            aria-label={t("slot.searchPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            className="h-9 w-full rounded-md border bg-surface py-1.5 pr-8 pl-8 text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label={t("slot.clearSearch")}
              className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          )}
        </div>
        {matches.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            {t("slot.noMatches")}
          </p>
        ) : (
          <ul
            id={listId}
            role="listbox"
            aria-label={t("slot.availableSites")}
            data-testid={ids.slotList(index)}
            className="mt-1.5 max-h-64 overflow-y-auto"
          >
            {matches.map((choice, position) => {
              const current = choice.slug === currentSlug;
              const href = comparisonHref(
                selectedSlugs(choice.slug),
                differencesOnly,
                models,
              );
              return (
                <li key={choice.slug} role="none">
                  <AppLink
                    href={href}
                    locale={locale}
                    role="option"
                    id={`${listId}-${choice.slug}`}
                    aria-selected={current}
                    data-testid={ids.slotOption(index, choice.slug)}
                    onClick={() => {
                      rememberFocus(ids.slot(index));
                      onClose();
                    }}
                    onMouseEnter={() => setActive(position)}
                    className={`flex min-h-10 items-center gap-2 rounded-md px-2 py-1.5 text-xs ${
                      position === activeIndex
                        ? "bg-surface-muted text-foreground"
                        : "text-foreground"
                    }`}
                  >
                    <BrandMark
                      slug={choice.slug}
                      name={choice.name}
                      className="size-7 rounded-md text-[9px]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-medium">{choice.name}</span>
                        {current && (
                          <span className="rounded-sm border px-1 font-mono text-[9px] text-muted-foreground">
                            {t("slot.current")}
                          </span>
                        )}
                      </span>
                      <span className="block truncate font-mono text-[10px] text-muted-foreground">
                        {choice.categoryLabel} · {choice.hostname}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        <HubBadge status={choice.hubSupport} />
                        <span className="text-[10px] text-muted-foreground">
                          {t("slot.choiceModels", { count: choice.modelCount })}
                        </span>
                      </span>
                    </span>
                    {current ? (
                      <Check className="size-3.5 text-brand" aria-hidden="true" />
                    ) : (
                      <Plus className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    )}
                  </AppLink>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-1 flex items-center justify-between gap-2 border-t px-2 pt-1.5 text-[10px] text-muted-foreground">
          <span>{t("slot.keyboardHint")}</span>
          <span>{t("slot.availableCount", { count: matches.length })}</span>
        </div>
      </div>
    </>
  );
}

function EmptySlot({
  index,
  choices,
  slugs,
  differencesOnly,
  models,
  locale,
  openIndex,
  setOpenIndex,
}: {
  index: number;
  choices: ComparisonChoice[];
  slugs: string[];
  differencesOnly: boolean;
  models: "all" | "shared";
  locale: LocaleCode;
  openIndex: number | null;
  setOpenIndex: (index: number | null) => void;
}) {
  const t = useTranslations("SiteCompare");
  const disabled = slugs.length >= MAX_COMPARISON_SITES;
  return (
    <div
      data-testid={ids.slot(index)}
      className="site-slot relative flex min-w-0 flex-col rounded-[10px] border border-dashed bg-surface/60 p-3"
    >
      <button
        type="button"
        disabled={disabled}
        data-testid={ids.slotPickerTrigger(index)}
        onClick={() => setOpenIndex(openIndex === index ? null : index)}
        aria-expanded={openIndex === index}
        className="flex min-h-[7.25rem] w-full flex-col items-center justify-center gap-1 rounded-md text-muted-foreground transition-colors hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="grid size-7 place-items-center rounded-full border border-dashed">
          <Plus className="size-3.5" aria-hidden="true" />
        </span>
        <span className="text-[11.5px] font-semibold text-foreground">
          {t("slot.addSite")}
        </span>
        <span className="px-2 text-center text-[10px] leading-4">
          {disabled ? t("slot.limitHint", { max: MAX_COMPARISON_SITES }) : t("slot.addHint")}
        </span>
      </button>
      <SlotPicker
        key={`picker-${index}-${openIndex === index ? "open" : "closed"}`}
        index={index}
        open={openIndex === index}
        onClose={() => setOpenIndex(null)}
        choices={choices}
        slugs={slugs}
        differencesOnly={differencesOnly}
        models={models}
        locale={locale}
      />
    </div>
  );
}

export function CompareSlots({
  context,
  locale,
}: {
  context: SiteComparisonContext;
  locale: LocaleCode;
}) {
  const t = useTranslations("SiteCompare");
  const view = context.view;
  const slugs = view?.sites.map((site) => site.slug) ?? context.query.slugs;
  const autoOpenIndex = slugs.length === 0 ? 0 : slugs.length === 1 ? 1 : null;
  const [openState, setOpenState] = useState<{
    length: number;
    index: number | null;
  }>({ length: slugs.length, index: autoOpenIndex });
  const openIndex = openState.length === slugs.length ? openState.index : autoOpenIndex;
  const setOpenIndex = (index: number | null) =>
    setOpenState({ length: slugs.length, index });
  const differencesOnly = view?.notices.differencesOnly ?? context.query.differencesOnly;
  const models = view?.coverage.filter ?? context.query.models;
  const count = visibleSlotCount(slugs.length);
  return (
    <section aria-labelledby="compare-slots-heading" className="mt-6">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <h2
          id="compare-slots-heading"
          className="text-sm font-semibold tracking-tight"
        >
          {t("slot.title")}
        </h2>
        <p className="text-[11px] text-muted-foreground">
          {t("slot.titleHint", { max: MAX_COMPARISON_SITES })}
        </p>
      </div>
      <div
        className={`grid grid-cols-2 gap-2.5 ${
          count === 2 ? "lg:grid-cols-2" : count === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"
        }`}
      >
        {Array.from({ length: count }, (_, index) => {
          const site = slugs[index]
            ? view?.sites.find((entry) => entry.slug === slugs[index])
            : undefined;
          return site ? (
            <SiteSlot
              key={`${index}-${site.slug}`}
              index={index}
              site={site}
              choices={context.choices}
              slugs={slugs}
              differencesOnly={differencesOnly}
              models={models}
              locale={locale}
              openIndex={openIndex}
              setOpenIndex={setOpenIndex}
            />
          ) : (
            <EmptySlot
              key={`empty-${index}`}
              index={index}
              choices={context.choices}
              slugs={slugs}
              differencesOnly={differencesOnly}
              models={models}
              locale={locale}
              openIndex={openIndex}
              setOpenIndex={setOpenIndex}
            />
          );
        })}
      </div>
      <p id={ids.slotLimit} className="sr-only">
        {t("slot.limitHint", { max: MAX_COMPARISON_SITES })}
      </p>
    </section>
  );
}
