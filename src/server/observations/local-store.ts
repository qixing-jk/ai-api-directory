import "server-only";
import {
  link,
  mkdir,
  readdir,
  readFile,
  unlink,
  writeFile,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  createObservationCandidateAppender,
  createObservationCandidateWriteSource,
  type ObservationCandidateEntry,
  type ObservationCandidateAppendSummary,
} from "~/server/db/repositories/observation-candidates";
import {
  candidateCount,
  ObservationBatchConflictError,
  prepareObservationBatch,
  type ObservationStore,
} from "./store";

export function createLocalObservationStore(
  directory: string,
): ObservationStore {
  return {
    async appendBatch(batch, options) {
      const { metadata, contentHash, plan } = prepareObservationBatch(
        batch,
        options,
      );
      const entries: ObservationCandidateEntry[] = [];
      const source = createObservationCandidateWriteSource(async (entry) => {
        entries.push(entry);
        return { id: String(entries.length) };
      });
      const summary =
        await createObservationCandidateAppender(source).appendDryRunPlan(plan);
      await mkdir(directory, { recursive: true });
      const destination = join(directory, `${metadata.batchId}.json`);
      const temporary = join(directory, `${randomUUID()}.tmp`);
      try {
        await writeFile(
          temporary,
          JSON.stringify({ metadata, contentHash, entries, summary }),
          { encoding: "utf8", flag: "wx", mode: 0o600 },
        );
        // Linking a complete file atomically publishes it without replacing a retry.
        try {
          await link(temporary, destination);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
          const previous = JSON.parse(await readFile(destination, "utf8"));
          if (previous.contentHash !== contentHash)
            throw new ObservationBatchConflictError();
          return {
            status: "duplicate",
            storage: "local_development",
            summary: previous.summary,
          };
        }
        return { status: "accepted", storage: "local_development", summary };
      } finally {
        await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
        });
      }
    },
    async readCounts() {
      let files: string[];
      try {
        files = await readdir(directory);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        files = [];
      }
      let batches = 0;
      let candidates = 0;
      let evidenceRecords = 0;
      for (const file of files.filter((name) => name.endsWith(".json"))) {
        const record: { summary: ObservationCandidateAppendSummary } =
          JSON.parse(await readFile(join(directory, file), "utf8"));
        batches++;
        candidates += candidateCount(record.summary);
        evidenceRecords += record.summary.evidenceRecords;
      }
      return {
        storage: "local_development",
        batches,
        candidates,
        evidenceRecords,
      };
    },
  };
}
