import { beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  store: {
    readPublishedDirectory: vi.fn(async () => [{ slug: "example" }]),
    readPublishedPriceHistory: vi.fn(async () => [{ siteSlug: "example" }]),
    backfillPublishedPriceHistory: vi.fn(async () => ({ records: 1 })),
    rollbackPublishedPriceHistoryBackfill: vi.fn(async () => true),
  },
  createLocal: vi.fn(),
  createPostgres: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("~/db/client", () => ({ createDatabaseClient: vi.fn(() => ({ db: {} })) }));
vi.mock("./local-store", () => ({ createLocalObservationStore: fixtures.createLocal }));
vi.mock("./postgres-store", () => ({ createPostgresObservationStore: fixtures.createPostgres }));

describe("runtime observation store selection", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("OBSERVATION_STORE", "local");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("OBSERVATION_LOCAL_DIR", "");
    fixtures.createLocal.mockReset().mockReturnValue(fixtures.store);
    fixtures.createPostgres.mockReset();
    Object.values(fixtures.store).forEach((method) => method.mockClear());
  });

  it("reuses one local store and delegates the publication operations", async () => {
    const runtime = await import("./runtime-store");
    expect(runtime.observationStore()).toBe(runtime.observationStore());
    expect(fixtures.createLocal).toHaveBeenCalledOnce();
    expect(await runtime.readPublishedObservationDirectory()).toEqual([{ slug: "example" }]);
    expect(await runtime.readPublishedObservationPriceHistory()).toEqual([{ siteSlug: "example" }]);
    expect(await runtime.backfillPublishedPriceHistory()).toEqual({ records: 1 });
    expect(await runtime.rollbackPublishedPriceHistoryBackfill()).toBe(true);
    expect(fixtures.store.readPublishedDirectory).toHaveBeenCalledOnce();
    expect(fixtures.store.readPublishedPriceHistory).toHaveBeenCalledOnce();
  });

  it("avoids activating an implicit observation store in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OBSERVATION_STORE", "auto");
    const runtime = await import("./runtime-store");
    expect(await runtime.readPublishedObservationDirectory()).toEqual([]);
    expect(await runtime.readPublishedObservationPriceHistory()).toEqual([]);
    expect(fixtures.createLocal).not.toHaveBeenCalled();
  });

  it("rejects invalid modes and local storage with a configured database", async () => {
    const runtime = await import("./runtime-store");
    vi.stubEnv("OBSERVATION_STORE", "remote");
    expect(() => runtime.observationStore()).toThrow("Invalid observation store mode");
    vi.stubEnv("OBSERVATION_STORE", "local");
    vi.stubEnv("DATABASE_URL", "postgres://example");
    expect(() => runtime.observationStore()).toThrow("Local mode conflicts with DATABASE_URL");
  });
});
