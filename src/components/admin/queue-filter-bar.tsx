"use client";

import { Check, ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  adminQueueKinds, adminQueueRanges, adminQueueRisks, adminQueueSorts, adminQueueSources,
  type AdminQueueFilters,
} from "~/contracts/admin/observation-queue";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "~/components/ui/dropdown-menu";
import { adminTestIds as ids } from "./test-ids";

type FilterChange = Partial<AdminQueueFilters>;

export function QueueFilterBar({ filters, disabled, onChange, onReset }: {
  filters: AdminQueueFilters;
  disabled: boolean;
  onChange: (patch: FilterChange, replace?: boolean) => void;
  onReset: () => void;
}) {
  const t = useTranslations("Admin.filters");
  const [search, setSearch] = useState(filters.q);
  const [draft, setDraft] = useState<AdminQueueFilters | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [previousSearch, setPreviousSearch] = useState(filters.q);
  if (previousSearch !== filters.q) {
    setPreviousSearch(filters.q);
    setSearch(filters.q);
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (disabled || draft || event.key !== "/" || event.ctrlKey || event.metaKey ||
        (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable], [role=dialog]")) ||
        document.querySelector("[role=dialog][data-state=open]")) return;
      event.preventDefault();
      searchInput.current?.focus();
      searchInput.current?.select();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [disabled, draft]);

  useEffect(() => () => clearTimeout(searchTimer.current), [filters.q, disabled]);

  function apply(patch: FilterChange) {
    clearTimeout(searchTimer.current);
    onChange({ q: search.trim(), ...patch });
  }

  const chips = [
    ...filters.kind.map((kind) => ({
      key: kind, label: t(`kinds.${kind}`),
      patch: { kind: filters.kind.filter((active) => active !== kind) },
    })),
    ...(filters.source !== "all" ? [{ key: "source", label: t(`sources.${filters.source}`), patch: { source: "all" as const } }] : []),
    ...(filters.range !== "all" ? [{ key: "range", label: t(`ranges.${filters.range}`), patch: { range: "all" as const } }] : []),
    ...(filters.risk !== "all" ? [{ key: "risk", label: t(`risks.${filters.risk}`), patch: { risk: "all" as const } }] : []),
    ...(filters.sort !== "newest" ? [{ key: "sort", label: t(`sort.${filters.sort}`), patch: { sort: "newest" as const } }] : []),
    ...(filters.q ? [{ key: "q", label: filters.q, patch: { q: "" } }] : []),
  ];
  return (
    <div className="space-y-2 border-b pb-3">
      <div className="flex flex-wrap items-center gap-2">
        <form className="relative min-w-0 flex-1 md:max-w-72" onSubmit={(event) => {
          event.preventDefault();
          clearTimeout(searchTimer.current);
          onChange({ q: search.trim() }, true);
        }}>
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
          <Input ref={searchInput} className="pl-8 text-[11px] sm:text-sm" type="search" maxLength={200}
            data-testid={ids.searchInput} value={search} placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")} disabled={disabled}
            onChange={(event) => {
              const value = event.target.value;
              setSearch(value);
              clearTimeout(searchTimer.current);
              searchTimer.current = setTimeout(() => onChange({ q: value.trim() }, true), 300);
            }}
          />
        </form>
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          <FilterFields filters={filters} disabled={disabled} onChange={apply} />
        </div>
        <Dialog open={Boolean(draft)} onOpenChange={(open) => setDraft(open ? filters : null)}>
          <DialogTrigger asChild>
            <Button className="md:hidden" variant="outline" disabled={disabled} data-testid={ids.filterDrawerTrigger}>
              <SlidersHorizontal aria-hidden="true" />{t("drawerButton")}{chips.length > 0 && <span className="font-mono">{chips.length}</span>}
            </Button>
          </DialogTrigger>
          {draft && <DialogContent showCloseButton={false}
            className="inset-x-0 top-auto bottom-0 w-full max-w-none translate-x-0 translate-y-0 rounded-b-none px-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-none">
            <DialogTitle>{t("drawerButton")}</DialogTitle>
            <DialogDescription className="sr-only">{t("drawerDescription")}</DialogDescription>
            <div className="grid max-h-[60dvh] gap-3 overflow-y-auto">
              <FilterFields filters={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} drawer />
              <QueueSelect label={t("perPage")} value={String(draft.pageSize)}
                onChange={(value) => setDraft({ ...draft, pageSize: Number(value) })}
                testId={ids.paginationSize} options={[[ "20", "20" ], [ "50", "50" ]]} />
            </div>
            <div className="flex justify-between gap-2 border-t pt-3">
              <Button variant="outline" onClick={() => setDraft({ ...draft, kind: [], source: "all", range: "all", risk: "all", sort: "newest", pageSize: 20 })}>{t("reset")}</Button>
              <Button data-testid={ids.filterApply} onClick={() => {
                const { kind, source, range, risk, sort, pageSize } = draft;
                apply({ kind, source, range, risk, sort, pageSize });
                setDraft(null);
              }}>{t("apply")}</Button>
            </div>
          </DialogContent>}
        </Dialog>
      </div>
      {chips.length > 0 && <div className="flex flex-wrap items-center gap-1.5">
        {chips.map(({ key, label, patch }) => <Button key={key} variant="secondary" size="xs"
          className="max-w-full" data-testid={ids.activeFilterChip(key)}
          aria-label={t("remove", { label })} disabled={disabled}
          onClick={() => apply(patch)}><span className="truncate">{label}</span><X aria-hidden="true" /></Button>)}
        <Button size="xs" variant="ghost" data-testid={ids.filterClearAll} disabled={disabled} onClick={() => {
          clearTimeout(searchTimer.current);
          setSearch("");
          onReset();
        }}>{t("clearAll")}</Button>
      </div>}
    </div>
  );
}

