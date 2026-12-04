"use client";

import { ChevronDown, Download, FileJson2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
import { Separator } from "~/components/ui/separator";
import { JsonDownload } from "./json-download";
import { CopyControl } from "./copy-control";
import { directoryTestIds as ids } from "./test-ids";

export function OfflineImport({
  json,
  slug,
  bridgeDisabled = false,
}: {
  json: string;
  slug: string;
  bridgeDisabled?: boolean;
}) {
  const t = useTranslations("Directory");
  const [disclosure, setDisclosure] = useState({
    bridgeDisabled,
    open: bridgeDisabled,
  });
  if (disclosure.bridgeDisabled !== bridgeDisabled) {
    setDisclosure({ bridgeDisabled, open: bridgeDisabled });
  }

  return (
    <>
      <Separator />
      <Collapsible
        open={disclosure.open}
        onOpenChange={(open) => setDisclosure({ bridgeDisabled, open })}
      >
        <CollapsibleTrigger asChild>
          <Button
            data-testid={ids.advanced}
            variant="ghost"
            className="-my-1 h-auto min-h-9 w-full justify-start gap-2 px-1.5 py-2 text-left text-xs whitespace-normal"
          >
            <FileJson2
              className="size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            {t("advanced")}
            <ChevronDown
              className="ml-auto size-3.5 text-muted-foreground transition-transform duration-200 in-aria-expanded:rotate-180"
              aria-hidden="true"
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="directory-disclosure">
          <p className="pt-3 text-xs leading-5 text-muted-foreground">
            {t("offlineHint")}
          </p>
          <div className="mt-3 space-y-2">
            <CopyControl kind="json" text={json} testId={ids.copyJson} />
            <JsonDownload
              testId={ids.downloadJson}
              json={json}
              filename={`all-api-hub-${slug}.json`}
              className="w-full"
            >
              <Download className="size-3.5" aria-hidden="true" />
              {t("downloadJson")}
            </JsonDownload>
          </div>
          <Collapsible className="mt-3">
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="gap-2 px-1.5 text-muted-foreground"
              >
                <ChevronDown
                  className="size-3.5 transition-transform duration-200 in-aria-expanded:rotate-180"
                  aria-hidden="true"
                />
                {t("previewJson")}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="directory-disclosure">
              <pre
                data-testid={ids.preview}
                className="mt-2 max-h-72 overflow-auto rounded-md border bg-surface-muted/50 p-3 font-mono text-xs leading-5"
                tabIndex={0}
              >
                {json}
              </pre>
            </CollapsibleContent>
          </Collapsible>
        </CollapsibleContent>
      </Collapsible>
    </>
  );
}
