import "server-only";
import { count, eq, ne } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  observationBatches,
  observationCandidates,
} from "~/db/schema/observations";
import {
  createObservationCandidateAppender,
  createObservationCandidateWriteSource,
} from "~/server/db/repositories/observation-candidates";
import {
  ObservationBatchConflictError,
  prepareObservationBatch,
  type ObservationStore,
} from "./store";
import { summarizeObservationPlan } from "~/server/db/repositories/observation-candidates";

// Shared SQL surface supports postgres-js in production and PostgreSQL in tests.
export function createPostgresObservationStore<
  T extends PgQueryResultHKT,
  Schema extends Record<string, unknown>,
>(db: PgDatabase<T, Schema>): ObservationStore {
  return {
    async appendBatch(input, options) {
      const { metadata, contentHash, plan } = prepareObservationBatch(
        input,
        options,
      );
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
          if (!existing || existing.contentHash !== contentHash)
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
  };
}
