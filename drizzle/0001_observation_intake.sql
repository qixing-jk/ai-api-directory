CREATE TABLE "observation_batches" (
	"batch_id" uuid PRIMARY KEY NOT NULL,
	"content_hash" text NOT NULL,
	"metadata" jsonb NOT NULL,
	"summary" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "observation_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "observation_candidates" ADD CONSTRAINT "observation_candidates_batch_id_observation_batches_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."observation_batches"("batch_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "observation_candidates_batch_idx" ON "observation_candidates" USING btree ("batch_id");