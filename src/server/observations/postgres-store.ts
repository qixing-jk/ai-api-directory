import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { ObservationCandidateEntry } from "~/domain/observation/candidates";
import {
  ObservationBatchNotFoundError,
  resolveObservationReview,
} from "~/domain/observation/review";
import {
  observationBatches,
  observationCandidates,
  observationQueueStats,
  observationQueueSearchTerms,
} from "~/db/schema/observations";
import { adminAuditEvents } from "~/db/schema/audit";
import { publishedProjectionRecords } from "~/db/schema/publishing";
import { mapDirectoryProjectionPayload } from "~/server/db/mappers/public-projection";
import {
  directoryProjection,
  emptyDirectoryProjection,
  rebuildDirectoryProjection,
  resolvePublishedBatchSiteSlugAliases,
  resolvePublishedSiteSlugAliases,
} from "./publication";
import {
  createObservationCandidateAppender,
  createObservationCandidateWriteSource,
} from "~/server/db/repositories/observation-candidates";
import {
  ObservationBatchConflictError,
  prepareObservationBatch,
  type ObservationBatchRecord,
  type ObservationStore,
} from "./store";
import { summarizeObservationPlan } from "~/server/db/repositories/observation-candidates";
import { buildObservationQueueIndex } from "./queue-index";
import { appendPublishedPriceHistory, applyPriceHistoryBackfill, emptyPriceHistoryProjection, priceHistoryProjection, rollbackPriceHistoryBackfill, type PriceHistoryProjection } from "./price-history";
import type { AdminObservationQueueResponse, AdminQueueFilters } from "~/contracts/admin/observation-queue";
import type { ObservationReviewStatus } from "~/domain/observation/review";

// Shared SQL surface supports postgres-js in production and PostgreSQL in tests.
export function createPostgresObservationStore<
  T extends PgQueryResultHKT,
  Schema extends Record<string, unknown>,
