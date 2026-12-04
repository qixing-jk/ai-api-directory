CREATE TABLE IF NOT EXISTS scheduler_jobs (
  job_name text PRIMARY KEY,
  paused boolean NOT NULL DEFAULT false,
  input_version text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS scheduler_runs (
  run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name text NOT NULL REFERENCES scheduler_jobs(job_name),
  idempotency_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  planned_for timestamptz NOT NULL,
  started_at timestamptz,
  completed_at timestamptz,
  heartbeat_at timestamptz,
  attempt integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  input_version text,
  batch_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  result_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_category text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_name, idempotency_key)
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS scheduler_runs_job_created_idx
  ON scheduler_runs (job_name, created_at DESC);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS scheduler_runs_queue_idx
  ON scheduler_runs (created_at)
  WHERE status = 'queued';
