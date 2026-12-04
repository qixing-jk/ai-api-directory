const registeredJobs = new Map();

export function registerJob(definition) {
  if (!/^[a-z][a-z0-9-]{1,63}$/.test(definition.name)) {
    throw new Error(`Invalid scheduler job name: ${definition.name}`);
  }
  if (!Number.isSafeInteger(definition.intervalMs) || definition.intervalMs < 60_000) {
    throw new Error(`Invalid interval for scheduler job ${definition.name}`);
  }
  if (registeredJobs.has(definition.name)) {
    throw new Error(`Duplicate scheduler job registration: ${definition.name}`);
  }
  if (typeof definition.run !== "function") {
    throw new Error(`Scheduler job ${definition.name} must provide a run function`);
  }
  registeredJobs.set(definition.name, Object.freeze({ ...definition }));
}

export function getRegisteredJobs() {
  return [...registeredJobs.values()];
}
