import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { AdminBatchDisplay } from "~/contracts/admin/observation-queue";
import type { ObservationBatchInput } from "~/contracts/import/observation";
import type { ObservationReview } from "~/domain/observation/review";
import type { ObservationReviewStatus } from "~/domain/observation/review";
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
  queueGeneratedAt: timestamp("queue_generated_at", { withTimezone: true }),
  queueSearchFields: jsonb("queue_search_fields").$type<string[]>(),
  queueZeroSecret: boolean("queue_zero_secret"),
  queueDisplay: jsonb("queue_display").$type<AdminBatchDisplay>(),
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

export const observationQueueSearchTerms = pgTable(
  "observation_queue_search_terms",
  {
    batchId: uuid("batch_id")
      .notNull()
      .references(() => observationBatches.batchId, { onDelete: "cascade" }),
    term: text("term").notNull(),
  },
  (table) => [
    uniqueIndex("observation_queue_search_terms_term_batch_idx").on(table.term, table.batchId),
  ],
);

export const observationQueueStats = pgTable("observation_queue_stats", {
  status: text("status").$type<ObservationReviewStatus>().primaryKey(),
  batches: integer("batches").notNull().default(0),
  candidates: integer("candidates").notNull().default(0),
});
