import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

const appImage = process.env.APP_IMAGE || "ghcr.io/qixing-jk/ai-api-directory";
const appTag = process.env.APP_TAG || "docker-test";
const siteUrl = process.env.SITE_URL || "https://apidir.qixing1217.top";
const environment = {
  ...process.env,
  APP_IMAGE: appImage,
  APP_TAG: appTag,
  SITE_URL: siteUrl,
  SITE_DOMAIN: new URL(siteUrl).hostname,
  POSTGRES_DB: "directory",
  POSTGRES_USER: "directory",
  POSTGRES_PASSWORD: "docker-test-password",
  ADMIN_REVIEW_TOKEN: "",
  DIRECTORY_FEATURE_FLAGS: "",
  DIRECTORY_KILL_SWITCH: "false",
};

function docker(args) {
  return execFileSync("docker", args, {
    encoding: "utf8",
    env: environment,
    timeout: 240_000,
    maxBuffer: 8 * 1024 * 1024,
  }).trim();
}

for (const file of ["compose.yaml", "deploy/compose.vps-1panel.yaml"]) {
  test(`${file} pulls a matching image pair and gates startup on migrations`, () => {
    const config = JSON.parse(docker(["compose", "-f", file, "config", "--format", "json"]));
    assert.equal(config.services.app.image, `${appImage}:${appTag}`);
    assert.equal(config.services.migrate.image, `${appImage}-migrate:${appTag}`);
    for (const service of [config.services.app, config.services.migrate]) {
      assert.equal(service.build, undefined);
      assert.equal(service.pull_policy, "always");
    }
    assert.equal(config.services.app.depends_on.migrate.condition, "service_completed_successfully");
    assert.notEqual(config.services.app.healthcheck?.disable, true);
    assert.equal(config.services.migrate.depends_on.postgres.condition, "service_healthy");
    if (file.includes("1panel")) {
      assert.equal(config.services.jobs.image, `${appImage}:${appTag}`);
      assert.deepEqual(config.services.jobs.command, ["node", ".next/jobs/jobs/worker.js"]);
      assert.equal(config.services.jobs.depends_on.migrate.condition, "service_completed_successfully");
      assert.deepEqual(config.services.jobs.healthcheck.test, ["CMD", "node", "-e", "process.kill(1, 0)"]);
      assert.deepEqual(config.services.app.ports.map(({ host_ip, published }) => ({ host_ip, published })), [
        { host_ip: "127.0.0.1", published: "3210" },
      ]);
      assert.equal(config.services.caddy, undefined);
    }
    if (file === "compose.yaml") {
      assert.equal(config.services.jobs.image, `${appImage}:${appTag}`);
      assert.deepEqual(config.services.jobs.command, ["node", ".next/jobs/jobs/worker.js"]);
      assert.equal(config.services.jobs.depends_on.migrate.condition, "service_completed_successfully");
      assert.deepEqual(config.services.jobs.healthcheck.test, ["CMD", "node", "-e", "process.kill(1, 0)"]);
    }
  });
}

test("Docker image pair migrates Postgres and serves the production app", { timeout: 300_000 }, async () => {
  const project = `apidir-test-${process.pid}-${Date.now()}`;
  const compose = (...args) => docker(["compose", "-p", project, "-f", "compose.yaml", ...args]);

  // Fail before creating any resources if the caller has not built both images.
  docker(["image", "inspect", `${appImage}:${appTag}`, `${appImage}-migrate:${appTag}`]);

  try {
    compose("up", "--pull", "missing", "-d", "--wait", "--wait-timeout", "180", "app", "jobs");
    const migrationId = compose("ps", "--all", "--quiet", "migrate");
    const migrationState = JSON.parse(docker(["inspect", "--format", "{{json .State}}", migrationId]));
    assert.equal(migrationState.Status, "exited");
    assert.equal(migrationState.ExitCode, 0);

    const migrationCount = compose("exec", "-T", "postgres", "psql", "-U", "directory", "-d", "directory",
      "-Atc", "SELECT count(*) FROM drizzle.__drizzle_migrations");
    assert.ok(Number(migrationCount) > 0);

    const deadline = Date.now() + 60_000;
    let scheduledRunStatus = "";
    while (Date.now() < deadline && scheduledRunStatus !== "succeeded|true") {
      scheduledRunStatus = compose(
        "exec", "-T", "postgres", "psql", "-U", "directory", "-d", "directory", "-Atc",
        "SELECT r.status || '|' || (r.result_summary <> '{}'::jsonb)::text FROM scheduler_runs r JOIN scheduler_jobs j USING (job_name) WHERE j.job_name = 'observation-store-health' ORDER BY r.created_at DESC LIMIT 1",
      );
      if (scheduledRunStatus !== "succeeded|true") await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
    assert.equal(scheduledRunStatus, "succeeded|true", "the registered scheduler task should complete and persist its result");

    compose("exec", "-T", "app", "node", "--input-type=module", "-e", String.raw`
      import assert from "node:assert/strict";
      const base = "http://127.0.0.1:3000";
      const directory = await fetch(base + "/api/directory");
      assert.equal(directory.status, 200);
      assert.ok(await directory.json());
      for (const locale of ["en", "zh-cn"]) {
        const page = await fetch(base + "/" + locale);
        assert.equal(page.status, 200);
        const html = await page.text();
        assert.ok(html.includes('href="' + process.env.SITE_URL + '/' + locale + '"'));
        const asset = html.match(/(?:src|href)="([^\"]*\/_next\/static\/[^\"]+)"/);
        assert.ok(asset, "production page links to a static asset");
        assert.equal((await fetch(new URL(asset[1].replaceAll("&amp;", "&"), base))).status, 200);
      }
    `);
  } catch (error) {
    console.error(compose("logs", "--no-color", "--tail", "100", "app", "jobs", "migrate", "postgres"));
    throw error;
  } finally {
    compose("down", "--volumes", "--remove-orphans");
  }
});
