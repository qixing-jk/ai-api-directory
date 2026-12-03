import { describe, expect, it } from "vitest";
import { directoryFeatureFlagsDtoSchema } from "./feature-flags";
import { resolveDirectoryCapabilities } from "~/domain/directory/feature-flags";

const updatedAt = "2026-12-01T12:00:00.000Z";
const now = new Date("2026-12-01T12:01:00.000Z");
const enabledFlags = {
  schemaVersion: "1",
  updatedAt,
  ttlSeconds: 300,
  directoryImportEnabled: true,
  directoryWebBridgeEnabled: false,
  observationContributionEnabled: true,
  minExtensionVersion: "3.10.0",
  notice: null,
};
const disabled = {
  directoryImportEnabled: false,
  directoryWebBridgeEnabled: false,
  observationContributionEnabled: false,
};

describe("directory feature flags consumer contract", () => {
  it("accepts versioned flags and resolves each independently for a supported extension", () => {
    expect(directoryFeatureFlagsDtoSchema.parse(enabledFlags)).toEqual(
      enabledFlags,
    );
    expect(
      resolveDirectoryCapabilities(enabledFlags, {
        now,
        extensionVersion: "3.10.0",
      }),
    ).toEqual({
      directoryImportEnabled: true,
      directoryWebBridgeEnabled: false,
      observationContributionEnabled: true,
    });
  });

  it.each([
    undefined,
    null,
    {},
    { ...enabledFlags, schemaVersion: "2" },
    { ...enabledFlags, directoryImportEnabled: "true" },
  ])("fails closed for missing or invalid remote flags", (payload) => {
    expect(
      resolveDirectoryCapabilities(payload, {
        now,
        extensionVersion: "3.10.0",
      }),
    ).toEqual(disabled);
  });

  it.each([
    "2026-12-01T12:05:00.000Z",
    "2026-12-01T13:00:00.000Z",
    "2026-12-01T11:59:59.000Z",
    "invalid",
  ])(
    "fails closed for expired flags, future timestamps or an invalid clock: %s",
    (time) => {
      expect(
        resolveDirectoryCapabilities(enabledFlags, {
          now: new Date(time),
          extensionVersion: "3.10.0",
        }),
      ).toEqual(disabled);
    },
  );

  it.each([undefined, "3.9.9", "3.10.0-beta", "garbage", "3.10.65536"])(
    "fails closed for an old or unknown client version: %s",
    (extensionVersion) => {
      expect(
        resolveDirectoryCapabilities(enabledFlags, { now, extensionVersion }),
      ).toEqual(disabled);
    },
  );

  it.each(["3.10.0.1", "3.11.0", "4.0.0"])(
    "compares version parts numerically: %s",
    (extensionVersion) => {
      expect(
        resolveDirectoryCapabilities(enabledFlags, { now, extensionVersion })
          .directoryImportEnabled,
      ).toBe(true);
    },
  );

  it("supports an explicit lack of version floor but still requires a known client", () => {
    const flags = { ...enabledFlags, minExtensionVersion: null };
    expect(
      resolveDirectoryCapabilities(flags, { now, extensionVersion: "1.0.0" })
        .directoryImportEnabled,
    ).toBe(true);
    expect(resolveDirectoryCapabilities(flags, { now })).toEqual(disabled);
  });

  it.each([
    { ttlSeconds: 0 },
    { ttlSeconds: 3601 },
    { ttlSeconds: 1.5 },
    { minExtensionVersion: "latest" },
    { notice: "" },
    { notice: "x".repeat(501) },
    { updatedAt: "yesterday" },
    { token: "secret" },
  ])("rejects invalid remote configuration: %j", (override) => {
    expect(
      directoryFeatureFlagsDtoSchema.safeParse({ ...enabledFlags, ...override })
        .success,
    ).toBe(false);
  });
  it.each(Object.keys(enabledFlags))(
    "requires the remote %s field",
    (field) => {
      const incomplete: Record<string, unknown> = { ...enabledFlags };
      delete incomplete[field];
      expect(
        resolveDirectoryCapabilities(incomplete, {
          now,
          extensionVersion: "3.10.0",
        }),
      ).toEqual(disabled);
    },
  );
});
