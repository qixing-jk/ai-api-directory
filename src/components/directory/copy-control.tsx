"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "~/components/ui/button";
import { directoryTestIds as ids } from "./test-ids";

export function CopyControl({
  text,
  kind,
  testId,
  compact,
  accessibleLabel,
  accessibleCopiedLabel,
  children,
}: {
  text: string;
  kind: "json" | "address";
  testId: string;
  compact?: boolean;
  accessibleLabel?: string;
  accessibleCopiedLabel?: string;
  children?: ReactNode;
}) {
  const t = useTranslations("Directory");
  const [state, setState] = useState<"idle" | "copying" | "copied" | "manual">(
    "idle",
  );
  const field = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  useEffect(() => {
    if (state === "manual") {
      field.current?.focus();
      field.current?.select();
    }
  }, [state]);

  async function copy() {
    setState("copying");
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("manual");
    }
  }

  const copied = state === "copied";
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center justify-between gap-2">
        {children}
        <Button
          data-testid={testId}
          data-state={state}
          type="button"
          variant={compact ? "ghost" : "outline"}
          size="sm"
          className={
            compact
              ? "directory-copy h-7 min-w-7 gap-1 px-1.5 text-xs text-muted-foreground data-[state=copied]:bg-success/10 data-[state=copied]:text-success"
              : "directory-copy w-full data-[state=copied]:border-success/25 data-[state=copied]:bg-success/8 data-[state=copied]:text-success"
          }
          disabled={state === "copying"}
          aria-label={copied ? accessibleCopiedLabel ?? t(`copied.${kind}`) : accessibleLabel ?? t(`copy.${kind}`)}
          onClick={copy}
        >
          {copied ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
          <span className={compact ? "hidden sm:inline" : undefined}>
            {compact
              ? t(copied ? "copyBrief.done" : "copyBrief.action")
              : t(copied ? `copied.${kind}` : `copy.${kind}`)}
          </span>
        </Button>
      </div>
      <p
        role="status"
        className={
          state === "manual"
            ? "mt-2 text-xs leading-5 whitespace-normal text-muted-foreground"
            : "sr-only"
        }
      >
        {copied
          ? t(`copied.${kind}`)
          : state === "manual"
            ? t(kind === "json" ? "manualCopyHint" : "manualAddressHint")
            : null}
      </p>
      {state === "manual" && (
        <div className="mt-2">
          <label htmlFor={fieldId} className="sr-only">
            {t(`copy.${kind}`)}
          </label>
          <textarea
            ref={field}
            id={fieldId}
            data-testid={kind === "json" ? ids.manualCopy : `${testId}-manual`}
            readOnly
            value={text}
            rows={kind === "json" ? 8 : 2}
            className="w-full rounded-md border bg-background p-2 font-mono text-xs"
          />
        </div>
      )}
    </div>
  );
}
