"use client";

import { useTranslations } from "next-intl";
import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/cn";
import type { DirectorySiteViewModel } from "~/view-models/directory";

export function HubBadge({
  status,
}: {
  status: DirectorySiteViewModel["hubSupport"];
}) {
  const t = useTranslations("Directory");
  const colors = {
    full_account: "border-success/20 bg-success/8 text-success",
    bookmark_only: "border-warning/20 bg-warning/8 text-warning",
    managed_site: "border-brand/20 bg-brand/8 text-brand",
    unknown: "bg-surface-muted text-muted-foreground",
  };
  return (
    <Badge variant="outline" className={colors[status]}>
      {t(`hub.${status}`)}
    </Badge>
  );
}

export function VerificationLabel({
  status,
  badge = false,
}: {
  status: DirectorySiteViewModel["verification"];
  badge?: boolean;
}) {
  const t = useTranslations("Directory");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs leading-5 text-muted-foreground",
        badge && "rounded-full border bg-surface px-2",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          status === "unverified" ? "bg-neutral" : "bg-success",
        )}
      />
      {t(`verification.${status}`)}
    </span>
  );
}