>(db: PgDatabase<T, Schema>): ObservationStore {
  const projectionIdentity = {
    projectionKey: directoryProjection.key,
    locale: directoryProjection.locale,
    family: directoryProjection.family,
    sourceCheckpointScope: directoryProjection.key,
    projectionPolicyVersion: directoryProjection.policyVersion,
  };
  const projectionFilter = and(
    eq(
      publishedProjectionRecords.projectionKey,
      projectionIdentity.projectionKey,
    ),
    eq(publishedProjectionRecords.locale, projectionIdentity.locale),
  );
  const historyFilter = and(
    eq(publishedProjectionRecords.projectionKey, priceHistoryProjection.key),
    eq(publishedProjectionRecords.locale, priceHistoryProjection.locale),
  );
  const selectProjection = (client: PgDatabase<T, Schema>) =>
    client
      .select({
        payload: publishedProjectionRecords.payload,
        version: publishedProjectionRecords.sourceCheckpointVersion,
      })
      .from(publishedProjectionRecords)
      .where(projectionFilter);
  const selectEntries = {
    kind: observationCandidates.kind,
    payload: observationCandidates.payload,
  };
  async function queryQueue(input: {
    filters: AdminQueueFilters;
    selection: string[];
    only: string[];
    reconcile: string[];
    serverTime: string;
  }): Promise<AdminObservationQueueResponse> {
    const { filters, selection, only, reconcile, serverTime } = input;
    const status = sql<ObservationReviewStatus>`coalesce(${observationBatches.review}->>'status', 'pending')`;
    const generatedAt = observationBatches.queueGeneratedAt;
    const conditions = [eq(status, filters.status)];
    if (filters.source !== "all") {
      conditions.push(eq(sql<string>`${observationBatches.metadata}->>'source'`, filters.source));
    }
    if (filters.kind.length) {
      const kindConditions = filters.kind.map((kind) => {
        if (kind === "site") return gt(sql<number>`coalesce((${observationBatches.summary}->>'siteCandidates')::int, 0)`, 0);
        if (kind === "endpoint") return gt(sql<number>`coalesce((${observationBatches.summary}->>'endpointCandidates')::int, 0)`, 0);
        if (kind === "model") return gt(sql<number>`coalesce((${observationBatches.summary}->>'modelCandidates')::int, 0) + coalesce((${observationBatches.summary}->>'modelRouteCandidates')::int, 0)`, 0);
        return gt(sql<number>`coalesce((${observationBatches.summary}->>'priceCandidates')::int, 0)`, 0);
      });
      conditions.push(or(...kindConditions)!);
    }
    if (filters.range !== "all") {
      const hours = { "24h": 24, "7d": 168, "30d": 720 }[filters.range];
      const now = Date.parse(serverTime);
      conditions.push(gte(generatedAt, new Date(now - hours * 3_600_000)));
      conditions.push(lte(generatedAt, new Date(now)));
    }
    if (filters.risk === "zero_secret_fail") conditions.push(eq(observationBatches.queueZeroSecret, false));
    if (filters.risk === "safe_only") {
      conditions.push(eq(observationBatches.queueZeroSecret, true));
      conditions.push(eq(sql<number>`coalesce((${observationBatches.summary}->>'riskReviewItems')::int, 0)`, 0));
    }
    if (filters.risk === "has_risk") {
      conditions.push(gt(sql<number>`coalesce((${observationBatches.summary}->>'riskReviewItems')::int, 0)`, 0));
    }
    if (filters.q) {
      const query = filters.q.toLowerCase();
      const characters = Array.from(query);
      const gramSize = characters.length < 3 ? characters.length : 3;
      const requiredTerms = [...new Set(Array.from(
        { length: characters.length - gramSize + 1 },
        (_, index) => characters.slice(index, index + gramSize).join(""),
      ))];
      const matchingSearchTerms = sql.join(requiredTerms.map((term) => sql`${term}`), sql`, `);
      const matchingSearchBatches = sql`(
        select search_term.batch_id
        from observation_queue_search_terms as search_term
        join observation_batches as searchable_batch
          on searchable_batch.batch_id = search_term.batch_id
        where search_term.term in (${matchingSearchTerms})
          and searchable_batch.queue_search_fields is not null
          and exists (
            select 1
            from jsonb_array_elements_text(searchable_batch.queue_search_fields) as search_field(value)
            where position(${query} in lower(search_field.value)) > 0
          )
        group by search_term.batch_id
        having count(distinct search_term.term) = ${requiredTerms.length}
      )`;
      conditions.push(or(
        inArray(observationBatches.batchId, matchingSearchBatches),
        sql`left(lower(${observationBatches.batchId}::text), length(${query})) = ${query}`,
      )!);
    }
    const matching = and(...conditions)!;
    const groupedStats = await db
      .select({
        status: observationQueueStats.status,
        batches: observationQueueStats.batches,
        candidates: observationQueueStats.candidates,
      })
      .from(observationQueueStats);
    const stats = {
      batches: { pending: 0, approved: 0, rejected: 0 },
      candidates: { pending: 0, approved: 0, rejected: 0 },
      filteredTotal: 0,
    };
    for (const row of groupedStats) {
      stats.batches[row.status] = row.batches;
      stats.candidates[row.status] = row.candidates;
    }
    const matchingSelection = selection.length
      ? (await db
          .select({ batchId: observationBatches.batchId })
          .from(observationBatches)
          .where(and(matching, inArray(observationBatches.batchId, selection)))
          .orderBy(
            ...queueOrder(filters),
          )).map(({ batchId }) => batchId)
      : [];
    const visibleConditions = only.length
      ? and(matching, inArray(observationBatches.batchId, only))!
      : matching;
    const [visibleCount] = await db
      .select({ total: count() })
      .from(observationBatches)
      .where(visibleConditions);
    stats.filteredTotal = visibleCount.total;
    const totalPages = Math.max(1, Math.ceil(stats.filteredTotal / filters.pageSize));
    const page = Math.min(filters.page, totalPages);
    const reconcileRows = reconcile.length
      ? await db
          .select({ batchId: observationBatches.batchId, review: observationBatches.review })
          .from(observationBatches)
          .where(inArray(observationBatches.batchId, reconcile))
      : [];
    const reconciled: NonNullable<AdminObservationQueueResponse["reconciled"]> = {};
    for (const { batchId, review } of reconcileRows) {
      reconciled[batchId] = review
        ? { status: review.status, reason: review.reason, published: Boolean(review.publication) }
        : { status: "pending" };
    }
    const pageRows = await db
      .select({
        batchId: observationBatches.batchId,
        metadata: observationBatches.metadata,
        summary: observationBatches.summary,
        review: observationBatches.review,
        display: observationBatches.queueDisplay,
        zeroSecretCheck: observationBatches.queueZeroSecret,
      })
      .from(observationBatches)
      .where(visibleConditions)
      .orderBy(...queueOrder(filters))
      .limit(filters.pageSize)
      .offset((page - 1) * filters.pageSize);
    return {
      batches: pageRows.map(({ batchId, metadata, summary, review, display, zeroSecretCheck }) => ({
        batchId,
        source: metadata.source,
        generatedAt: metadata.generatedAt,
        status: review?.status ?? "pending",
        zeroSecretCheck: Boolean(zeroSecretCheck),
        summary,
        display: display ?? { domain: null, names: [], siteTypes: [], endpoints: [] },
        review: review && { reviewedAt: review.reviewedAt, reason: review.reason },
      })),
      stats,
      pagination: { page, pageSize: filters.pageSize, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
      appliedFilters: filters,
      serverTime,
      ...(reconcile.length > 0 && { reconciled }),
      matchingSelection,
    };
  }

  function queueOrder(filters: AdminQueueFilters) {
    const generatedAt = observationBatches.queueGeneratedAt;
    const timeOrder = filters.sort === "oldest" ? asc(generatedAt) : desc(generatedAt);
    if (filters.sort === "risk_first") {
      return [
        asc(sql`case when ${observationBatches.queueZeroSecret} = false then 0 else 1 end`),
        desc(sql`coalesce((${observationBatches.summary}->>'riskReviewItems')::int, 0)`),
        desc(generatedAt),
        asc(observationBatches.batchId),
      ];
    }
    return [timeOrder, asc(observationBatches.batchId)];
  }
  async function readBatches(client: typeof db = db): Promise<ObservationBatchRecord[]> {
    const rows = await client
      .select({ metadata: observationBatches.metadata, summary: observationBatches.summary, review: observationBatches.review, entry: selectEntries })
      .from(observationBatches)
      .innerJoin(observationCandidates, eq(observationCandidates.batchId, observationBatches.batchId))
      .orderBy(observationCandidates.ordinal);
    const batches = new Map<string, ObservationBatchRecord & { entries: ObservationCandidateEntry[] }>();
    for (const { metadata, summary, review, entry } of rows) {
      let batch = batches.get(metadata.batchId);
      if (!batch) {
        batch = { metadata, summary, entries: [], review };
        batches.set(metadata.batchId, batch);
      }
      batch.entries.push(entry as ObservationCandidateEntry);
    }
    return [...batches.values()];
  }
  return {
    queryQueue,
    async appendBatch(input, options) {
      const { metadata, contentHash, legacyContentHash, plan } =
        prepareObservationBatch(input, options);
      const summary = summarizeObservationPlan(plan);
      return db.transaction(async (tx) => {
        const inserted = await tx
          .insert(observationBatches)
          .values({ batchId: metadata.batchId, metadata, contentHash, summary })
          .onConflictDoNothing({ target: observationBatches.batchId })
          .returning({ batchId: observationBatches.batchId });
        if (inserted.length === 0) {
          const [existing] = await tx
            .select()
            .from(observationBatches)
            .where(eq(observationBatches.batchId, metadata.batchId));
          if (
            !existing ||
            (existing.contentHash !== contentHash &&
              existing.contentHash !== legacyContentHash)
          )
            throw new ObservationBatchConflictError();
          return {
            status: "duplicate",
            storage: "postgres",
            summary: existing.summary,
          };
        }
        let ordinal = 0;
        const entries: ObservationCandidateEntry[] = [];
        const source = createObservationCandidateWriteSource(async (entry) => {
          entries.push(entry);
          const [row] = await tx
            .insert(observationCandidates)
            .values({
              batchId: metadata.batchId,
              ordinal: ordinal++,
              kind: entry.kind,
              payload: entry.payload,
            })
            .returning({ id: observationCandidates.id });
          return row;
        });
        await createObservationCandidateAppender(source).appendDryRunPlan(plan);
        const queueIndex = buildObservationQueueIndex(entries);
        await tx
          .update(observationBatches)
          .set({
            queueGeneratedAt: new Date(metadata.generatedAt),
            queueSearchFields: queueIndex.searchFields,
            queueZeroSecret: queueIndex.zeroSecretCheck,
            queueDisplay: queueIndex.display,
          })
          .where(eq(observationBatches.batchId, metadata.batchId));
        if (queueIndex.searchTerms.length) {
          await tx
            .insert(observationQueueSearchTerms)
            .values(queueIndex.searchTerms.map((term) => ({ batchId: metadata.batchId, term })))
            .onConflictDoNothing();
        }
        return { status: "accepted", storage: "postgres", summary };
      });
    },
    async readCounts() {
      // One SQL statement observes one committed snapshot under concurrent intake.
      const [totals] = await db
        .select({
          batches: db.$count(observationBatches),
          candidates: db.$count(
            observationCandidates,
            ne(observationCandidates.kind, "evidence"),
          ),
          evidenceRecords: count(),
        })
        .from(observationCandidates)
        .where(eq(observationCandidates.kind, "evidence"));
      return { storage: "postgres", ...totals };
    },
    async listBatches() {
      return readBatches();
    },
    async decide(command) {
      return db.transaction(async (tx) => {
        const [batch] = await tx
          .select({ review: observationBatches.review })
          .from(observationBatches)
          .where(eq(observationBatches.batchId, command.batchId))
          .for("update");
        if (!batch) throw new ObservationBatchNotFoundError();
        const review = resolveObservationReview(batch.review, command);
        let directoryVersionBefore: number | null = null;
        let priceHistoryVersionBefore: number | null = null;
        if (review.publication && !batch.review?.publication) {
          // Including the initial row in this transaction gives every publisher one lock.
          await tx
            .insert(publishedProjectionRecords)
            .values({
              ...projectionIdentity,
              sourceCheckpointVersion: emptyDirectoryProjection.version,
              payload: { records: emptyDirectoryProjection.records },
            })
            .onConflictDoNothing({
              target: [
                publishedProjectionRecords.projectionKey,
                publishedProjectionRecords.locale,
              ],
            });
          const [row] = await selectProjection(tx).for("update");
          directoryVersionBefore = row?.version ?? null;
          const entries = await tx
            .select(selectEntries)
            .from(observationCandidates)
            .where(eq(observationCandidates.batchId, command.batchId))
            .orderBy(observationCandidates.ordinal);
          const projection = rebuildDirectoryProjection(
            command.batchId,
            entries as ObservationCandidateEntry[],
            {
              version: row.version,
              ...mapDirectoryProjectionPayload(row.payload),
            },
            review.publication.publishedAt,
          );
          await tx
            .update(publishedProjectionRecords)
            .set({
              payload: { records: projection.records },
              sourceCheckpointVersion: projection.version,
              projectionPolicyVersion: directoryProjection.policyVersion,
              updatedAt: new Date(review.publication.publishedAt),
            })
            .where(projectionFilter);
          await tx
            .insert(publishedProjectionRecords)
            .values({
              projectionKey: priceHistoryProjection.key,
              locale: priceHistoryProjection.locale,
              family: directoryProjection.family,
              payload: emptyPriceHistoryProjection,
              sourceCheckpointScope: priceHistoryProjection.key,
              sourceCheckpointVersion: 0,
              projectionPolicyVersion: priceHistoryProjection.policyVersion,
            })
            .onConflictDoNothing({
              target: [publishedProjectionRecords.projectionKey, publishedProjectionRecords.locale],
            });
          const [historyRow] = await tx
            .select({ payload: publishedProjectionRecords.payload, version: publishedProjectionRecords.sourceCheckpointVersion })
            .from(publishedProjectionRecords)
            .where(historyFilter)
            .for("update");
          priceHistoryVersionBefore = historyRow?.version ?? null;
          const history = appendPublishedPriceHistory(
            entries as ObservationCandidateEntry[],
            projection.records,
            historyRow ? (historyRow.payload as unknown as PriceHistoryProjection) : emptyPriceHistoryProjection,
            resolvePublishedSiteSlugAliases(
              entries as ObservationCandidateEntry[],
              mapDirectoryProjectionPayload(row.payload).records,
              projection.records,
            ),
          );
          await tx
            .update(publishedProjectionRecords)
            .set({
              payload: history,
              sourceCheckpointVersion: history.version,
              projectionPolicyVersion: priceHistoryProjection.policyVersion,
              updatedAt: new Date(review.publication.publishedAt),
            })
            .where(historyFilter);
        }
        if (review !== batch.review) {
          await tx
            .update(observationBatches)
            .set({ review })
            .where(eq(observationBatches.batchId, command.batchId));

          const [directoryAfter] = await selectProjection(tx);
          const [priceHistoryAfter] = await tx
            .select({ version: publishedProjectionRecords.sourceCheckpointVersion })
            .from(publishedProjectionRecords)
            .where(historyFilter);
          if (directoryVersionBefore === null && !(review.publication && !batch.review?.publication))
            directoryVersionBefore = directoryAfter?.version ?? null;
          if (priceHistoryVersionBefore === null && !(review.publication && !batch.review?.publication))
            priceHistoryVersionBefore = priceHistoryAfter?.version ?? null;
          await tx.insert(adminAuditEvents).values({
            actorType: "system",
            commandId: `${command.batchId}:${review.status}:${review.publication ? "published" : "reviewed"}`,
            objectFamily: "observation_batch",
            objectId: command.batchId,
            action: review.publication && !batch.review?.publication ? "published" : review.status,
            previousState: {
              status: batch.review?.status ?? "pending",
              published: Boolean(batch.review?.publication),
            },
            nextState: {
              status: review.status,
              published: Boolean(review.publication),
            },
            metadata: {
              caller: command.reviewer,
              reason: command.reason,
              projectionCheckpoints: {
                directory: {
                  policyVersion: directoryProjection.policyVersion,
                  before: directoryVersionBefore,
                  after: directoryAfter?.version ?? null,
                },
                priceHistory: {
                  policyVersion: priceHistoryProjection.policyVersion,
                  before: priceHistoryVersionBefore,
                  after: priceHistoryAfter?.version ?? null,
                },
              },
            },
            createdAt: new Date(command.decidedAt),
          });
        }
        return review;
      });
    },
    async readPublishedDirectory() {
      const [row] = await selectProjection(db);
      return row ? mapDirectoryProjectionPayload(row.payload).records : [];
    },
    async readPublishedPriceHistory() {
      const [row] = await db
        .select({ payload: publishedProjectionRecords.payload })
        .from(publishedProjectionRecords)
        .where(historyFilter);
      const projection = row?.payload as unknown as PriceHistoryProjection | undefined;
      return projection?.records ?? [];
    },
    async backfillPublishedPriceHistory() {
      return db.transaction(async (tx) => {
        await tx.insert(publishedProjectionRecords).values({
          projectionKey: priceHistoryProjection.key,
          locale: priceHistoryProjection.locale,
          family: directoryProjection.family,
          payload: emptyPriceHistoryProjection,
          sourceCheckpointScope: priceHistoryProjection.key,
          sourceCheckpointVersion: 0,
          projectionPolicyVersion: priceHistoryProjection.policyVersion,
        }).onConflictDoNothing({ target: [publishedProjectionRecords.projectionKey, publishedProjectionRecords.locale] });
        const [row] = await tx.select({ payload: publishedProjectionRecords.payload }).from(publishedProjectionRecords).where(historyFilter).for("update");
        const batches = await readBatches(tx as unknown as typeof db);
        const [directoryRow] = await selectProjection(tx);
        const directory = directoryRow ? mapDirectoryProjectionPayload(directoryRow.payload).records : [];
        const current = row?.payload as unknown as PriceHistoryProjection ?? emptyPriceHistoryProjection;
        const result = applyPriceHistoryBackfill(resolvePublishedBatchSiteSlugAliases(batches), directory, current, new Date().toISOString());
        if (result.projection !== current) await tx.update(publishedProjectionRecords).set({
          payload: result.projection,
          sourceCheckpointVersion: result.projection.version,
          projectionPolicyVersion: priceHistoryProjection.policyVersion,
          updatedAt: new Date(),
        }).where(historyFilter);
        return result.report;
      });
    },
    async rollbackPublishedPriceHistoryBackfill() {
      return db.transaction(async (tx) => {
        const [row] = await tx.select({ payload: publishedProjectionRecords.payload }).from(publishedProjectionRecords).where(historyFilter).for("update");
        const current = row?.payload as unknown as PriceHistoryProjection | undefined;
        if (!current?.backfill) return false;
        const batches = await readBatches(tx as unknown as typeof db);
        const [directoryRow] = await selectProjection(tx);
        const directory = directoryRow ? mapDirectoryProjectionPayload(directoryRow.payload).records : [];
        const restored = rollbackPriceHistoryBackfill(resolvePublishedBatchSiteSlugAliases(batches), directory, current);
        await tx.update(publishedProjectionRecords).set({
          payload: restored,
          sourceCheckpointVersion: restored.version,
          projectionPolicyVersion: priceHistoryProjection.policyVersion,
          updatedAt: new Date(),
        }).where(historyFilter);
        return true;
      });
    },
  };
}
