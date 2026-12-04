import postgres from "postgres";
import { getRegisteredJobs } from "../src/jobs/registry.mjs";
import "../src/jobs/tasks.mjs";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required by the jobs worker");

const jobs = new Map(getRegisteredJobs().map((job) => [job.name, job]));
const sql = postgres(connectionString, { max: 2, prepare: false });
const pollIntervalMs = Number(process.env.JOBS_POLL_INTERVAL_MS ?? 15_000);

async function ensureRegisteredJobs() {
  for (const job of jobs.values()) {
    await sql`INSERT INTO scheduler_jobs (job_name) VALUES (${job.name}) ON CONFLICT (job_name) DO NOTHING`;
  }
}

async function enqueueDueJobs() {
  const now = Date.now();
  for (const job of jobs.values()) {
    const plannedAt = Math.floor(now / job.intervalMs) * job.intervalMs;
    const idempotencyKey = `schedule:${plannedAt}`;
    await sql`
      INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for, input_version)
      SELECT ${job.name}, ${idempotencyKey}, 'queued', to_timestamp(${plannedAt} / 1000.0), ${job.inputVersion ?? null}
      WHERE EXISTS (
        SELECT 1 FROM scheduler_jobs
        WHERE job_name = ${job.name} AND paused = false
      )
      ON CONFLICT (job_name, idempotency_key) DO NOTHING
    `;
  }
}

async function processQueuedRuns() {
  for (;;) {
    const [run] = await sql`
      SELECT run_id, job_name, attempt, input_version
      FROM scheduler_runs
      WHERE status = 'queued'
        AND EXISTS (
          SELECT 1 FROM scheduler_jobs
          WHERE scheduler_jobs.job_name = scheduler_runs.job_name
            AND scheduler_jobs.paused = false
        )
      ORDER BY created_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    if (!run) return;

    const job = jobs.get(run.job_name);
    if (!job) {
      await sql`UPDATE scheduler_runs SET status = 'failed', completed_at = now(), error_category = 'job_unregistered' WHERE run_id = ${run.run_id}`;
      continue;
    }
    const [lock] = await sql`SELECT pg_try_advisory_lock(hashtext(${run.job_name})) AS acquired`;
    if (!lock.acquired) return;

    await sql`
      UPDATE scheduler_runs
      SET status = 'running', started_at = now(), completed_at = NULL, attempt = attempt + 1,
          error_category = NULL, error_message = NULL
      WHERE run_id = ${run.run_id} AND status = 'queued'
    `;
    const timeoutMs = job.timeoutMs ?? 15 * 60_000;
    let timeout;
    try {
      const result = await Promise.race([
        job.run({ runId: run.run_id, attempt: run.attempt + 1, inputVersion: run.input_version }),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(Object.assign(new Error("Job timed out"), { category: "timeout" })), timeoutMs);
        }),
      ]);
      const batchIds = Array.isArray(result?.batchIds) ? result.batchIds : [];
      await sql`
        UPDATE scheduler_runs
        SET status = 'succeeded', completed_at = now(), batch_ids = ${sql.json(batchIds)}
        WHERE run_id = ${run.run_id}
      `;
    } catch (error) {
      const category = typeof error?.category === "string" ? error.category : "job_failed";
      const message = String(error?.message ?? "Job failed").slice(0, 1000);
      await sql`
        UPDATE scheduler_runs
        SET status = 'failed', completed_at = now(), error_category = ${category}, error_message = ${message}
        WHERE run_id = ${run.run_id}
      `;
      console.error(JSON.stringify({ event: "job_failed", jobName: run.job_name, runId: run.run_id, category, message }));
    } finally {
      clearTimeout(timeout);
      await sql`SELECT pg_advisory_unlock(hashtext(${run.job_name}))`;
    }
  }
}

async function tick() {
  await ensureRegisteredJobs();
  await enqueueDueJobs();
  await processQueuedRuns();
}

await sql`UPDATE scheduler_runs SET status = 'queued', started_at = NULL WHERE status = 'running'`;
console.info(JSON.stringify({ event: "jobs_worker_started", jobs: [...jobs.keys()] }));
await tick();
setInterval(() => {
  void tick().catch((error) => console.error(JSON.stringify({ event: "jobs_tick_failed", message: String(error?.message ?? error) })));
}, pollIntervalMs);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    await sql.end({ timeout: 5 });
    process.exit(0);
  });
}
