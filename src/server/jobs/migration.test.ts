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

    await client.query("INSERT INTO scheduler_jobs (job_name) VALUES ('pricing-refresh')");
    const inserted = await client.query(
      "INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for) VALUES ('pricing-refresh', 'manual:once', 'queued', now()) RETURNING run_id",
    );
    const replay = await client.query(
      "INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for) VALUES ('pricing-refresh', 'manual:once', 'queued', now()) ON CONFLICT (job_name, idempotency_key) DO NOTHING RETURNING run_id",
    );
    expect(inserted.rows).toHaveLength(1);
    expect(replay.rows).toHaveLength(0);
    await expect(client.query(
      "INSERT INTO scheduler_runs (job_name, idempotency_key, status, planned_for) VALUES ('pricing-refresh', 'invalid', 'publishing', now())",
    )).rejects.toThrow();
  });
});
