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

  it("publishes model and price-only batches to existing sites exactly once", async () => {
    const client = new PGlite();
    clients.push(client);
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    const store = createPostgresObservationStore(db);
    const batch = structuredClone(developmentObservationBatch);
    batch.batchId = "27777777-7777-4777-8777-777777777777";
    batch.observations = batch.observations
      .filter((entry) => ["model", "model_route", "price"].includes(entry.kind))
      .map((entry) => {
        if (entry.kind === "model")
          return {
            ...entry,
            canonicalModelKey: "gpt-4-1-mini",
            displayName: "GPT-4.1 mini",
            family: "GPT-4.1",
            creator: "OpenAI",
            routeModelId: "gpt-4.1-mini",
            aliases: ["gpt-4.1-mini"],
            source: "official documentation",
          };
        if (entry.kind === "model_route")
          return {
            ...entry,
            siteKey: "openai",
            endpointKey: "openai-api",
            canonicalModelKey: "gpt-4-1-mini",
            routeModelId: "gpt-4.1-mini",
            upstreamClaim: undefined,
          };
        return {
          ...entry,
          siteKey: "openai",
          routeModelId: "gpt-4.1-mini",
          source: "official pricing",
        };
      });
    await store.appendBatch(batch);
    const command = {
      batchId: batch.batchId,
      decision: "approve",
      reason: "Verified model and price",
      reviewer: "test-reviewer",
      decidedAt: "2026-12-02T00:00:00.000Z",
      publish: true,
    } as const;
    await store.decide(command);
    await store.decide({ ...command, decidedAt: "2026-12-03T00:00:00.000Z" });
    const openai = (await store.readPublishedDirectory()).find(
      ({ site }) => site.slug === "openai",
    );
    expect(openai?.site.models).toHaveLength(1);
    expect(openai?.site.models?.[0]).toMatchObject({
      modelKey: "gpt-4-1-mini",
      routeModelId: "gpt-4.1-mini",
      price: { currency: "USD", isComparableTokenPrice: false },
    });

    const rejectedBatch = structuredClone(batch);
    rejectedBatch.batchId = "28888888-8888-4888-8888-888888888888";
    rejectedBatch.observations = rejectedBatch.observations.map((entry) =>
      entry.kind === "price"
        ? {
            ...entry,
            inputPer1M: 0.01,
            observedAt: "2026-12-03T00:00:00.000Z",
          }
        : entry,
    );
    await store.appendBatch(rejectedBatch);
    await store.decide({
      ...command,
      batchId: rejectedBatch.batchId,
      decision: "reject",
      publish: false,
    });
    const afterRejection = (await store.readPublishedDirectory()).find(
      ({ site }) => site.slug === "openai",
    );
    expect(afterRejection?.site.models?.[0].price?.inputPer1M).toBe(0.15);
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

  it("commits approval with the published projection and rolls both back on a failed rebuild", async () => {
    const client = new PGlite();
    clients.push(client);
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    const store = createPostgresObservationStore(db);
    const observedAt = "2026-12-01T00:00:00.000Z";
    const firstId = "e29f12c6-c40f-4db3-8d5a-4695c289d928";
    const secondId = "efd2b04c-8bf5-4ac1-8cce-63986209b32e";
    for (const [batchId, slug, domain, endpoint] of [
      [firstId, "cerebras", "cerebras.ai", "api.cerebras.ai"],
      [secondId, "mistral", "mistral.ai", "api.mistral.ai"],
    ]) {
      await store.appendBatch({
        ...developmentObservationBatch,
        batchId,
        observations: [
          {
            kind: "site",
            siteKey: slug,
            displayName: slug,
            origin: `https://${domain}`,
            siteType: "model_provider",
            category: "model_access",
            observedAt,
          },
          {
            kind: "endpoint",
            siteKey: slug,
            endpointKey: `${slug}-api`,
            origin: `https://${endpoint}/v1`,
            endpointKind: "api",
            observedAt,
          },
        ],
      });
    }
    const command = {
      batchId: firstId,
      decision: "approve",
      reason: "Verified public facts",
      reviewer: "test-reviewer",
      decidedAt: "2026-12-02T00:00:00.000Z",
      publish: true,
    } as const;
    const first = await store.decide(command);
    const freshStore = createPostgresObservationStore(db);
    expect(
      await freshStore.decide({
        ...command,
        decidedAt: "2026-12-03T00:00:00.000Z",
      }),
    ).toEqual(first);
    expect(await freshStore.readPublishedDirectory()).toMatchObject([
      { site: { slug: "cerebras", apiBaseUrl: "https://api.cerebras.ai/v1" } },
    ]);
    await client.exec(
      "ALTER TABLE published_projection_records ADD CONSTRAINT simulate_projection_write_failure CHECK (source_checkpoint_version <= 1)",
    );
    await expect(
      store.decide({ ...command, batchId: secondId }),
    ).rejects.toThrow();
    expect(
      (await freshStore.listBatches()).find(
        ({ metadata }) => metadata.batchId === secondId,
      )?.review,
    ).toBeNull();
    expect(await freshStore.readPublishedDirectory()).toMatchObject([
      { site: { slug: "cerebras" } },
    ]);
    await client.exec(
      "ALTER TABLE published_projection_records DROP CONSTRAINT simulate_projection_write_failure",
    );
    expect(await store.decide({ ...command, batchId: secondId })).toMatchObject(
      {
        status: "approved",
        publication: { reviewer: "test-reviewer" },
      },
    );
    expect(
      (await freshStore.readPublishedDirectory()).map(({ site }) => site.slug),
    ).toEqual(["cerebras", "mistral"]);
  }, 30000);
});
