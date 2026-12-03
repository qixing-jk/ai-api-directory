import { cn } from "~/lib/cn";

const monograms: Partial<Record<string, string>> = {
  openai: "OA",
  anthropic: "AN",
  "google-gemini": "G",
  openrouter: "OR",
  deepseek: "DS",
  siliconflow: "SF",
  groq: "GQ",
  "together-ai": "TA",
};

export function BrandMark({
  slug,
  name,
  className,
}: {
  slug: string;
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid size-10 shrink-0 place-items-center rounded-lg border bg-linear-to-b from-surface-muted to-surface font-mono text-xs font-semibold tracking-tight text-foreground shadow-xs",
        className,
      )}
    >
      {monograms[slug] ?? Array.from(name).slice(0, 2).join("").toUpperCase()}
    </span>
  );
}
