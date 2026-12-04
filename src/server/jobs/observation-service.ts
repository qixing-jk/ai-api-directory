import "server-only";
import type { ObservationBatchInput } from "~/contracts/import/observation";
import { observationStore } from "~/server/observations/runtime-store";

export function readObservationCounts() {
  return observationStore().readCounts();
}

export function appendPendingObservationBatch(batch: ObservationBatchInput) {
  return observationStore().appendBatch(batch);
}
