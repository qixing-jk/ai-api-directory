import "server-only";
import { and, count, eq, ne } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { ObservationCandidateEntry } from "~/domain/observation/candidates";
import {
  ObservationBatchNotFoundError,
  resolveObservationReview,
} from "~/domain/observation/review";
import {
  observationBatches,
  observationCandidates,
} from "~/db/schema/observations";
import { publishedProjectionRecords } from "~/db/schema/publishing";
import { mapDirectoryProjectionPayload } from "~/server/db/mappers/public-projection";
import {
  directoryProjection,
  emptyDirectoryProjection,
  rebuildDirectoryProjection,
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
  return {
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
        const source = createObservationCandidateWriteSource(async (entry) => {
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
      const rows = await db
        .select({
          metadata: observationBatches.metadata,
          summary: observationBatches.summary,
          review: observationBatches.review,
          entry: selectEntries,
        })
        .from(observationBatches)
        .innerJoin(
          observationCandidates,
          eq(observationCandidates.batchId, observationBatches.batchId),
        )
        .orderBy(observationCandidates.ordinal);
      const batches = new Map<
        string,
        ObservationBatchRecord & { entries: ObservationCandidateEntry[] }
      >();
      for (const { metadata, summary, review, entry } of rows) {
        let batch = batches.get(metadata.batchId);
        if (!batch) {
          batch = { metadata, summary, entries: [], review };
          batches.set(metadata.batchId, batch);
        }
        // The intake writer persists kind and its corresponding payload together.
        batch.entries.push(entry as ObservationCandidateEntry);
      }
      return [...batches.values()];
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
        }
        if (review !== batch.review) {
          await tx
            .update(observationBatches)
            .set({ review })
            .where(eq(observationBatches.batchId, command.batchId));
        }
        return review;
      });
    },
    async readPublishedDirectory() {
      const [row] = await selectProjection(db);
      return row ? mapDirectoryProjectionPayload(row.payload).records : [];
    },
  };
}
