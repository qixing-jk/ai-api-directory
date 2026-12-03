import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSitemapEntries,
  getPublicDiscoverySitemapRecords,
  getRobotsAllowedPaths,
} from "./sitemap";
import { getDirectorySitemapRecords } from "./directory";
import { getModelSitemapRecords } from "./models";

describe("sitemap helpers", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined);
    vi.stubEnv("SITE_URL", undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("excludes unpublished and noindex records", () => {
    const entries = buildSitemapEntries([
      { path: "/zh-cn", published: true, indexable: true },
      { path: "/en", published: false, indexable: true },
      { path: "/admin", published: true, indexable: false },
    ]);

    expect(entries).toEqual([
      {
        url: "http://localhost:3000/zh-cn",
      },
    ]);
  });

  it("derives public sitemap records and robots allow paths from the locale registry", () => {
    expect(getPublicDiscoverySitemapRecords()).toEqual([
      { path: "/", published: true, indexable: true },
      { path: "/zh-cn", published: true, indexable: true },
    ]);
    expect(getRobotsAllowedPaths()).toEqual(["/", "/zh-cn"]);
  });

  it("passes through lastModified for indexable published records", () => {
    const lastModified = new Date("2026-05-24T00:00:00.000Z");

    expect(
      buildSitemapEntries([
        {
          path: "/zh-cn/directory",
          published: true,
          indexable: true,
          lastModified,
        },
      ]),
    ).toEqual([
      {
        url: "http://localhost:3000/zh-cn/directory",
        lastModified,
      },
    ]);
  });

  it("keeps sitemap detail records to published canonical site and model slugs", () => {
    expect(getDirectorySitemapRecords([
      { slug: "openai", updatedAt: "2026-12-01T00:00:00.000Z" },
      { slug: "not published", updatedAt: "2026-12-01T00:00:00.000Z" },
    ]).map(({ path }) => path)).toEqual(["/zh-cn/sites/openai"]);

    expect(getModelSitemapRecords(["gpt-4-1-mini", "gpt-4-1-mini", "rejected model"])
      .map(({ path }) => path)).toEqual([
      "/zh-cn/models",
      "/zh-cn/models/gpt-4-1-mini",
    ]);
  });
});
