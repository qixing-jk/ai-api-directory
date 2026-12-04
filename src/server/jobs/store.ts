import "server-only";
import postgres, { type Sql } from "postgres";

let client: { url: string; sql: Sql } | undefined;

export type JobRunStatus = "queued" | "running" | "succeeded" | "failed";
export type EnqueueJobResult =
  | { readonly status: "not_found" }
  | {
      readonly status: JobRunStatus;
      readonly runId: string;
      readonly idempotencyKey: string;
      readonly paused: boolean;
    };

function database() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required for scheduler management");
  if (!client || client.url !== url) client = { url, sql: postgres(url, { max: 2, prepare: false }) };
  return client.sql;
}

export async function listJobRuns() {
  return database()`
    SELECT j.job_name AS "jobName", j.paused,
      r.run_id AS "runId", r.idempotency_key AS "idempotencyKey",
      r.status, r.planned_for AS "plannedFor", r.started_at AS "startedAt",
      r.completed_at AS "completedAt", r.attempt, r.input_version AS "inputVersion",
      r.batch_ids AS "batchIds", r.result_summary AS "resultSummary",
      r.error_category AS "errorCategory",
      r.error_message AS "errorMessage"
    FROM scheduler_jobs j
    JOIN LATERAL (
      SELECT * FROM scheduler_runs
      WHERE job_name = j.job_name
      ORDER BY created_at DESC
      LIMIT 25
    ) r ON true
    ORDER BY j.job_name, r.created_at DESC
  `;
}

export async function enqueueJobRun(
  jobName: string,
  runIdempotencyKey: string,
): Promise<EnqueueJobResult> {
  const sql = database();
  const [job] = await sql`SELECT paused, input_version AS "inputVersion" FROM scheduler_jobs WHERE job_name = ${jobName}`;
  if (!job) return { status: "not_found" as const };
  const [run] = await sql<{ runId: string; idempotencyKey: string; status: JobRunStatus }[]>`
    INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for, input_version)
    VALUES (${jobName}, ${runIdempotencyKey}, 'queued', now(), ${job.inputVersion})
    ON CONFLICT (job_name, idempotency_key) DO UPDATE SET idempotency_key = EXCLUDED.idempotency_key
    RETURNING run_id AS "runId", idempotency_key AS "idempotencyKey", status
  `;
  return { ...run, status: run.status, paused: job.paused };
}

export async function pauseJob(
  jobName: string,
  paused: boolean,
): Promise<{ readonly jobName: string; readonly paused: boolean } | null> {
  const [job] = await database()<{ jobName: string; paused: boolean }[]>`
    UPDATE scheduler_jobs SET paused = ${paused}, updated_at = now()
    WHERE job_name = ${jobName}
    RETURNING job_name AS "jobName", paused
  `;
  return job ?? null;
}

export async function readRegisteredJobNames() {
  return database()`SELECT job_name AS name, paused FROM scheduler_jobs ORDER BY job_name`;
}
