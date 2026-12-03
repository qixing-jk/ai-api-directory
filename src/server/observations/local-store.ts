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
  ObservationBatchNotFoundError,
  resolveObservationReview,
  type ObservationReview,
} from "~/domain/observation/review";
import { mapDirectoryProjectionPayload } from "~/server/db/mappers/public-projection";
import {
  emptyDirectoryProjection,
  rebuildDirectoryProjection,
  resolvePublishedBatchSiteSlugAliases,
  resolvePublishedSiteSlugAliases,
  type DirectoryProjectionSnapshot,
} from "./publication";
import { appendPublishedPriceHistory, applyPriceHistoryBackfill, emptyPriceHistoryProjection, rollbackPriceHistoryBackfill, type PriceHistoryProjection } from "./price-history";
import {
  createObservationCandidateAppender,
  createObservationCandidateWriteSource,
  type ObservationCandidateEntry,
} from "~/server/db/repositories/observation-candidates";
import {
  candidateCount,
  ObservationBatchConflictError,
  prepareObservationBatch,
  type ObservationBatchRecord,
  type ObservationStore,
} from "./store";

type StoredBatch = Omit<ObservationBatchRecord, "review"> & {
  contentHash: string;
};

async function listFiles(directory: string): Promise<string[]> {
  try {
    return await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return [];
  }
}

async function readJsonFile<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, "utf8"));
}

function isMissingFile(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

async function writeNewJson(
  directory: string,
  file: string,
  value: unknown,
): Promise<boolean> {
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(value), {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
    try {
      // Link the complete file atomically without replacing a concurrent winner.
      await link(temporary, join(directory, file));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      return false;
    }
  } finally {
    await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
      if (!isMissingFile(error)) throw error;
    });
  }
}

type ReviewEvent = {
  batchId: string;
  review?: ObservationReview | null;
  projection?: DirectoryProjectionSnapshot;
  priceHistory?: PriceHistoryProjection;
};

async function readReviewHistory(directory: string) {
  const reviews = new Map<string, ObservationReview>();
  let projection = emptyDirectoryProjection;
  // Revision numbers are gap-free. Readers can stop at the first missing file.
  for (let version = 1; ; version++) {
    try {
      const event = await readJsonFile<ReviewEvent>(
        join(directory, `${version}.json`),
      );
      if (event.review) reviews.set(event.batchId, event.review);
      if (event.projection) projection = event.projection;
    } catch (error) {
      if (!isMissingFile(error)) throw error;
      return { version, reviews, projection };
    }
  }
}

