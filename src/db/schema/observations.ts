import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { ObservationBatchInput } from "~/contracts/import/observation";
import type { ObservationReview } from "~/domain/observation/review";
import type {
  ObservationCandidateEntry,
  ObservationCandidateAppendSummary,
} from "~/domain/observation/candidates";

// Intake is quarantined here. Neither table is a public directory/projection.
export const observationBatches = pgTable("observation_batches", {
  batchId: uuid("batch_id").primaryKey(),
  contentHash: text("content_hash").notNull(),
  metadata: jsonb("metadata")
    .$type<Omit<ObservationBatchInput, "observations">>()
    .notNull(),
  summary: jsonb("summary")
    .$type<ObservationCandidateAppendSummary>()
    .notNull(),
  review: jsonb("review").$type<ObservationReview>(),
  receivedAt: timestamp("received_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const observationCandidates = pgTable(
  "observation_candidates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => observationBatches.batchId),
    ordinal: integer("ordinal").notNull(),
    kind: text("kind").$type<ObservationCandidateEntry["kind"]>().notNull(),
    payload: jsonb("payload")
      .$type<ObservationCandidateEntry["payload"]>()
      .notNull(),
  },
  (table) => [index("observation_candidates_batch_idx").on(table.batchId)],
);
