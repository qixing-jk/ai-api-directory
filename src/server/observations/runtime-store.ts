import "server-only";
import { createDatabaseClient } from "~/db/client";
import { createLocalObservationStore } from "./local-store";
import { createPostgresObservationStore } from "./postgres-store";
import type { ObservationStore } from "./store";

// One pool per Node worker. A configured but failing DB never falls back to disk.
let postgresStore: { databaseUrl: string; store: ObservationStore } | undefined;
let localStore: { directory: string; store: ObservationStore } | undefined;

export async function readPublishedObservationDirectory() {
  // The curated directory can deploy without enabling observation storage.
  if (
    !process.env.DATABASE_URL &&
    process.env.NODE_ENV === "production" &&
    (process.env.OBSERVATION_STORE ?? "auto") === "auto"
  )
    return [];
  return observationStore().readPublishedDirectory();
}

export async function readPublishedObservationPriceHistory() {
  if (
    !process.env.DATABASE_URL &&
    process.env.NODE_ENV === "production" &&
    (process.env.OBSERVATION_STORE ?? "auto") === "auto"
  ) return [];
  return observationStore().readPublishedPriceHistory();
}

export function observationStore(): ObservationStore {
  const mode = process.env.OBSERVATION_STORE ?? "auto";
  const databaseUrl = process.env.DATABASE_URL;
  if (!["auto", "postgres", "local"].includes(mode))
    throw new Error("Invalid observation store mode");
  if (databaseUrl) {
    if (mode === "local")
      throw new Error("Local mode conflicts with DATABASE_URL");
    if (!postgresStore) {
      postgresStore = {
        databaseUrl,
        store: createPostgresObservationStore(
          createDatabaseClient(databaseUrl).db,
        ),
      };
    }
    if (postgresStore.databaseUrl !== databaseUrl)
      throw new Error("Restart the worker after changing DATABASE_URL");
    return postgresStore.store;
  }
  if (
    mode === "postgres" ||
    !["development", "test"].includes(process.env.NODE_ENV ?? "")
  ) {
    throw new Error("Postgres is required outside local development");
  }
  const directory = process.env.OBSERVATION_LOCAL_DIR ?? ".local/observations";
  if (!localStore || localStore.directory !== directory) {
    localStore = { directory, store: createLocalObservationStore(directory) };
  }
  return localStore.store;
}

export async function backfillPublishedPriceHistory() {
  return observationStore().backfillPublishedPriceHistory();
}

export async function rollbackPublishedPriceHistoryBackfill() {
  return observationStore().rollbackPublishedPriceHistoryBackfill();
}
