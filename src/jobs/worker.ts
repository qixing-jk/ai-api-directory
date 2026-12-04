import postgres from "postgres";
import { appendPendingObservationBatch, readObservationCounts } from "~/server/jobs/observation-service";
import { getRegisteredJobs } from "./registry";
import "./tasks";
import "./server-only";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required by the jobs worker");

const jobs = getRegisteredJobs();
const jobsByName = new Map(jobs.map((job) => [job.name, job]));
const sql = postgres(connectionString, { max: 5, prepare: false });
const pollIntervalMs = Number(process.env.JOBS_POLL_INTERVAL_MS ?? 15_000);
if (!Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 1_000 || pollIntervalMs > 2_147_483_647) {
  throw new Error("JOBS_POLL_INTERVAL_MS must be an integer between 1000 and 2147483647");
}
let tickInProgress = false;

async function ensureRegisteredJobs(): Promise<void> {
  for (const job of jobs) {
    await sql`
      INSERT INTO scheduler_jobs (job_name, input_version)
      VALUES (${job.name}, ${job.inputVersion})
      ON CONFLICT (job_name) DO UPDATE
      SET input_version = EXCLUDED.input_version
    `;
  }
}

async function enqueueDueJobs(): Promise<void> {
  const now = Date.now();
  for (const job of jobs) {
    const currentWindow = Math.floor(now / job.intervalMs) * job.intervalMs;
    const [latest] = await sql<{ plannedFor: Date | null }[]>`
      SELECT max(planned_for) AS "plannedFor"
      FROM scheduler_runs
      WHERE job_name = ${job.name}
        AND idempotency_key LIKE 'schedule:%'
    `;
    const firstWindow = latest?.plannedFor
      ? latest.plannedFor.getTime() + job.intervalMs
      : currentWindow;
    for (let plannedAt = firstWindow; plannedAt <= currentWindow; plannedAt += job.intervalMs) {
      const idempotencyKey = `schedule:${plannedAt}`;
      await sql`
        INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for, input_version)
        SELECT ${job.name}, ${idempotencyKey}, 'queued', to_timestamp(${plannedAt} / 1000.0), ${job.inputVersion}
        WHERE EXISTS (
          SELECT 1 FROM scheduler_jobs
          WHERE job_name = ${job.name} AND paused = false
        )
        ON CONFLICT (job_name, idempotency_key) DO NOTHING
      `;
    }
  }
}

async function requeueAbandonedRuns(): Promise<void> {
  await sql`
    UPDATE scheduler_runs
    SET status = CASE WHEN attempt >= 3 THEN 'failed' ELSE 'queued' END,
        started_at = NULL,
        heartbeat_at = NULL,
        available_at = now(),
        completed_at = CASE WHEN attempt >= 3 THEN now() ELSE NULL END,
        error_category = CASE WHEN attempt >= 3 THEN 'worker_abandoned' ELSE error_category END,
        error_message = CASE
          WHEN attempt >= 3 THEN 'Worker stopped during the maximum number of attempts'
          ELSE error_message
        END
    WHERE status = 'running'
      AND heartbeat_at < now() - interval '2 minutes'
  `;
}

type QueuedRun = {
  run_id: string;
  job_name: string;
  attempt: number;
  input_version: string;
};

async function readQueuedRuns(): Promise<QueuedRun[]> {
  return sql<QueuedRun[]>`
    SELECT run_id, job_name, attempt, input_version
    FROM scheduler_runs
    WHERE status = 'queued'
      AND available_at <= now()
      AND EXISTS (
        SELECT 1 FROM scheduler_jobs
        WHERE scheduler_jobs.job_name = scheduler_runs.job_name
          AND scheduler_jobs.paused = false
      )
    ORDER BY created_at
    LIMIT 100
  `;
}