function FilterFields({ filters, disabled, onChange, drawer = false }: {
  filters: AdminQueueFilters;
  disabled?: boolean;
  onChange: (patch: FilterChange) => void;
  drawer?: boolean;
}) {
  const t = useTranslations("Admin.filters");
  const kindButtons = adminQueueKinds.map((kind) => {
    const active = filters.kind.includes(kind);
    const toggle = () => onChange({ kind: active ? filters.kind.filter((value) => value !== kind) : [...filters.kind, kind] });
    if (!drawer) return <DropdownMenuCheckboxItem key={kind} checked={active} disabled={disabled}
      data-testid={ids.filterKind + "-" + kind} onCheckedChange={toggle} onSelect={(event) => event.preventDefault()}>
      {t(`kinds.${kind}`)}
    </DropdownMenuCheckboxItem>;
    return <Button key={kind} size="sm" variant={active ? "default" : "outline"} aria-pressed={active}
      data-testid={ids.filterKind + "-" + kind} disabled={disabled}
      onClick={toggle}>
      {active && <Check aria-hidden="true" />}{t(`kinds.${kind}`)}
    </Button>;
  });

  return <>
    {drawer ? <fieldset>
      <legend className="mb-1 text-xs font-medium">{t("kindLabel")}</legend>
      <div className="flex flex-wrap gap-1.5">{kindButtons}</div>
    </fieldset> : <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={disabled} data-testid={ids.filterKind}>
          {t("kindLabel")}{filters.kind.length > 0 && ` (${filters.kind.length})`}<ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent aria-label={t("kindLabel")}>{kindButtons}</DropdownMenuContent>
    </DropdownMenu>}
    <QueueSelect label={t("sourceLabel")} testId={ids.filterSource} value={filters.source} active={filters.source !== "all"}
      disabled={disabled} onChange={(source) => onChange({ source })} options={[
        ["all", t("allSources")], ...adminQueueSources.map((source) => [source, t(`sources.${source}`)] as const),
      ]} />
    <QueueSelect label={t("rangeLabel")} testId={ids.filterRange} value={filters.range}
      disabled={disabled} onChange={(range) => onChange({ range })}
      options={adminQueueRanges.map((range) => [range, t(`ranges.${range}`)])} />
    <QueueSelect label={t("riskLabel")} testId={ids.filterRisk} value={filters.risk}
      disabled={disabled} onChange={(risk) => onChange({ risk })}
      options={adminQueueRisks.map((risk) => [risk, t(`risks.${risk}`)])} />
    <QueueSelect label={t("sortLabel")} testId={ids.filterSort} value={filters.sort}
      disabled={disabled} onChange={(sort) => onChange({ sort })}
      options={adminQueueSorts.map((sort) => [sort, t(`sort.${sort}`)])} />
  </>;
}

export function QueueSelect<Value extends string>({ label, options, value, onChange, testId, disabled, active }: {
  label: ReactNode;
  options: readonly (readonly [Value, string])[];
  value: Value;
  onChange: (value: Value) => void;
  testId: string;
  active?: boolean;
  disabled?: boolean;
}) {
  return <label className="inline-flex items-center gap-1.5 text-xs font-medium">
    <span>{label}</span>
    <select data-testid={testId} disabled={disabled} value={value}
      className={`min-w-0 rounded-md border px-2 py-2 text-sm focus-visible:outline-2 focus-visible:outline-focus ${active
        ? "border-primary bg-primary text-primary-foreground" : "bg-surface text-foreground"}`}
      onChange={(event) => {
        const next = options.find(([value]) => value === event.target.value);
        if (next) onChange(next[0]);
      }}>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  </label>;
}
