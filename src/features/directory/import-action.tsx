"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicDirectorySiteDto } from "~/contracts/public/directory";
import { ImportBridgeControls } from "~/components/directory/import-bridge-controls";
import { OfflineImport } from "~/components/directory/offline-import";
import {
  fetchBridgeFlags,
  requestDirectoryImport,
  type ImportBridgeState,
} from "~/integrations/all-api-hub/bridge";

export function useDirectoryImport(
  site: PublicDirectorySiteDto,
  checkOnMount = true,
) {
  const [state, setState] = useState<ImportBridgeState>("checking");
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    if (checkOnMount) {
      const controller = new AbortController();
      active.current = controller;
      void fetchBridgeFlags(controller.signal).then((flags) => {
        if (!controller.signal.aborted)
          setState(flags === "unavailable" ? "unavailable" : flags ? "ready" : "disabled");
      });
    }
    return () => active.current?.abort();
  }, [checkOnMount]);
  async function check() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState("checking");
    const flags = await fetchBridgeFlags(controller.signal);
    if (!controller.signal.aborted)
      setState(flags === "unavailable" ? "unavailable" : flags ? "ready" : "disabled");
  }
  async function importSite() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState("pending");
    const result = await requestDirectoryImport(site, controller.signal);
    if (!controller.signal.aborted) setState(result);
  }
  return { state, importSite, check, cancel: () => active.current?.abort() };
}

export function DirectoryImportAction({
  site,
  json,
}: {
  site: PublicDirectorySiteDto;
  json: string;
}) {
  const { state, importSite, check } = useDirectoryImport(site);
  return (
    <div className="space-y-4">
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
    </div>
  );
}
