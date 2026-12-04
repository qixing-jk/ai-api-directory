import { authenticateAdmin } from "~/server/admin/auth";
import { adminJson } from "~/server/admin/http";
import { getRegisteredJobs } from "~/jobs/registry";
import "~/jobs/tasks";
import {
  enqueueJobRun,
  listJobRuns,
  pauseJob,
  readRegisteredJobNames,
} from "~/server/jobs/store";

export async function GET(request: Request): Promise<Response> {
  const admin = authenticateAdmin(request.headers);
  if (!admin.ok) return adminJson({ error: "admin_access_denied" }, admin.status);
  try {
    const registeredNames = new Set(getRegisteredJobs().map(({ name }) => name));
    const [jobs, runs] = await Promise.all([readRegisteredJobNames(), listJobRuns()]);
    return adminJson({ jobs: jobs.filter(({ name }) => registeredNames.has(name)), runs });
  } catch {
    return adminJson({ error: "scheduler_storage_unavailable" }, 503);
  }
}

export async function POST(request: Request): Promise<Response> {
  const admin = authenticateAdmin(request.headers);
  if (!admin.ok) return adminJson({ error: "admin_access_denied" }, admin.status);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return adminJson({ error: "scheduler_json_required" }, 415);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return adminJson({ error: "invalid_scheduler_request" }, 400);
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return adminJson({ error: "invalid_scheduler_request" }, 400);
  }
  const command = input as Record<string, unknown>;
  if (typeof command.jobName !== "string" || !/^[a-z][a-z0-9-]{1,63}$/.test(command.jobName)) {
    return adminJson({ error: "invalid_scheduler_request" }, 400);
  }

  try {
    if (!getRegisteredJobs().some(({ name }) => name === command.jobName)) {
      return adminJson({ error: "scheduler_job_not_found" }, 404);
    }
    if (command.action === "trigger" && typeof command.idempotencyKey === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(command.idempotencyKey)) {
      const result = await enqueueJobRun(command.jobName, `manual:${command.idempotencyKey}`);
      if (result.status === "not_found") return adminJson({ error: "scheduler_job_not_found" }, 404);
      const statusCode = result.status === "queued" || result.status === "running" ? 202 : 200;
      return adminJson(result, statusCode);
    }
    if (command.action === "pause" || command.action === "resume") {
      const result = await pauseJob(command.jobName, command.action === "pause");
      if (!result) return adminJson({ error: "scheduler_job_not_found" }, 404);
      return adminJson(result);
    }
    return adminJson({ error: "invalid_scheduler_request" }, 400);
  } catch {
    return adminJson({ error: "scheduler_storage_unavailable" }, 503);
  }
}
