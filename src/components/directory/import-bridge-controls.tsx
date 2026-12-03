"use client";

import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Info,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "~/components/ui/button";
import { ExternalLink } from "~/components/navigation/external-link";
import { directoryTestIds as ids } from "./test-ids";

type BridgeState =
  | "checking"
  | "ready"
  | "pending"
  | "opened"
  | "disabled"
  | "unavailable"
  | "rejected";

export function ImportBridgeControls({
  state,
  onImport,
  onCheck,
}: {
  state: BridgeState;
  onImport: () => void;
  onCheck: () => void;
}) {
  const t = useTranslations("Directory");
  const busy = state === "checking" || state === "pending";
  const StatusIcon = busy
    ? LoaderCircle
    : {
        opened: Check,
        disabled: Info,
        rejected: CircleAlert,
        unavailable: CircleAlert,
        ready: Info,
      }[state];
  return (
    <div className="space-y-2.5">
      <Button
        data-testid={ids.bridgeImport}
        type="button"
        size="lg"
        className="h-auto min-h-10 w-full gap-2 whitespace-normal px-3 py-2"
        disabled={busy || state === "disabled"}
        onClick={onImport}
      >
        {busy ? (
          <LoaderCircle className="motion-safe:animate-spin" />
        ) : (
          <ArrowUpRight />
        )}
        {t(busy ? "bridgeBusy" : "oneClickImport")}
      </Button>
      <p
        role="status"
        data-testid={ids.bridgeStatus}
        data-state={state}
        className="directory-bridge-status flex gap-2 rounded-lg border bg-surface-muted/50 p-3 text-xs leading-5 text-muted-foreground transition-colors duration-200 data-[state=opened]:border-success/25 data-[state=opened]:bg-success/8 data-[state=opened]:text-success data-[state=rejected]:border-danger/25 data-[state=rejected]:text-danger data-[state=disabled]:border-border data-[state=disabled]:bg-surface-muted/65 data-[state=disabled]:text-muted-foreground"
      >
        <StatusIcon
          className={`mt-0.5 size-3.5 shrink-0 ${busy ? "motion-safe:animate-spin" : ""}`}
          aria-hidden="true"
        />
        {t(`bridgeStates.${state}`)}
      </p>
      {state !== "disabled" && (
        <Button
          data-testid={ids.checkBridge}
          type="button"
          variant="outline"
          className="w-full"
          disabled={busy}
          onClick={onCheck}
        >
          <RefreshCw aria-hidden="true" />
          {t("checkBridge")}
        </Button>
      )}
      {(state === "unavailable" || state === "rejected") && (
        <div
          data-testid={ids.installGuide}
          className="space-y-3 border-t border-border pt-4"
        >
          <h3 className="text-sm font-semibold">{t("installTitle")}</h3>
          <ol className="list-decimal space-y-2 pl-4 text-xs leading-6 text-muted-foreground">
            <li>{t("installSteps.install")}</li>
            <li>{t("installSteps.return")}</li>
            <li>{t("installSteps.confirm")}</li>
          </ol>
          <div className="flex flex-wrap gap-x-4 gap-y-3 text-xs font-medium text-brand">
            <ExternalLink
              data-testid={ids.install}
              href="https://chromewebstore.google.com/detail/lapnciffpekdengooeolaienkeoilfeo"
            >
              Chrome Web Store
            </ExternalLink>
            <ExternalLink href="https://microsoftedge.microsoft.com/addons/detail/pcokpjaffghgipcgjhapgdpeddlhblaa">
              Edge Add-ons
            </ExternalLink>
            <ExternalLink href="https://addons.mozilla.org/firefox/addon/%7Bbc73541a-133d-4b50-b261-36ea20df0d24%7D">
              Firefox Add-ons
            </ExternalLink>
          </div>
        </div>
      )}
    </div>
  );
}
