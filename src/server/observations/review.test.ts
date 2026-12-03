// @vitest-environment node
import { expect, it, vi } from "vitest";
import { readAdminQueueFilters } from "~/contracts/admin/observation-queue";
import { developmentObservationBatch } from "~/contracts/import/fixtures/development";
import { pageObservationReviews } from "./review";
import { observationStore } from "./runtime-store";

vi.mock("server-only", () => ({}));
vi.mock("./runtime-store", () => ({ observationStore: vi.fn() }));

it("reads candidate details only for the requested page when batch metadata determines the order and membership", async () => {
  const { createLocalObservationStore } = await import("./local-store");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const directory = await mkdtemp(join(tmpdir(), "review-page-"));
  try {
    const store = createLocalObservationStore(directory);
    await store.appendBatch(developmentObservationBatch);
    const [record] = await store.listBatches();
    const readDetails = vi.fn(() => record.entries);
    const offPage = {
      ...record,
      metadata: { ...record.metadata, batchId: "94c8577a-1464-4363-a6da-000000000001", generatedAt: "2000-01-01T00:00:00Z" },
      get entries() { return readDetails(); },
    };
    vi.mocked(observationStore).mockReturnValue({ ...store, listBatches: async () => [offPage, record] });
    const filters = readAdminQueueFilters(new URLSearchParams("pageSize=1&kind=site"));
    const page = await pageObservationReviews(filters, [], [], []);
    expect(page.stats.filteredTotal).toBe(2);
    expect(page.batches).toMatchObject([{ generatedAt: record.metadata.generatedAt, zeroSecretCheck: true }]);
    expect(readDetails).not.toHaveBeenCalled();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