export function createLocalObservationStore(
  directory: string,
): ObservationStore {
  const reviewDirectory = join(directory, "reviews");
  let batchesCache: Promise<ObservationBatchRecord[]> | undefined;

  function invalidateBatchesCache() {
    batchesCache = undefined;
  }

  async function readBatches() {
    const batches = (await listFiles(directory)).filter((name) =>
      name.endsWith(".json"),
    );
    const { reviews } = await readReviewHistory(reviewDirectory);
    return Promise.all(
      batches.map(async (name) => {
        const { metadata, summary, entries } =
          await readJsonFile<StoredBatch>(join(directory, name));
        return {
          metadata,
          summary,
          entries,
          review: reviews.get(metadata.batchId) ?? null,
        };
      }),
    );
  }

  return {
    async appendBatch(batch, options) {
      const { metadata, contentHash, legacyContentHash, plan } =
        prepareObservationBatch(batch, options);
      const entries: ObservationCandidateEntry[] = [];
      const source = createObservationCandidateWriteSource(async (entry) => {
        entries.push(entry);
        return { id: String(entries.length) };
      });
      const summary =
        await createObservationCandidateAppender(source).appendDryRunPlan(plan);
      const file = `${metadata.batchId}.json`;
      if (
        await writeNewJson(directory, file, {
          metadata,
          contentHash,
          entries,
          summary,
        })
      ) {
        invalidateBatchesCache();
        return { status: "accepted", storage: "local_development", summary };
      }
      const previous = await readJsonFile<StoredBatch>(join(directory, file));
      if (
        previous.contentHash !== contentHash &&
        previous.contentHash !== legacyContentHash
      )
        throw new ObservationBatchConflictError();
      return {
        status: "duplicate",
        storage: "local_development",
        summary: previous.summary,
      };
    },
    async readCounts() {
      const files = await listFiles(directory);
      let batches = 0;
      let candidates = 0;
      let evidenceRecords = 0;
      for (const file of files.filter((name) => name.endsWith(".json"))) {
        const record = await readJsonFile<StoredBatch>(join(directory, file));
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
    async listBatches() {
      batchesCache ??= readBatches().catch((error) => {
        batchesCache = undefined;
        throw error;
      });
      return batchesCache;
    },
    async decide(command) {
      let batch: StoredBatch;
      try {
        batch = await readJsonFile<StoredBatch>(
          join(directory, `${command.batchId}.json`),
        );
      } catch (error) {
        if (isMissingFile(error)) throw new ObservationBatchNotFoundError();
        throw error;
      }
      while (true) {
        const { version, reviews, projection } =
          await readReviewHistory(reviewDirectory);
        const { batchId } = batch.metadata;
        const previous = reviews.get(batchId) ?? null;
        const review = resolveObservationReview(previous, command);
        if (review === previous) return review;
        const event: ReviewEvent = { batchId, review };
        if (review.publication && !previous?.publication) {
          event.projection = rebuildDirectoryProjection(
            batchId,
            batch.entries,
            projection,
            review.publication.publishedAt,
          );
          event.priceHistory = appendPublishedPriceHistory(
            batch.entries,
            event.projection.records,
            await readPriceHistoryProjection(),
            resolvePublishedSiteSlugAliases(batch.entries, projection.records, event.projection.records),
          );
        }
        if (await writeNewJson(reviewDirectory, `${version}.json`, event)) {
          invalidateBatchesCache();
          return review;
        }
      }
    },
    async readPublishedDirectory() {
      const { projection } = await readReviewHistory(reviewDirectory);
      return mapDirectoryProjectionPayload({ records: projection.records })
        .records;
    },
    async readPublishedPriceHistory() {
      return (await readPriceHistoryProjection()).records;
    },
    async backfillPublishedPriceHistory() {
      while (true) {
        const { version, projection: directoryProjection } = await readReviewHistory(reviewDirectory);
        const batches = await readBatches();
        const current = await readPriceHistoryProjection();
        const result = applyPriceHistoryBackfill(resolvePublishedBatchSiteSlugAliases(batches), directoryProjection.records, current, new Date().toISOString());
        if (current.backfill) return result.report;
        const event: ReviewEvent = { batchId: "price-history-backfill", review: null, priceHistory: result.projection };
        if (await writeNewJson(reviewDirectory, `${version}.json`, event)) return result.report;
      }
    },
    async rollbackPublishedPriceHistoryBackfill() {
      while (true) {
        const { version, projection: directoryProjection } = await readReviewHistory(reviewDirectory);
        const batches = await readBatches();
        const current = await readPriceHistoryProjection();
        if (!current.backfill) return false;
        const restored = rollbackPriceHistoryBackfill(resolvePublishedBatchSiteSlugAliases(batches), directoryProjection.records, current);
        const event: ReviewEvent = { batchId: "price-history-backfill-rollback", review: null, priceHistory: restored };
        if (await writeNewJson(reviewDirectory, `${version}.json`, event)) return true;
      }
    },
  };

  async function readPriceHistoryProjection() {
    const files = (await listFiles(reviewDirectory))
      .filter((name) => /^\d+\.json$/.test(name))
      .sort((left, right) => Number(left.slice(0, -5)) - Number(right.slice(0, -5)));
    let projection = emptyPriceHistoryProjection;
    for (const file of files) {
      const event = await readJsonFile<ReviewEvent>(join(reviewDirectory, file));
      if (event.priceHistory) projection = event.priceHistory;
    }
    return projection;
  }
}
