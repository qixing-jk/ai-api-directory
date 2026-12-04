// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { directoryFeatureFlagsDtoSchema } from "~/contracts/public/feature-flags";
import { GET } from "./route";

beforeEach(() => {
  vi.stubEnv("DIRECTORY_FEATURE_FLAGS", undefined);
  vi.stubEnv("DIRECTORY_KILL_SWITCH", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("GET /api/directory/flags", () => {
  it("defaults to a fresh, uncached, fully disabled public response without server configuration", async () => {
    vi.stubEnv("DIRECTORY_FEATURE_FLAGS", undefined);
    vi.stubEnv("DIRECTORY_KILL_SWITCH", undefined);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T12:00:00.000Z"));
    const response = await GET();
    expect(response.status).toBe(200);
    expect(directoryFeatureFlagsDtoSchema.parse(await response.json())).toEqual(
      {
        schemaVersion: "1",
        updatedAt: "2026-12-01T12:00:00.000Z",
        ttlSeconds: 300,
        directoryImportEnabled: false,
        directoryWebBridgeEnabled: false,
        observationContributionEnabled: false,
        minExtensionVersion: null,
        notice: null,
      },
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("reads server configuration on each request and preserves independent controls", async () => {
    vi.stubEnv(
      "DIRECTORY_FEATURE_FLAGS",
      JSON.stringify({
        directoryImportEnabled: true,
        observationContributionEnabled: true,
        ttlSeconds: 60,
        minExtensionVersion: "3.10.0",
        notice: "Import is available to supported versions.",
      }),
    );
    const first = directoryFeatureFlagsDtoSchema.parse(
      await (await GET()).json(),
    );
    expect(first).toMatchObject({
      directoryImportEnabled: true,
      directoryWebBridgeEnabled: false,
      observationContributionEnabled: true,
      ttlSeconds: 60,
      minExtensionVersion: "3.10.0",
      notice: "Import is available to supported versions.",
    });
    vi.stubEnv(
      "DIRECTORY_FEATURE_FLAGS",
      JSON.stringify({ directoryWebBridgeEnabled: true }),
    );
    expect(await (await GET()).json()).toMatchObject({
      directoryImportEnabled: false,
      directoryWebBridgeEnabled: true,
      observationContributionEnabled: false,
    });
  });

  it.each(["true", "invalid", "1", ""])(
    "lets the global kill switch override enabled configuration conservatively: %s",
    async (value) => {
      vi.stubEnv(
        "DIRECTORY_FEATURE_FLAGS",
        JSON.stringify({
          directoryImportEnabled: true,
          directoryWebBridgeEnabled: true,
          observationContributionEnabled: true,
        }),
      );
      vi.stubEnv("DIRECTORY_KILL_SWITCH", "false");
      expect((await (await GET()).json()).directoryImportEnabled).toBe(true);
      vi.stubEnv("DIRECTORY_KILL_SWITCH", value);
      expect(await (await GET()).json()).toMatchObject({
        directoryImportEnabled: false,
        directoryWebBridgeEnabled: false,
        observationContributionEnabled: false,
      });
    },
  );

  it.each([
    "not-json",
    "null",
    "[]",
    '{"directoryImportEnabled":"true"}',
    '{"directoryImportEnabled":true,"ttlSeconds":0}',
    '{"directoryImportEnabled":true,"minExtensionVersion":"latest"}',
    '{"directoryImportEnabled":true,"token":"private"}',
    '{"directoryImportEnabled":true,"schemaVersion":"2"}',
  ])(
    "disables all capabilities on invalid configuration without exposing it: %s",
    async (config) => {
      vi.stubEnv("DIRECTORY_FEATURE_FLAGS", config);
      const response = await GET();
      expect(response.status).toBe(200);
      const flags = directoryFeatureFlagsDtoSchema.parse(await response.json());
      expect(flags).toMatchObject({
        directoryImportEnabled: false,
        directoryWebBridgeEnabled: false,
        observationContributionEnabled: false,
        minExtensionVersion: null,
        notice: null,
      });
    },
  );
});
