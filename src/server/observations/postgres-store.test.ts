// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { developmentObservationBatch } from "~/contracts/import/fixtures/development";
import { readAdminQueueFilters } from "~/contracts/admin/observation-queue";
import { createPostgresObservationStore } from "./postgres-store";

vi.mock("server-only", () => ({}));
const clients: PGlite[] = [];

type QueryPlanNode = {
  "Node Type": string;
  "Index Name"?: string;
  "Actual Rows"?: number;
  Plans?: QueryPlanNode[];
};

function queryPlanNodes(node: QueryPlanNode): QueryPlanNode[] {
  return [node, ...(node.Plans ?? []).flatMap(queryPlanNodes)];
}
afterEach(async () => {
  vi.restoreAllMocks();
  for (const client of clients.splice(0)) await client.close();
});

describe("Postgres observation persistence", () => {
  it("appends an audit event for each review transition with caller and projection checkpoint", async () => {
    const client = new PGlite();
    clients.push(client);
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    const store = createPostgresObservationStore(db);
    const batchId = "27777777-7777-4777-8777-777777777777";
    await store.appendBatch({ ...structuredClone(developmentObservationBatch), batchId });

    await store.decide({
      batchId,
      decision: "reject",
      reason: "Needs another review",
      reviewer: "reviewer-123",
      decidedAt: "2026-05-29T00:00:00.000Z",
      publish: false,
    });

    const events = await client.query(
      "SELECT command_id, object_family, object_id, action, previous_state, next_state, metadata FROM admin_audit_events WHERE object_id = $1",
      [batchId],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]).toMatchObject({
      command_id: `${batchId}:rejected:reviewed`,
      object_family: "observation_batch",
      action: "rejected",
      previous_state: { status: "pending", published: false },
      next_state: { status: "rejected", published: false },
      metadata: {
        caller: "reviewer-123",
        reason: "Needs another review",
        projectionCheckpoints: expect.objectContaining({
          directory: expect.objectContaining({ policyVersion: expect.any(String) }),
          priceHistory: expect.objectContaining({ policyVersion: expect.any(String) }),
        }),
      },
    });
  }, 30000);

  it("filters, counts, sorts, paginates and reconciles in the storage query", async () => {
    const client = new PGlite();
    clients.push(client);
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    const store = createPostgresObservationStore(db);
    const first = {
      ...structuredClone(developmentObservationBatch),
      batchId: "27777777-7777-4777-8777-777777777777",
      generatedAt: "2026-05-28T00:00:00.000Z",
    };
    const second = {
      ...structuredClone(developmentObservationBatch),
      batchId: "28888888-8888-4888-8888-888888888888",
      generatedAt: "2026-05-27T00:00:00.000Z",
    };
    await store.appendBatch(first);
    await store.appendBatch(second);
    await store.decide({
      batchId: second.batchId,
      decision: "reject",
      reason: "Needs another review",
      reviewer: "test-reviewer",
      decidedAt: "2026-05-29T00:00:00.000Z",
      publish: false,
    });
    const filters = readAdminQueueFilters(new URLSearchParams(
      "status=pending&q=Synthetic%20Relay&sort=oldest&page=9&pageSize=1",
    ));
    const page = await store.queryQueue!({
      filters,
      selection: [first.batchId],
      only: [],
      reconcile: [second.batchId],
      serverTime: "2026-05-30T00:00:00.000Z",
    });
    expect(page).toMatchObject({
      batches: [{ batchId: first.batchId, display: { names: ["Synthetic Relay"] } }],
      stats: {
        batches: { pending: 1, approved: 0, rejected: 1 },
        candidates: { pending: 9, approved: 0, rejected: 9 },
        filteredTotal: 1,
      },
      pagination: { page: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      matchingSelection: [first.batchId],
      reconciled: { [second.batchId]: { status: "rejected", published: false } },
    });

  }, 30000);

  it("backfills queue indexes during migration before the first query", async () => {
    const client = new PGlite();
    clients.push(client);
    for (const migration of [
      "0000_initial_persistence_boundary.sql",
      "0001_observation_intake.sql",
      "0002_observation_review.sql",
    ]) {
      const sql = await readFile(`drizzle/${migration}`, "utf8");
      for (const statement of sql.split("--> statement-breakpoint")) {
        if (statement.trim()) await client.exec(statement);
      }
    }
    const batchId = "59999999-9999-4999-8999-999999999999";
    await client.exec(`
      INSERT INTO observation_batches (batch_id, content_hash, metadata, summary)
      VALUES (
        '${batchId}', 'legacy',
        '{"schemaVersion":"2026-05-26","batchId":"${batchId}","source":"curated_seed","generatedAt":"2026-05-26T00:00:00.000Z","producer":{},"consent":{"state":"not_applicable"}}',
        '{"siteCandidates":1,"endpointCandidates":0,"modelCandidates":0,"modelRouteCandidates":0,"priceCandidates":0,"capabilityCandidates":0,"riskReviewItems":0,"verificationProbeEvidence":0,"cliSupportEvidence":0,"evidenceRecords":1,"publicProjectionRecords":0}'
      );
      INSERT INTO observation_candidates (batch_id, ordinal, kind, payload) VALUES (
        '${batchId}', 0, 'site',
        '{"siteKey":"legacy","displayName":"Legacy Search Fixture","origin":"https://legacy-search.example.com","siteType":"relay","category":"ai_gateway","allApiHub":{"siteType":"relay","supportStatus":"full_account","defaultAuthType":"cookie"},"evidenceLevel":"listed","confidence":55,"observedAt":"2026-05-26T00:00:00.000Z"}'
      );
    `);
    const unsafeBatchId = "59999999-9999-4999-8999-999999999998";
    await client.exec(`
      INSERT INTO observation_batches (batch_id, content_hash, metadata, summary)
      VALUES (
        '${unsafeBatchId}', 'legacy-unsafe',
        '{"schemaVersion":"2026-05-26","batchId":"${unsafeBatchId}","source":"curated_seed","generatedAt":"2026-05-26T00:00:00.000Z","producer":{},"consent":{"state":"not_applicable"}}',
        '{"siteCandidates":1,"endpointCandidates":0,"modelCandidates":0,"modelRouteCandidates":0,"priceCandidates":0,"capabilityCandidates":0,"riskReviewItems":0,"verificationProbeEvidence":0,"cliSupportEvidence":0,"evidenceRecords":1,"publicProjectionRecords":0}'
      );
      INSERT INTO observation_candidates (batch_id, ordinal, kind, payload) VALUES (
        '${unsafeBatchId}', 0, 'site',
        '{"siteKey":"unsafe","displayName":"Unsafe Legacy Fixture","origin":"https://unsafe-legacy.example.com","siteType":"relay","category":"ai_gateway","apiKey":"Bearer legacy-secret"}'
      );
    `);
    const migration = await readFile(
      "drizzle/0003_observation_review_queue_index.sql",
      "utf8",
    );
    for (const statement of migration.split("--> statement-breakpoint")) {
      if (statement.trim()) await client.exec(statement);
    }

    const nullIndexes = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM observation_batches WHERE queue_display IS NULL",
    );
    const store = createPostgresObservationStore(drizzle(client));
    const result = await store.queryQueue!({
      filters: readAdminQueueFilters(new URLSearchParams("q=Legacy%20Search")),
      selection: [],
      only: [],
      reconcile: [],
      serverTime: "2026-05-30T00:00:00.000Z",
    });
    expect(nullIndexes.rows[0].count).toBe(0);
    expect(result.batches).toMatchObject([{
      batchId,
      zeroSecretCheck: true,
      display: { domain: "legacy-search.example.com", names: ["Legacy Search Fixture"] },
    }]);
    expect(result.stats.filteredTotal).toBe(1);
    const unsafe = await store.queryQueue!({
      filters: readAdminQueueFilters(new URLSearchParams("q=Unsafe%20Legacy")),
      selection: [],
      only: [],
      reconcile: [],
      serverTime: "2026-05-30T00:00:00.000Z",
    });
    expect(unsafe.batches[0]).toMatchObject({ batchId: unsafeBatchId, zeroSecretCheck: false });
  }, 30000);

  it("benchmarks selective queue reads at 1k and 10k history rows", async () => {
    const client = new PGlite();
    clients.push(client);
    const loggedQueries: { query: string; params: unknown[] }[] = [];
    const db = drizzle(client, {
      logger: {
        logQuery(query, params) {
          if (query.includes("observation_queue_search_terms")) {
            loggedQueries.push({ query, params });
          }
        },
      },
    });
    await migrate(db, { migrationsFolder: "drizzle" });
    const store = createPostgresObservationStore(db);
    await store.appendBatch(developmentObservationBatch);
    const queryQueue = store.queryQueue!;
    const filters = readAdminQueueFilters(new URLSearchParams(
      "status=pending&q=Synthetic%20Relay&pageSize=20",
    ));
    const runBatch = async (start: number, end: number) => {
      await client.exec(`
        INSERT INTO observation_batches (
          batch_id, content_hash, metadata, summary, queue_search_fields,
          queue_zero_secret, queue_display, queue_generated_at
        )
        SELECT
          ('77777777-7777-4777-8777-' || lpad(i::text, 12, '0'))::uuid,
          'benchmark',
          jsonb_build_object(
            'schemaVersion', '2026-05-26',
            'batchId', ('77777777-7777-4777-8777-' || lpad(i::text, 12, '0')),
            'source', 'curated_seed',
            'generatedAt', '2026-05-26T00:00:00.000Z',
            'producer', '{}',
            'consent', '{}'
          ),
          '{"siteCandidates":0,"endpointCandidates":0,"modelCandidates":0,"modelRouteCandidates":0,"priceCandidates":0,"capabilityCandidates":0,"riskReviewItems":0,"verificationProbeEvidence":0,"cliSupportEvidence":0,"evidenceRecords":0,"publicProjectionRecords":0}'::jsonb,
          '["benchmark background"]'::jsonb,
          true,
          '{"domain":"benchmark.invalid","names":[],"siteTypes":[],"endpoints":[]}'::jsonb,
          '2026-05-26T00:00:00.000Z'::timestamptz
        FROM generate_series(${start}, ${end}) AS i
      `);
      const firstId = `77777777-7777-4777-8777-${String(start).padStart(12, "0")}`;
      const lastId = `77777777-7777-4777-8777-${String(end).padStart(12, "0")}`;
      await client.exec(`
        INSERT INTO observation_queue_search_terms (batch_id, term)
        SELECT DISTINCT batch.batch_id, substr(lower(field.value), starts.position, gram.length)
        FROM observation_batches AS batch
        CROSS JOIN LATERAL jsonb_array_elements_text(batch.queue_search_fields) AS field(value)
        CROSS JOIN LATERAL generate_series(1, char_length(field.value)) AS starts(position)
        CROSS JOIN (VALUES (1), (2), (3)) AS gram(length)
        WHERE batch.batch_id BETWEEN '${firstId}'::uuid AND '${lastId}'::uuid
          AND starts.position + gram.length - 1 <= char_length(field.value)
      `);
    };
    const measure = async () => {
      const durations: number[] = [];
      for (let run = 0; run < 5; run++) {
        const startedAt = performance.now();
        const result = await queryQueue({
          filters,
          selection: [],
          only: [],
          reconcile: [],
          serverTime: "2026-05-30T00:00:00.000Z",
        });
        durations.push(performance.now() - startedAt);
        expect(result.batches.map(({ batchId }) => batchId)).toEqual([
          developmentObservationBatch.batchId,
        ]);
      }
      return durations.sort((a, b) => a - b)[2];
    };
    const indexedSearchRows = async () => {
      await client.exec("ANALYZE observation_queue_search_terms");
      loggedQueries.length = 0;
      const result = await queryQueue({
        filters,
        selection: [],
        only: [],
        reconcile: [],
        serverTime: "2026-05-30T00:00:00.000Z",
      });
      expect(result.batches.map(({ batchId }) => batchId)).toEqual([
        developmentObservationBatch.batchId,
      ]);
      const searchQuery = loggedQueries.findLast(({ query }) =>
        query.includes("observation_queue_search_terms"),
      );
      expect(searchQuery).toBeDefined();
      const planResult = await client.query<{ "QUERY PLAN": { Plan: QueryPlanNode }[] }>(`
        EXPLAIN (ANALYZE, FORMAT JSON) ${searchQuery!.query}
      `, searchQuery!.params as string[]);
      const nodes = queryPlanNodes(planResult.rows[0]["QUERY PLAN"][0].Plan);
      const indexScan = nodes.find(({ "Index Name": indexName }) =>
        indexName === "observation_queue_search_terms_term_batch_idx",
      );
      expect(indexScan).toBeDefined();
      return indexScan!["Actual Rows"] ?? 0;
    };

    await runBatch(1, 1_000);
    const searchRowsAtOneThousand = await indexedSearchRows();
    const oneThousandRowsMs = await measure();
    await runBatch(1_001, 10_000);
    const searchRowsAtTenThousand = await indexedSearchRows();
    const tenThousandRowsMs = await measure();
    expect(searchRowsAtTenThousand).toBeLessThanOrEqual(searchRowsAtOneThousand + 1);
    expect(oneThousandRowsMs).toBeLessThan(60);
    expect(tenThousandRowsMs).toBeLessThan(120);
    expect(tenThousandRowsMs).toBeLessThanOrEqual(oneThousandRowsMs * 4 + 25);
    process.stdout.write(`QUEUE_BENCH rows=1000 median_ms=${oneThousandRowsMs.toFixed(2)} rows=10000 median_ms=${tenThousandRowsMs.toFixed(2)}\n`);
  }, 60000);

  it("rolls back the queue projection and indexes while retaining prior observation tables", async () => {
    const client = new PGlite();
    clients.push(client);
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    await client.exec(await readFile(
      "drizzle/rollback/0003_observation_review_queue_index.sql",
      "utf8",
    ));
    const queueTables = await client.query<{ table_name: string }>(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN (
        'observation_queue_stats', 'observation_queue_search_terms'
      )
    `);
    const queueColumns = await client.query<{ column_name: string }>(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'observation_batches'
        AND column_name LIKE 'queue_%'
    `);
    const retainedTables = await client.query<{ table_name: string }>(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN (
        'observation_batches', 'observation_candidates'
      )
    `);
    expect(queueTables.rows).toEqual([]);
    expect(queueColumns.rows).toEqual([]);
    expect(retainedTables.rows).toHaveLength(2);
  }, 30000);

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

  it("publishes and backfills alias price history under the canonical slug after a homepage move", async () => {
    const client = new PGlite();
    clients.push(client);
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    const store = createPostgresObservationStore(db);
    const siteKey = "openai-rebrand";
    const batch = structuredClone(developmentObservationBatch);
    batch.batchId = "27777777-7777-4777-8777-777777777779";
    batch.observations = batch.observations.flatMap((entry): typeof batch.observations => {
      if (entry.kind === "site") return [{ ...entry, siteKey, origin: "https://openai.com", displayName: "OpenAI", siteType: "model_provider" }];
      if (entry.kind === "endpoint") return [{ ...entry, siteKey, endpointKey: "openai-homepage", endpointKind: "homepage", origin: "https://new.openai.com" }];
      if (entry.kind === "model") return [{ ...entry, canonicalModelKey: "gpt-4-1-mini", displayName: "GPT-4.1 mini", family: "GPT-4.1", creator: "OpenAI", routeModelId: "gpt-4.1-mini", aliases: ["gpt-4.1-mini"], source: "official documentation" }];
      if (entry.kind === "model_route") return [{ ...entry, siteKey, endpointKey: "openai-homepage", canonicalModelKey: "gpt-4-1-mini", routeModelId: "gpt-4.1-mini", upstreamClaim: undefined }];
      if (entry.kind === "price") return [{ ...entry, siteKey, routeModelId: "gpt-4.1-mini", source: "official pricing" }];
      return [];
    });
    await store.appendBatch(batch);
    await store.decide({ batchId: batch.batchId, decision: "approve", reason: "Verified model and price", reviewer: "test-reviewer", decidedAt: "2026-12-02T00:00:00.000Z", publish: true });

    expect(await store.readPublishedDirectory()).toMatchObject([{
      site: { slug: "openai", homepageUrl: "https://new.openai.com", models: [{ price: { inputPer1M: 0.15 } }] },
    }]);
    const live = await store.readPublishedPriceHistory();
    expect(live).toMatchObject([{ siteSlug: "openai", modelKey: "gpt-4-1-mini", routeModelId: "gpt-4.1-mini" }]);

    await client.exec("DELETE FROM published_projection_records WHERE projection_key = 'price-history:observations'");
    expect(await store.readPublishedPriceHistory()).toEqual([]);
    const backfill = await store.backfillPublishedPriceHistory();
    expect(backfill).toMatchObject({ approvedBatches: 1, newlyAddedPoints: 2, routes: 1, currentPriceMismatches: 0 });
    expect(await store.readPublishedPriceHistory()).toEqual(live);
    const retry = await store.backfillPublishedPriceHistory();
    expect(retry).toMatchObject({ newlyAddedPoints: 0, version: backfill.version });

    expect(await store.rollbackPublishedPriceHistoryBackfill()).toBe(true);
    expect(await store.readPublishedPriceHistory()).toEqual([]);
    expect(await store.rollbackPublishedPriceHistoryBackfill()).toBe(false);
    expect((await store.readPublishedDirectory()).find(({ site }) => site.slug === "openai")?.site.models?.[0]?.price).toBeDefined();
  }, 30000);

  it("locks the history projection before reading rollback batches after publication", async () => {
    const client = new PGlite();
    clients.push(client);
    const loggedQueries: string[] = [];
    const db = drizzle(client, { logger: { logQuery(query) { loggedQueries.push(query); } } });
    await migrate(db, { migrationsFolder: "drizzle" });
    const store = createPostgresObservationStore(db);
    const firstBatch = structuredClone(developmentObservationBatch);
    firstBatch.batchId = "37777777-7777-4777-8777-777777777771";
    firstBatch.observations = firstBatch.observations
      .filter((entry) => ["model", "model_route", "price"].includes(entry.kind))
      .map((entry) => {
        if (entry.kind === "model") return { ...entry, canonicalModelKey: "gpt-4-1-mini", displayName: "GPT-4.1 mini", family: "GPT-4.1", creator: "OpenAI", routeModelId: "gpt-4.1-mini", aliases: ["gpt-4.1-mini"], source: "official documentation" };
        if (entry.kind === "model_route") return { ...entry, siteKey: "openai", endpointKey: "openai-api", canonicalModelKey: "gpt-4-1-mini", routeModelId: "gpt-4.1-mini", upstreamClaim: undefined };
        return { ...entry, siteKey: "openai", routeModelId: "gpt-4.1-mini", inputPer1M: 0.44, observedAt: "2026-12-01T00:00:00.000Z", source: "official pricing" };
      });
    await store.appendBatch(firstBatch);
    await store.decide({ batchId: firstBatch.batchId, decision: "approve", reason: "Verified price", reviewer: "test-reviewer", decidedAt: "2026-12-01T00:00:00.000Z", publish: true });
    await client.exec("DELETE FROM published_projection_records WHERE projection_key = 'price-history:observations'");
    await store.backfillPublishedPriceHistory();

    const secondBatch = structuredClone(firstBatch);
    secondBatch.batchId = "37777777-7777-4777-8777-777777777772";
    secondBatch.observations = secondBatch.observations.map((entry) => entry.kind === "price"
      ? { ...entry, inputPer1M: 0.5, observedAt: "2026-12-02T00:00:00.000Z" }
      : entry);
    await store.appendBatch(secondBatch);
    const publication = store.decide({ batchId: secondBatch.batchId, decision: "approve", reason: "Verified updated price", reviewer: "test-reviewer", decidedAt: "2026-12-02T00:00:00.000Z", publish: true });
    await publication;
    expect((await store.readPublishedPriceHistory()).flatMap(({ series }) => series.flatMap(({ points }) => points.map(({ amount }) => amount)))).toContain(0.5);

    loggedQueries.length = 0;
    await store.rollbackPublishedPriceHistoryBackfill();
    const historyLockIndex = loggedQueries.findIndex((query) => query.includes('"published_projection_records"') && /FOR UPDATE/i.test(query));
    const batchReadIndex = loggedQueries.findIndex((query) => query.includes('"observation_batches"') && query.trimStart().startsWith("select"));
    expect(historyLockIndex).toBeGreaterThanOrEqual(0);
    expect(batchReadIndex).toBeGreaterThan(historyLockIndex);

    const history = await store.readPublishedPriceHistory();
    expect(history.flatMap(({ series }) => series.flatMap(({ points }) => points.map(({ amount }) => amount)))).toContain(0.5);
    expect((await store.readPublishedDirectory()).find(({ site }) => site.slug === "openai")?.site.models?.[0]?.price?.inputPer1M).toBe(0.5);
    expect(await store.rollbackPublishedPriceHistoryBackfill()).toBe(false);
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
    expect(
      await client.query(
        "SELECT id FROM admin_audit_events WHERE object_id = $1",
        [secondId],
      ),
    ).toMatchObject({ rows: [] });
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
    const publicationAudit = await client.query(
      "SELECT previous_state, next_state, metadata FROM admin_audit_events WHERE object_id = $1 AND action = 'published'",
      [secondId],
    );
    expect(publicationAudit.rows).toHaveLength(1);
    expect(publicationAudit.rows[0]).toMatchObject({
      previous_state: { status: "pending", published: false },
      next_state: { status: "approved", published: true },
      metadata: {
        caller: "test-reviewer",
        projectionCheckpoints: {
          directory: { before: 1, after: 2 },
          priceHistory: { before: 0, after: 0 },
        },
      },
    });
    expect(
      (await freshStore.readPublishedDirectory()).map(({ site }) => site.slug),
    ).toEqual(["cerebras", "mistral"]);
  }, 30000);
});
