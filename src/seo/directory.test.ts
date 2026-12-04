import { afterEach, describe, expect, it, vi } from "vitest";
import sitemap from "~/app/sitemap";
import { buildDirectorySiteMetadata } from "./directory";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllEnvs());
describe("published directory discovery", () => {
  it("includes published site details only for publicly discoverable locales", async () => {
    vi.stubEnv("SITE_URL", "https://directory.example");
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain("https://directory.example/zh-cn/sites/groq");
    expect(urls).not.toContain("https://directory.example/en/sites/groq");
    expect(urls.filter((url) => url.includes("/sites/"))).toHaveLength(8);
    const metadata = buildDirectorySiteMetadata("en", {
      slug: "groq",
      name: "Groq",
      summary: "Public inference API",
    });
    expect(metadata.alternates?.canonical).toBe("/en/sites/groq");
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});
