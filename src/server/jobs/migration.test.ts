// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

const clients: PGlite[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
});

describe("scheduler persistence migration", () => {
  it("stores queued run history and enforces per-job idempotency", async () => {
    const client = new PGlite();
    clients.push(client);
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });

    await client.query("INSERT INTO scheduler_jobs (job_name, input_version) VALUES ('pricing-refresh', 'test-v1')");
    const inserted = await client.query(
      "INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for) VALUES ('pricing-refresh', 'manual:once', 'queued', now()) RETURNING run_id",
    );
    const replay = await client.query(
      "INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for) VALUES ('pricing-refresh', 'manual:once', 'queued', now()) ON CONFLICT (job_name, idempotency_key) DO NOTHING RETURNING run_id",
    );
    expect(inserted.rows).toHaveLength(1);
    expect(replay.rows).toHaveLength(0);
    const runId = (inserted.rows[0] as { run_id: string }).run_id;
    await client.query(
      "UPDATE scheduler_runs SET result_summary = '{\"siteCount\": 19}'::jsonb WHERE run_id = $1",
      [runId],
    );
    const result = await client.query("SELECT result_summary FROM scheduler_runs WHERE run_id = $1", [runId]);
    expect((result.rows[0] as { result_summary: unknown }).result_summary).toEqual({ siteCount: 19 });
    await expect(client.query(
      "INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for) VALUES ('pricing-refresh', 'invalid', 'publishing', now())",
    )).rejects.toThrow();
  });
});