async function runOne(run: {
  run_id: string;
  job_name: string;
  attempt: number;
  input_version: string;
}): Promise<boolean> {
  const job = jobsByName.get(run.job_name);
  if (!job) {
    await sql`
      UPDATE scheduler_runs
      SET status = 'failed', completed_at = now(), error_category = 'job_unregistered'
      WHERE run_id = ${run.run_id} AND status = 'queued' AND available_at <= now()
    `;
    return true;
  }

  const connection = await sql.reserve();
  let acquiredLock = false;
  try {
    const [lock] = await connection`
      SELECT pg_try_advisory_lock(hashtextextended(${run.job_name}, 0)) AS acquired
    `;
    if (!lock.acquired) return false;
    acquiredLock = true;

    const [claimed] = await sql`
      UPDATE scheduler_runs
      SET status = 'running', started_at = now(), heartbeat_at = now(),
          completed_at = NULL, attempt = attempt + 1,
          error_category = NULL, error_message = NULL
      WHERE run_id = ${run.run_id} AND status = 'queued'
        AND EXISTS (
          SELECT 1 FROM scheduler_jobs
          WHERE scheduler_jobs.job_name = scheduler_runs.job_name
            AND scheduler_jobs.paused = false
        )
      RETURNING attempt
    `;
    if (!claimed) return false;

    const controller = new AbortController();
    let timedOut = false;
    const heartbeat = setInterval(() => {
      void sql`
        UPDATE scheduler_runs SET heartbeat_at = now()
        WHERE run_id = ${run.run_id} AND status = 'running'
      `.catch((error: unknown) => {
        console.error(JSON.stringify({
          event: "job_heartbeat_failed",
          jobName: run.job_name,
          runId: run.run_id,
          message: String(error),
        }));
      });
    }, 30_000);
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error("Job timed out"));
    }, job.timeoutMs);

    try {
      const result = await job.run({
        runId: run.run_id,
        attempt: claimed.attempt,
        inputVersion: run.input_version,
        signal: controller.signal,
        observations: {
          readCounts: readObservationCounts,
          appendPendingBatch: appendPendingObservationBatch,
        },
      });
      if (timedOut) throw Object.assign(new Error("Job timed out"), { category: "timeout" });
      await sql`
        UPDATE scheduler_runs
        SET status = 'succeeded', completed_at = now(), heartbeat_at = NULL,
            batch_ids = ${sql.json(result?.batchIds ?? [])},
            result_summary = ${sql.json(result?.resultSummary ?? {})}
        WHERE run_id = ${run.run_id}
      `;
    } catch (error) {
      const category = timedOut
        ? "timeout"
        : typeof error === "object" && error !== null && "category" in error && typeof error.category === "string"
          ? error.category
          : "job_failed";
      const message = String(error instanceof Error ? error.message : error).slice(0, 1_000);
      const shouldRetry = !timedOut && claimed.attempt < 3;
      if (shouldRetry) {
        const delaySeconds = Math.min(300, 30 * 2 ** (claimed.attempt - 1));
        await sql`
          UPDATE scheduler_runs
          SET status = 'queued', completed_at = NULL, heartbeat_at = NULL,
              available_at = now() + (${delaySeconds} * interval '1 second'),
              error_category = ${category}, error_message = ${message}
          WHERE run_id = ${run.run_id}
        `;
      } else {
        await sql`
          UPDATE scheduler_runs
          SET status = 'failed', completed_at = now(), heartbeat_at = NULL,
              error_category = ${category}, error_message = ${message}
          WHERE run_id = ${run.run_id}
        `;
      }
      console.error(JSON.stringify({ event: shouldRetry ? "job_retry_scheduled" : "job_failed", jobName: run.job_name, runId: run.run_id, category, message }));
    } finally {
      clearTimeout(timeout);
      clearInterval(heartbeat);
    }
    return true;
  } finally {
    try {
      if (acquiredLock) {
        await connection`SELECT pg_advisory_unlock(hashtextextended(${run.job_name}, 0))`;
      }
    } finally {
      connection.release();
    }
  }
}

async function processQueuedRuns(): Promise<void> {
  for (const run of await readQueuedRuns()) {
    await runOne(run);
  }
}

async function tick(): Promise<void> {
  if (tickInProgress) return;
  tickInProgress = true;
  try {
    await ensureRegisteredJobs();
    await requeueAbandonedRuns();
    await enqueueDueJobs();
    await processQueuedRuns();
  } finally {
    tickInProgress = false;
  }
}

async function main(): Promise<void> {
  console.info(JSON.stringify({ event: "jobs_worker_started", jobs: jobs.map(({ name }) => name) }));
  await tick();
  const interval = setInterval(() => {
    void tick().catch((error: unknown) => {
      console.error(JSON.stringify({ event: "jobs_tick_failed", message: String(error) }));
    });
  }, pollIntervalMs);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, async () => {
      clearInterval(interval);
      await sql.end({ timeout: 5 });
      process.exit(0);
    });
  }
}

void main().catch(async (error: unknown) => {
  console.error(JSON.stringify({ event: "jobs_start_failed", message: String(error) }));
  await sql.end({ timeout: 5 });
  process.exitCode = 1;
});
