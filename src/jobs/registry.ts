export type JsonValue = string | number | boolean | null | { readonly [key: string]: JsonValue } | readonly JsonValue[];

export type JobResult = {
  readonly batchIds?: readonly string[];
  readonly resultSummary?: JsonValue;
};

export type JobContext = {
  readonly observations: {
    readCounts(): Promise<import("~/server/observations/store").ObservationCounts>;
    appendPendingBatch(batch: import("~/contracts/import/observation").ObservationBatchInput): Promise<import("~/server/observations/store").ObservationReceipt>;
  };
};

export type RegisteredJob = {
  readonly name: string;
  readonly intervalMs: number;
  readonly inputVersion: string;
  readonly timeoutMs: number;
  readonly run: (input: {
    runId: string;
    attempt: number;
    inputVersion: string;
    signal: AbortSignal;
  } & JobContext) => Promise<JobResult | void>;
};

const jobs = new Map<string, RegisteredJob>();

export function registerJob(job: RegisteredJob): void {
  if (!/^[a-z][a-z0-9-]{1,63}$/.test(job.name)) {
    throw new Error(`Invalid scheduler job name: ${job.name}`);
  }
  if (!Number.isSafeInteger(job.intervalMs) || job.intervalMs < 60_000) {
    throw new Error(`Invalid interval for scheduler job ${job.name}`);
  }
  if (!Number.isSafeInteger(job.timeoutMs) || job.timeoutMs < 1_000 || job.timeoutMs > 2_147_483_647) {
    throw new Error(`Invalid timeout for scheduler job ${job.name}`);
  }
  if (jobs.has(job.name)) {
    throw new Error(`Duplicate scheduler job registration: ${job.name}`);
  }
  jobs.set(job.name, Object.freeze(job));
}

export function getRegisteredJobs(): readonly RegisteredJob[] {
  return [...jobs.values()];
}
