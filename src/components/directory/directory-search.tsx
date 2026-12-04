import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { directoryTestIds as ids } from "./test-ids";

export function DirectorySearch({
  query,
  onSearch,
}: {
  query: string;
  onSearch: (query: string, replace?: boolean) => void;
}) {
  const t = useTranslations("Directory");
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (field.current) field.current.value = query;
  }, [query]);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const editing =
        target?.isContentEditable ||
        target?.closest("input, textarea, select, [role='textbox']");
      const command =
        event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
      const slash =
        event.key === "/" && !event.metaKey && !event.ctrlKey && !editing;
      if (command || slash) {
        event.preventDefault();
        field.current?.focus();
      }
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  return (
    <form
      role="search"
      className="relative mx-auto mt-7 w-full max-w-xl"
      onSubmit={(event) => {
        event.preventDefault();
          clearTimeout(timer.current);
        onSearch(field.current?.value.trim() ?? "");
      }}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        type="submit"
        aria-label={t("search")}
        data-testid={ids.apply}
        className="absolute top-1/2 left-2 -translate-y-1/2 text-muted-foreground"
      >
        <Search className="size-4" aria-hidden="true" />
      </Button>
      <Input
        ref={field}
        data-testid={ids.search}
        type="search"
        name="q"
        defaultValue={query}
        autoComplete="off"
        aria-label={t("search")}
        aria-keyshortcuts="/ Meta+K Control+K"
        placeholder={t("searchPlaceholder")}
        className="h-11 rounded-[10px] bg-surface pr-4 pl-11 text-sm shadow-xs sm:pr-24 dark:bg-surface"
        maxLength={120}
        onChange={(event) => {
          clearTimeout(timer.current);
          const value = event.currentTarget.value.trim().slice(0, 120);
          timer.current = setTimeout(() => onSearch(value, true), 250);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          clearTimeout(timer.current);
          event.currentTarget.value = "";
          event.currentTarget.blur();
          onSearch("");
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-2.5 hidden items-center gap-1.5 sm:flex"
      >
        {["⌘ K", "/"].map((shortcut) => (
          <kbd
            key={shortcut}
            className="rounded border bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums"
          >
            {shortcut}
          </kbd>
        ))}
      </div>
    </form>
  );
}
