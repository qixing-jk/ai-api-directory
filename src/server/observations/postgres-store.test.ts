// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { developmentObservationBatch } from "~/contracts/import/fixtures/development";
import { createPostgresObservationStore } from "./postgres-store";

vi.mock("server-only", () => ({}));
const clients: PGlite[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
});

describe("Postgres observation persistence", () => {
  it("migrates and commits candidate batches atomically with retry deduplication", async () => {
    const client = new PGlite();
    clients.push(client);
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    const store = createPostgresObservationStore(db);
    const batch = structuredClone(developmentObservationBatch);
    expect(await store.appendBatch(batch)).toMatchObject({
      status: "accepted",
      storage: "postgres",
    });
    expect(await createPostgresObservationStore(db).readCounts()).toEqual({
      storage: "postgres",
      batches: 1,
      candidates: 9,
      evidenceRecords: 5,
    });
    expect(await store.appendBatch(batch)).toMatchObject({
      status: "duplicate",
    });
    batch.producer.productName = "Different producer";
    await expect(store.appendBatch(batch)).rejects.toThrow("different content");
    expect(await store.readCounts()).toMatchObject({
      batches: 1,
      candidates: 9,
    });
    const unsafe = structuredClone(developmentObservationBatch);
    unsafe.producer.productName = "Bearer private-fixture";
    await expect(store.appendBatch(unsafe)).rejects.toThrow();
    expect(await store.readCounts()).toMatchObject({
      batches: 1,
      candidates: 9,
    });
  }, 30000);

  it("rolls the whole batch back when any candidate write fails", async () => {
    const client = new PGlite();
    clients.push(client);
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    await client.exec(
      "ALTER TABLE observation_candidates ADD CONSTRAINT simulate_write_failure CHECK (kind <> 'model')",
    );
    const store = createPostgresObservationStore(db);
    await expect(
      store.appendBatch(developmentObservationBatch),
    ).rejects.toThrow();
    expect(await store.readCounts()).toEqual({
      storage: "postgres",
      batches: 0,
      candidates: 0,
      evidenceRecords: 0,
    });
  }, 30000);
});
