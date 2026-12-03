"use client";

import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { PublicDirectorySiteDto } from "~/contracts/public/directory";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { ImportBridgeControls } from "~/components/directory/import-bridge-controls";
import { OfflineImport } from "~/components/directory/offline-import";
import { directoryTestIds as ids } from "~/components/directory/test-ids";
import { useDirectoryImport } from "./import-action";

export function DirectoryImportDialog({
  site,
  json,
  testId,
  label,
  compactLabel,
}: {
  site: PublicDirectorySiteDto;
  json: string;
  testId?: string;
  label?: string;
  compactLabel?: string;
}) {
  const t = useTranslations("Directory");
  const [open, setOpen] = useState(false);
  const { state, importSite, check, cancel } = useDirectoryImport(site, false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) cancel();
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          data-testid={testId ?? ids.import(site.slug)}
          onClick={() => void importSite()}
        >
          <span className="hidden sm:inline">{label ?? t("exportToHub")}</span>
          <span className="sm:hidden">{compactLabel ?? label ?? t("exportToHub")}</span>
          <span className="sr-only">({site.name})</span>
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{site.name} · All API Hub</DialogTitle>
          <DialogDescription>
            {t(`hubNotes.${site.allApiHub.supportStatus}`)}
          </DialogDescription>
        </DialogHeader>
        <ImportBridgeControls
          state={state}
          onImport={importSite}
          onCheck={check}
        />
        <OfflineImport
          json={json}
          slug={site.slug}
          bridgeDisabled={state === "disabled"}
        />
      </DialogContent>
    </Dialog>
  );
}
