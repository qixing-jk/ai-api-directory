import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { directoryTestIds as ids } from "../src/components/directory/test-ids";
import { shellTestIds } from "../src/components/shell/test-ids";
import { modelTestIds } from "../src/components/models/test-ids";
import { expectAccessible, expectMobileFit } from "./accessibility";
import { writeDirectoryFixture } from "./directory-fixture";

test.use({ timezoneId: "America/Los_Angeles" });
test.describe.configure({ mode: "serial" });

const report = join(process.cwd(), "playwright-report", "phase3-models");
const reviewDirectory = join(
  process.cwd(),
  "playwright-report",
  "phase2-models",
  "observation-store",
  "reviews",
);
test.beforeAll(async () => {
  await writeDirectoryFixture();
  await writeFile(join(reviewDirectory, "2.json"), JSON.stringify({
    batchId: "price-history-fixture",
    priceHistory: {
      version: 1,
      records: [{
        siteSlug: "openai",
        modelKey: "gpt-4-1-mini",
        routeModelId: "gpt-4.1-mini",
        quality: "ok",
        series: [{
          currency: "USD",
          billingUnit: "per_1m_tokens",
          metric: "inputPer1M",
          crossSiteComparable: true,
          totalPoints: 2,
          downsampled: false,
          points: [
            { observedAt: "2026-11-01T00:00:00.000Z", amount: 0.35, evidenceLevel: "listed" },
            { observedAt: "2026-12-01T00:00:00.000Z", amount: 0.4, evidenceLevel: "observed" },
          ],
        }, {
          currency: "USD",
          billingUnit: "per_1m_tokens",
          metric: "outputPer1M",
          crossSiteComparable: true,
          totalPoints: 2,
          downsampled: false,
          points: [
            { observedAt: "2026-11-01T00:00:00.000Z", amount: 1.3, evidenceLevel: "listed" },
            { observedAt: "2026-12-01T00:00:00.000Z", amount: 1.6, evidenceLevel: "observed" },
          ],
        }],
      }],
    },
  }), "utf8");
});

async function readCrawlerPage(request: APIRequestContext, page: Page, path: string) {
  const response = await request.get(path, { headers: { "User-Agent": "Twitterbot/1.0" } });
  const parsed = await page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return {
      lang: doc.documentElement.lang,
      title: doc.title,
      links: Array.from(doc.head.querySelectorAll("link[rel=canonical], link[hreflang]"), (link) => ({
        href: link.getAttribute("href"),
        hreflang: link.getAttribute("hreflang"),
      })),
      meta: Object.fromEntries(Array.from(doc.head.querySelectorAll("meta[content]"), (tag) => [
        tag.getAttribute("name") ?? tag.getAttribute("property"),
        tag.getAttribute("content"),
      ])),
      structuredData: Array.from(doc.querySelectorAll('script[type="application/ld+json"]'), (script) => JSON.parse(script.textContent ?? "")),
    };
  }, await response.text());
  return { status: response.status(), ...parsed };
}

const seoOrigin = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

test("renders localized model comparison metadata for crawlers", async ({ request, page }) => {
  const path = "/zh-cn/models/gpt-4-1-mini";
  const canonical = `${seoOrigin}${path}`;
  const result = await readCrawlerPage(request, page, `${path}?currency=all&sort=output_asc`);

  expect(result.status).toBe(200);
  expect(result.lang).toBe("zh-CN");
  expect(result.title).toBe("GPT-4.1 mini API 价格对比 | AI API Directory");
  expect(result.links).toEqual([
    { href: canonical, hreflang: null },
    { href: canonical, hreflang: "zh-CN" },
  ]);
  expect(result.meta).toMatchObject({
    description: expect.stringContaining("GPT-4.1 mini"),
    "og:title": result.title,
    "og:description": result.meta.description,
    "og:type": "website",
    "og:url": canonical,
    "og:locale": "zh_CN",
    "twitter:card": "summary",
    "twitter:title": result.title,
    "twitter:description": result.meta.description,
  });
  expect(result.structuredData).toHaveLength(1);
  expect(JSON.stringify(result.structuredData)).not.toContain("reviewed public model pricing fixture");

  const english = await readCrawlerPage(request, page, "/en/models/gpt-4-1-mini");
  expect(english.status).toBe(200);
  expect(english.lang).toBe("en");
  expect(english.title).toBe("GPT-4.1 mini API pricing comparison | AI API Directory");
  expect(english.links).toEqual([
    { href: `${seoOrigin}/en/models/gpt-4-1-mini`, hreflang: null },
  ]);
  expect(english.meta.robots).toContain("noindex");
  expect(english.meta["og:locale"]).toBe("en_US");

  for (const [crawlerPage, url, offers] of [
    [result, canonical, [
      ["GPT-4.1 mini 在 OpenAI 的输入价格", "每 100 万 token（输入）", 0.4],
      ["GPT-4.1 mini 在 OpenAI 的输出价格", "每 100 万 token（输出）", 1.6],
    ]],
    [english, `${seoOrigin}/en/models/gpt-4-1-mini`, [
      ["GPT-4.1 mini input price at OpenAI", "per 1 million tokens (input)", 0.4],
      ["GPT-4.1 mini output price at OpenAI", "per 1 million tokens (output)", 1.6],
    ]],
  ] as const) {
    expect(crawlerPage.structuredData[0], `Structured offers for ${crawlerPage.lang}`).toMatchObject({
      "@type": "WebPage",
      url,
      mainEntity: {
        "@type": "ItemList",
        itemListElement: expect.arrayContaining(offers.map(([name, unitText, amount]) =>
          expect.objectContaining({
            item: expect.objectContaining({
              "@type": "Offer",
              name,
              priceSpecification: {
                "@type": "UnitPriceSpecification",
                price: amount,
                priceCurrency: "USD",
                unitText,
              },
            }),
          }),
        )),
      },
    });
  }

  const directory = await readCrawlerPage(request, page, "/zh-cn");
  expect(directory.status).toBe(200);
  expect(directory.structuredData[0]).toMatchObject({
    "@type": "ItemList",
    url: `${seoOrigin}/zh-cn`,
    itemListElement: expect.arrayContaining([
      expect.objectContaining({ item: expect.objectContaining({ name: "OpenAI", url: `${seoOrigin}/zh-cn/sites/openai` }) }),
    ]),
  });

  const catalog = await readCrawlerPage(request, page, "/zh-cn/models");
  expect(catalog.status).toBe(200);
  expect(catalog.links).toEqual([
    { href: `${seoOrigin}/zh-cn/models`, hreflang: null },
    { href: `${seoOrigin}/zh-cn/models`, hreflang: "zh-CN" },
  ]);
  expect(catalog.meta).toMatchObject({
    description: expect.stringContaining("已发布站点"),
    "og:url": `${seoOrigin}/zh-cn/models`,
    "twitter:card": "summary",
  });
  expect(catalog.structuredData[0]).toMatchObject({
    "@type": "ItemList",
    url: `${seoOrigin}/zh-cn/models`,
    itemListElement: expect.arrayContaining([
      expect.objectContaining({ item: expect.objectContaining({ name: "GPT-4.1 mini", url: `${seoOrigin}/zh-cn/models/gpt-4-1-mini` }) }),
    ]),
  });

  const site = await readCrawlerPage(request, page, "/zh-cn/sites/openai");
  expect(site.status).toBe(200);
  expect(site.links).toEqual([
    { href: `${seoOrigin}/zh-cn/sites/openai`, hreflang: null },
    { href: `${seoOrigin}/zh-cn/sites/openai`, hreflang: "zh-CN" },
  ]);
  expect(site.meta).toMatchObject({
    description: expect.stringContaining("OpenAI"),
    "og:url": `${seoOrigin}/zh-cn/sites/openai`,
    "og:type": "website",
    "twitter:card": "summary",
  });
  expect(site.structuredData[0]).toMatchObject({
    "@type": "WebPage",
    url: `${seoOrigin}/zh-cn/sites/openai`,
    mainEntity: { "@type": "Service", name: "OpenAI", url: `${seoOrigin}/zh-cn/sites/openai` },
  });

  const sitemap = await request.get("/sitemap.xml");
  const sitemapXml = await sitemap.text();
  expect(sitemap.status()).toBe(200);
  expect(sitemapXml).toContain(`${seoOrigin}/zh-cn/sites/openai`);
  expect(sitemapXml).toContain(`${seoOrigin}/zh-cn/models/gpt-4-1-mini`);
  expect(sitemapXml).not.toContain("/en/sites/");
  expect(sitemapXml).not.toContain("/en/models/");
  expect(sitemapXml).not.toContain("phase2-rejected-site");
  expect(sitemapXml).not.toContain("rejected-unpublished-model");

  expect((await readCrawlerPage(request, page, "/zh-cn/sites/phase2-rejected-site")).status).toBe(404);
  const missingModel = await readCrawlerPage(request, page, "/zh-cn/models/rejected-unpublished-model");
  expect(missingModel.structuredData).toEqual([]);
});

test("catalog sorts known context windows first from largest to smallest", async ({ page }) => {
  await page.goto("/en/models");
  const sort = page.getByTestId(modelTestIds.catalogSort);
  await sort.click();
  await page.getByTestId(`${modelTestIds.catalogSort}-context_desc`).click();
  await expect(page).toHaveURL(/[?&]sort=context_desc(?:&|$)/);
  await expect(sort).toContainText("Largest context");
  const rows = page.locator("main a[href*='/models/']");
  await expect(rows.first()).toHaveAttribute("href", "/en/models/gpt-4-1-mini");
  await expect(rows.nth(1)).toHaveAttribute("href", "/en/models/aging-observation");
  await expect(rows.nth(2)).toHaveAttribute("href", "/en/models/empty-price-fields");
});

test("catalog sorts by each model's latest observation and places missing observations last", async ({ page }) => {
  await page.goto("/en/models");
  const sort = page.getByTestId(modelTestIds.catalogSort);
  await sort.click();
  await page.getByTestId(`${modelTestIds.catalogSort}-observed_desc`).click();
  await expect(page).toHaveURL(/[?&]sort=observed_desc(?:&|$)/);
  await expect(sort).toContainText("Recently observed");
  const rows = page.locator("main a[href*='/models/']");
  await expect(rows.first()).toHaveAttribute("href", "/en/models/gpt-4-1-mini");
  await expect(rows.nth(1)).toHaveAttribute("href", "/en/models/empty-price-fields");
  await expect(rows.nth(-3)).toHaveAttribute("href", "/en/models/aging-observation");
  await expect(rows.nth(-2)).toHaveAttribute("href", "/en/models/outdated-observation");
  await expect(rows.last()).toHaveAttribute("href", "/en/models/gpt-no-price");
});

test("catalog search follows soft navigation and browser history", async ({ page }) => {
  await page.goto("/en/models");
  const search = page.getByTestId(modelTestIds.search);
  const navigationStart = await page.evaluate(() => performance.timeOrigin);
  await search.fill("gpt-4-1-mini");
  await expect(page).toHaveURL("/en/models?q=gpt-4-1-mini");
  await expect(page.getByTestId(modelTestIds.filteredRow).getByRole("link").first()).toHaveAttribute("href", "/en/models/gpt-4-1-mini");

  await page.locator('nav:visible a[href="/en/models"]').click();
  await expect(page).toHaveURL("/en/models");
  await expect(search).toHaveValue("");
  await expect(page.getByTestId(modelTestIds.removeFilter("q"))).toHaveCount(0);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(navigationStart);

  await page.goBack();
  await expect(search).toHaveValue("gpt-4-1-mini");
  await page.goForward();
  await expect(search).toHaveValue("");
  await expect(page).toHaveURL("/en/models");
});

test("catalog rows expand offers and support keyboard navigation", async ({ page }) => {
  await page.goto("/en/models");
  const rows = page.getByTestId(modelTestIds.filteredRow);
  await expect(rows.first()).toBeVisible();
  await rows.first().focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("link", { name: /Open in comparison workspace/ }),
  ).toBeVisible();
  await expect(
    page.getByTestId(`${modelTestIds.filteredRow}-offers-mixed-currency-model`),
  ).toBeVisible();
  await page.screenshot({
    path: join(process.cwd(), "playwright-report", "phase3-models", "model-catalog-expanded.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/en\/models\/[^/]+$/);
});

test("clearing all model filters discards a pending search", async ({ page }) => {
  await page.goto("/en/models");
  // The first click can land before hydration finishes in development.
  await expect(async () => {
    await page.getByTestId(modelTestIds.capability).click();
    await page.getByTestId(modelTestIds.capabilityOption("vision")).click();
    await expect(page).toHaveURL("/en/models?cap=vision", { timeout: 1500 });
    await page.keyboard.press("Escape");
  }).toPass({ timeout: 15_000 });

  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
  const search = page.getByTestId(modelTestIds.search);
  await search.fill("gpt-4-1-mini");
  await page.getByTestId(modelTestIds.clearAll).click();
  await expect(page).toHaveURL("/en/models");
  await page.clock.runFor(250);

  await expect(page).toHaveURL("/en/models");
  await expect(search).toHaveValue("");
});

test("model filters stay draft in the mobile sheet until submitted and share in the URL", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/models");
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-model-catalog");
  const search = page.getByTestId(modelTestIds.search);
  await expect(search.locator("..").locator("kbd")).toBeHidden();
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.blur();
  await page.getByTestId(modelTestIds.filterDrawerTrigger).click();
  await expectAccessible(page, "mobile-model-filters");
  await page.getByRole("dialog").getByTestId(modelTestIds.capabilityOption("vision")).click();
  await expect(page).toHaveURL("/en/models");
  await page.screenshot({ path: join(process.cwd(), "playwright-report", "phase3-models", "model-filter-drawer-390.png"), fullPage: true, animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/en/models");
  await page.getByTestId(modelTestIds.filterDrawerTrigger).click();
  await page.getByRole("dialog").getByTestId(modelTestIds.capabilityOption("vision")).click();
  await page.getByRole("dialog").getByTestId(modelTestIds.priceOption("budget")).click();
  await page.getByRole("dialog").getByTestId(modelTestIds.contextOption("gte_128k")).click();
  await page.getByTestId(modelTestIds.filterApply).click();
  await expect(page).toHaveURL(/cap=vision&price=budget&ctx=gte_128k$/);
  await expect(page.getByTestId(modelTestIds.filteredRow).getByRole("link").first()).toHaveAttribute("href", "/en/models/gpt-4-1-mini");
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-model-filtered-catalog");
  await page.screenshot({ path: join(process.cwd(), "playwright-report", "phase3-models", "model-filtered-390.png"), fullPage: true, animations: "disabled" });
  await page.goto("/en/models/gpt-4-1-mini");
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-model-comparison");
  await page.getByTestId(modelTestIds.comparableSection).getByTestId(modelTestIds.import("openai", "gpt-4.1-mini")).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-model-import-dialog");
});

test("renders and exports an approved model price in localized, dark, and mobile views", async ({
  page,
  request,
}) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      hydrationErrors.push(message.text());
    }
  });
  await mkdir(report, { recursive: true });
  await page.goto("/en/sites/openai");
  const models = page.getByTestId(ids.models);
  await expect(models).toContainText("GPT-4.1 mini");
  await expect(models).toContainText("$0.40");
  await expect(models).toContainText("$1.60");
  await expect(models).toContainText("Prices are not publicly available");
  await expect(models).toContainText("$0.02 / request");
  await expect(models).toContainText("Different sites cannot be directly compared");
  await expect(models).toContainText("Text, Vision");
  await expect(models.getByRole("time").first()).toContainText("Dec 1, 2026");
  await expect(models.getByRole("time").first()).toHaveAttribute(
    "datetime",
    "2026-12-01T00:00:00.000Z",
  );
  const exportResponse = await request.get("/api/directory?slug=openai");
  expect((await exportResponse.json()).sites[0].models).toHaveLength(9);
  await page.screenshot({
    path: join(report, "en-model-pricing.png"),
    fullPage: true,
    animations: "disabled",
  });

  await page.goto("/zh-cn/sites/openai");
  await expect(page.getByTestId(ids.models)).toContainText("模型与价格");
  await expect(page.getByTestId(ids.models)).toContainText("GPT-4.1 mini");
  await expect(page.getByTestId(ids.models)).toContainText("文本、视觉");
  await expect(page.getByTestId(ids.models)).toContainText("暂无公开价格");
  await expect(page.getByTestId(ids.models)).toContainText("不同站点不可直接比价");
  await page.screenshot({
    path: join(report, "zh-cn-model-pricing.png"),
    fullPage: true,
    animations: "disabled",
  });

  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.screenshot({
    path: join(report, "dark-model-pricing.png"),
    fullPage: true,
    animations: "disabled",
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId(ids.models)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
  await page.screenshot({
    path: join(report, "mobile-model-pricing.png"),
    fullPage: true,
    animations: "disabled",
  });
  expect(hydrationErrors).toEqual([]);
});

test("model catalog and comparison routes render published fixture observations", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    const injectedCaretMismatch = text.includes("caret-color:\"transparent\"") && text.includes("hydrated");
    const hydrationMismatch = text.includes("A tree hydrated") || text.includes("Hydration failed");
    if ((message.type() === "error" || hydrationMismatch) && !injectedCaretMismatch) consoleErrors.push(text);
  });
  const phase3 = join(process.cwd(), "playwright-report", "phase3-models");
  await mkdir(phase3, { recursive: true });
  await page.goto("/en/models");
  await expect(page.getByTestId(modelTestIds.search)).toBeVisible();
  await expect(page.getByTestId(modelTestIds.comparableOnly)).toBeVisible();
  await expect(page.getByTestId(modelTestIds.family)).toContainText("Model family");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Compare model pricing");
  await expect(page.getByText("GPT-4.1 mini")).toBeVisible();
  const catalogRows = page.locator("main a[href*='/models/']");
  await expect(catalogRows.first()).toContainText("Mixed currency model");
  await expect(
    page.locator('[data-testid="model-catalog-row"]:has(a[href="/en/models/gpt-4-1-mini"])'),
  ).toContainText("$0.40–$0.80 / 1M");
  await page.goto("/en/models?price=budget");
  await expect(page.locator('main a[href="/en/models/gpt-4-1-mini"]')).toBeVisible();
  await page.goto("/en/models?price=premium");
  await expect(page.locator('main a[href="/en/models/gpt-4-1-mini"]')).toHaveCount(0);
  await page.goto("/en/models");
  await expect(page.getByTestId(modelTestIds.catalogSort)).toContainText("Most sites");
  await expect(page.getByTestId(modelTestIds.catalogSort)).toBeVisible();
  await expect(catalogRows.first()).toBeVisible();
  await page.goto("/en/models?sort=input_asc");
  await expect(page.getByTestId(modelTestIds.catalogSort)).toContainText("Lowest input price");
  await expect(page.locator("main a[href*='/models/']").first()).toContainText("Aging observation model");
  await expect(catalogRows.nth(1)).toHaveAttribute("href", "/en/models/mixed-currency-model");
  await expect(catalogRows.nth(2)).toHaveAttribute("href", "/en/models/gpt-4-1-mini");
  await page.goto("/en/models?sort=bogus");
  await expect(page.getByTestId(modelTestIds.catalogSort)).toContainText("Most sites");
  await expect(page.locator("main a[href*='/models/']").first()).toContainText("Mixed currency model");
  await page.goto("/en/models");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Compare model pricing");
  await expect(page.locator("main a[href*='/models/']").first()).toBeVisible();
  await page.screenshot({ path: join(phase3, "model-catalog.png"), fullPage: true, animations: "disabled" });
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.screenshot({ path: join(phase3, "model-catalog-dark.png"), fullPage: true, animations: "disabled" });
  await page.locator("html").evaluate((element) => element.classList.remove("dark"));
  await page.goto("/zh-cn/models");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("按模型对比价格");
  await expect(page.getByTestId(modelTestIds.filteredRow).first()).toBeVisible();
  await page.screenshot({ path: join(phase3, "model-catalog-zh-cn.png"), fullPage: true, animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/models");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Compare model pricing");
  const searchBounds = await page.getByTestId(modelTestIds.search).boundingBox();
  expect(searchBounds!.width).toBeGreaterThan(320);
  await page.getByTestId(modelTestIds.filterDrawerTrigger).click();
  const modelDialog = page.getByRole("dialog");
  const modelDialogBounds = await modelDialog.boundingBox();
  expect(modelDialogBounds!.height).toBeLessThanOrEqual(844 * 0.65 + 1);
  expect(await modelDialog.getByTestId(modelTestIds.capabilityOption("vision")).evaluate((button) => Number.parseFloat(getComputedStyle(button).height))).toBeGreaterThanOrEqual(36);
  await page.screenshot({ path: join(phase3, "model-filter-drawer-390.png"), fullPage: true, animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("main")).not.toHaveAttribute("aria-hidden", "true");
  await expect(page.locator('[data-aria-hidden="true"]')).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/en/models?q=no-such-published-model");
  const filteredEmpty = page.getByTestId(modelTestIds.catalogFilteredEmpty);
  await expect(filteredEmpty.getByRole("heading", { level: 2 })).toHaveText("No models match these filters");
  await expect(page.getByTestId(modelTestIds.catalogGlobalEmpty)).toHaveCount(0);
  await page.screenshot({ path: join(phase3, "model-catalog-empty-search.png"), fullPage: true, animations: "disabled" });
  await page.getByTestId(modelTestIds.removeFilter("q")).click();
  await expect(page).toHaveURL("/en/models");
  await page.waitForTimeout(350);
  await expect(page).toHaveURL("/en/models");

  await page.goto("/en/models?q=Model%20without%20published%20price&price=budget");
  const priceRecovery = page.getByTestId(modelTestIds.catalogFilteredEmpty).getByRole("button", { name: /Remove price filter/ });
  await expect(priceRecovery).toBeVisible();
  await page.screenshot({ path: join(phase3, "model-price-relaxation.png"), fullPage: true, animations: "disabled" });
  await priceRecovery.click();
  await expect(page).toHaveURL(/q=Model(?:%20|\+)without(?:%20|\+)published(?:%20|\+)price$/);
  await expect(page.getByTestId(modelTestIds.filteredRow)).toHaveCount(1);

  await page.goto("/en/models/gpt-4-1-mini");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("GPT-4.1 mini");
  await expect(page.getByTestId(modelTestIds.comparableSection)).toContainText("2 offers");
  const comparableSection = page.getByTestId(modelTestIds.comparableSection);
  const comparableHeading = comparableSection.getByRole("heading", { level: 2 });
  await expect(comparableHeading).toBeVisible();
  await expect(comparableHeading).toHaveText("Comparable token pricing (per 1M tokens)");
  await expect(page.locator("article")).toHaveCount(2);
  await expect(page.getByRole("heading", { level: 1 }).locator("..")).toContainText("1 site");
  await expect(page.locator("article").first()).toContainText("gpt-4.1-mini");
  await expect(page.locator("article").first().getByText("Lowest")).toHaveClass(/text-success/);
  await expect(page.locator("article").nth(1)).toContainText("gpt-4.1-mini-fast");
  await page.screenshot({ path: join(phase3, "model-comparison.png"), fullPage: true, animations: "disabled" });

  await page.goto("/en/models/gpt-4-1-mini?sort=observed_desc");
  const comparisonSort = page.getByTestId(modelTestIds.comparisonSort);
  const routeIds = comparableSection.locator("article code");
  await expect(comparisonSort).toContainText("Latest observation");
  await expect(routeIds).toHaveText(["gpt-4.1-mini-fast", "gpt-4.1-mini"]);
  await page.goto("/en/models/gpt-4-1-mini?sort=bogus");
  await expect(comparisonSort).toContainText("Input price");
  await expect(routeIds).toHaveText(["gpt-4.1-mini", "gpt-4.1-mini-fast"]);
  await comparisonSort.click();
  await page.getByTestId(modelTestIds.comparisonSortOption("output_asc")).click();
  await expect(page).toHaveURL(/sort=output_asc/);
  await expect(routeIds).toHaveText(["gpt-4.1-mini", "gpt-4.1-mini-fast"]);

  await page.goto("/en/models/request-priced");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Request-priced model");
  const referenceSection = page.getByTestId(modelTestIds.referenceSection);
  const referenceHeading = referenceSection.getByRole("heading", { level: 2 });
  await expect(referenceHeading).toBeVisible();
  await expect(referenceHeading).toHaveText("Other billing units and unpriced offers");
  await referenceSection.getByTestId(modelTestIds.import("openai", "gpt-request-priced")).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: join(phase3, "model-import-dialog.png"), fullPage: true, animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("main")).not.toHaveAttribute("aria-hidden", "true");
  await expect(page.locator('[data-aria-hidden="true"]')).toHaveCount(0);
  await page.screenshot({ path: join(phase3, "model-comparison-reference-pricing.png"), fullPage: true, animations: "disabled" });

  await page.goto("/en/models/gpt-no-price");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Model without published price");
  const unpricedHeader = page.getByRole("heading", { level: 1 }).locator("..");
  await expect(unpricedHeader).not.toContainText("unknown_capability");
  await expect(unpricedHeader).toContainText("Text");
  await page.screenshot({ path: join(phase3, "model-comparison-unpriced.png"), fullPage: true, animations: "disabled" });
  await page.goto("/en/models/empty-price-fields");
  await expect(page.getByText("Prices are not publicly available.")).toBeVisible();
  await page.screenshot({ path: join(phase3, "model-comparison-empty-price-fields.png"), fullPage: true, animations: "disabled" });
  await page.goto("/en/models/not-directly-comparable");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Non-comparable token price");
  const singleSiteNotice = page.getByText("Only one published site currently lists this model.");
  const nonComparableNotice = page.getByText(/different billing units/i);
  await expect(singleSiteNotice).toBeVisible();
  await expect(nonComparableNotice).toBeVisible();
  for (const notice of [singleSiteNotice, nonComparableNotice]) {
    await expect(notice).toHaveClass(/\bborder\b/);
    await expect(notice).not.toHaveClass(/border-l/);
  }
  await page.screenshot({ path: join(phase3, "model-comparison-non-comparable.png"), fullPage: true, animations: "disabled" });
  await page.goto("/en/models/aging-observation");
  await expect(page.getByTestId(modelTestIds.comparableSection)).toContainText("1 offer");
  await expect(page.getByText(">30d")).toBeVisible();
  await expect(page.getByText(">30d")).toHaveClass(/text-warning/);
  await page.screenshot({ path: join(phase3, "model-comparison-aging.png"), fullPage: true, animations: "disabled" });
  await page.goto("/en/models/outdated-observation");
  await expect(page.getByText("Outdated (>90d)")).toBeVisible();
  const outdatedNotice = page.getByText(/All comparable observations are over 90 days old/);
  await expect(outdatedNotice).toBeVisible();
  await expect(outdatedNotice).toHaveClass(/\bborder\b/);
  await expect(outdatedNotice).not.toHaveClass(/border-l/);
  await page.screenshot({ path: join(phase3, "model-comparison-outdated.png"), fullPage: true, animations: "disabled" });

  await page.goto("/en/models/mixed-currency-model");
  await expect(page.locator("article")).not.toContainText("Lowest");
  await expect(page.getByTestId("model-currency-USD")).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText(/Showing USD offers; 1 offer in CNY hidden/),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 }).locator(".." )).not.toContainText("Infinity");
  await expect(page.getByTestId("model-currency-USD")).toBeVisible();
  await expect(page.getByTestId("model-currency-CNY")).toBeVisible();
  await page.screenshot({ path: join(phase3, "model-comparison-mixed-currency.png"), fullPage: true, animations: "disabled" });
  await page.getByTestId("model-currency-all").click();
  await expect(page).toHaveURL(/currency=all/);
  await expect(
    page.getByText(/Showing USD offers; 1 offer in CNY hidden/),
  ).toHaveCount(0);
  await expect(page.locator("dd").first()).toContainText("$0.40");
  await expect(page.locator("dd").nth(2)).toContainText("1 / 2");
  await page.getByTestId("model-currency-CNY").click();
  await expect(page).toHaveURL(/currency=CNY/);
  await expect(page.locator("article")).toContainText("2.80");

  await page.goto("/en/models/mixed-currency-model?sort=output_asc");
  const navigationStart = await page.evaluate(() => performance.timeOrigin);
  await page.getByTestId("model-currency-CNY").click();
  await expect(page).toHaveURL(/sort=output_asc/);
  await expect(page).toHaveURL(/currency=CNY/);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(navigationStart);

  await page.goto("/en?q=GPT-4.1&type=api_gateway");
  await expect(page.getByTestId(ids.empty)).toContainText("No sites match these filters");
  const modelSearch = page.getByTestId(ids.modelSearch);
  await expect(modelSearch).toHaveAttribute("href", "/en/models?q=GPT-4.1");
  await modelSearch.click();
  await expect(page).toHaveURL(/\/en\/models\?q=GPT-4\.1$/);

  await page.goto("/en/models/gpt-4-1-mini");
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(comparableHeading).toBeVisible();
  await expect(comparableHeading).toHaveText("Comparable token pricing (per 1M tokens)");
  await page.screenshot({ path: join(phase3, "model-comparison-dark.png"), fullPage: true, animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: join(phase3, "model-comparison-mobile.png"), fullPage: true, animations: "disabled" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/en/models/request-priced");
  await page.getByTestId(shellTestIds.localeMenuTrigger).click();
  await page.getByTestId(shellTestIds.localeMenuOption("zh-cn")).click();
  await expect(page).toHaveURL(/\/zh-cn\/models\/request-priced$/);
  await expect(page.getByText("按请求计费")).toBeVisible();
  await page.screenshot({ path: join(phase3, "model-comparison-zh-cn.png"), fullPage: true, animations: "disabled" });
  await page.goto("/en/models/unknown-model");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Model not found");
  await page.screenshot({ path: join(phase3, "model-comparison-not-found.png"), fullPage: true, animations: "disabled" });
  await page.goto("/en");
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByTestId(ids.row).first()).toBeVisible();
  await expect(page.getByTestId(ids.results)).toContainText("Input from");
  await expect(page.getByTestId(ids.results).getByText("Price observed over 90 days ago")).toHaveCount(0);
  await page.screenshot({ path: join(phase3, "site-cards-with-pricing.png"), fullPage: true, animations: "disabled" });
  expect(consoleErrors).toEqual([]);
});

test("renders price-history summaries and the site-detail evidence table in Chromium", async ({ page }) => {
  const phase3 = join(process.cwd(), "playwright-report", "phase3-models");
  await mkdir(phase3, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/en/models/gpt-4-1-mini");
  await page.waitForLoadState("networkidle");
  const chart = page.getByTestId("price-history-chart").first();
  await expect(chart).toHaveAttribute("aria-label", /OpenAI.*GPT-4\.1 mini.*Input price.*90 days.*2 observations.*\$0\.35.*\$0\.40/);
  await expect(page.getByTestId("price-history-table")).toHaveCount(0);
  await page.screenshot({ path: join(phase3, "model-comparison-price-history.png"), fullPage: true, animations: "disabled" });

  await page.getByTestId(modelTestIds.range("30d")).click();
  await expect(page).toHaveURL(/range=30d/);
  await expect(
    page.getByTestId("price-history-chart").first(),
  ).toHaveAttribute("aria-label", /One published observation/);
  await page.getByTestId(modelTestIds.range("90d")).click();
  await expect(page).not.toHaveURL(/range=/);
  await expect(
    page.getByTestId("price-history-chart").first(),
  ).toHaveAttribute("aria-label", /2 observations/);

  const historyRow = page.locator("article").first();
  await historyRow.getByTestId("model-observations-openai-gpt-4.1-mini").click();
  await expect(historyRow.getByTestId("price-history-table")).toBeVisible();
  await expect(historyRow.getByRole("heading", { level: 3, name: "Input price" })).toBeVisible();
  await expect(historyRow.getByRole("heading", { level: 3, name: "Output price" })).toBeVisible();
  await expect(historyRow.getByTestId("price-history-table")).toContainText("$0.35");
  await historyRow.getByTestId("price-history-chart").locator("circle").last().focus();
  await expect(historyRow.getByTestId("price-history-readout")).toContainText("$0.40");
  await page.screenshot({ path: join(phase3, "model-comparison-inline-history.png"), fullPage: true, animations: "disabled" });
  await page.getByRole("link", { name: "Details", exact: true }).first().click();
  await expect(page).toHaveURL(/\/en\/sites\/openai\?range=90d#price-history-table-gpt-4-1-mini-gpt-4\.1-mini$/);
  const targetHistory = page.locator('[id="price-history-table-gpt-4-1-mini-gpt-4.1-mini"]');
  await expect(targetHistory.getByRole("table").first()).toBeVisible();
  const inputHistory = targetHistory.getByRole("table", { name: "OpenAI · GPT-4.1 mini · Input" });
  await expect(inputHistory).toBeVisible();
  await expect(inputHistory.getByRole("cell", { name: "$0.35", exact: true })).toBeVisible();

  await page.goto("/en/sites/openai");
  await expect(page.getByTestId(ids.models)).not.toContainText("unknown_capability");
  await expect(page.getByTestId("price-history-range")).toBeVisible();
  await expect(page.locator('[id="model-price-gpt-4-1-mini-gpt-4.1-mini"]')).toBeVisible();
  const summary = page.getByTestId("price-history-summary").first();
  await summary.getByTestId("price-history-toggle").press("Enter");
  await expect(summary.getByTestId("price-history-table")).toHaveAttribute("id", "price-history-table-gpt-4-1-mini-gpt-4.1-mini");
  await expect(summary.locator("table").first().getByRole("columnheader")).toHaveCount(4);
  await expect(summary.getByRole("row").nth(1)).toContainText("—");
  await expect(summary.getByTestId("price-history-metric-outputPer1M")).toContainText("Output price");
  await expect(summary.getByTestId("price-history-metric-outputPer1M")).toContainText("$1.60");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: "header { display: none !important; }" });
  await page.screenshot({ path: join(phase3, "site-detail-price-history.png"), fullPage: true, animations: "disabled" });

  await page.setViewportSize({ width: 390, height: 844 });
  await expectMobileFit(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(phase3, "site-detail-price-history-390.png"), fullPage: true, animations: "disabled" });
});

test("desktop offer rows keep the compatibility badge clear of the route id", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/en/models/gpt-4-1-mini");
  const row = page.locator("article").first();
  const badge = row.getByText("Bookmark only").first();
  const route = row.locator("code").first();
  await expect(row).toBeVisible();
  await expect(badge).toBeVisible();
  await expect(route).toBeVisible();
  const badgeBox = await badge.boundingBox();
  const routeBox = await route.boundingBox();
  expect(badgeBox).not.toBeNull();
  expect(routeBox).not.toBeNull();
  expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(routeBox!.x - 1);
  const detailsBox = await row.getByRole("link", { name: "Details" }).boundingBox();
  const exportBox = await row.getByRole("button", { name: /Export to Hub/ }).boundingBox();
  expect(detailsBox).not.toBeNull();
  expect(exportBox).not.toBeNull();
  expect(
    Math.abs(
      detailsBox!.y + detailsBox!.height / 2 - (exportBox!.y + exportBox!.height / 2),
    ),
  ).toBeLessThan(4);
});

test("keeps 390px catalog units readable and the filter drawer reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/models");
  const row = page.locator(
    '[data-testid="model-catalog-row"]:has(a[href="/en/models/gpt-4-1-mini"])',
  );
  await expect(row).not.toContainText("Input price / 1M");
  await expect(row.getByText("/ 1M", { exact: true })).toHaveCount(2);
  await page.getByTestId(modelTestIds.filterDrawerTrigger).click();
  const contextOption = page.getByTestId(modelTestIds.contextOption("gte_1m"));
  await contextOption.scrollIntoViewIfNeeded();
  const apply = page.getByTestId(modelTestIds.filterApply);
  const optionBox = await contextOption.boundingBox();
  const applyBox = await apply.boundingBox();
  expect(optionBox).not.toBeNull();
  expect(applyBox).not.toBeNull();
  expect(optionBox!.y + optionBox!.height).toBeLessThanOrEqual(applyBox!.y + 1);
  await page.screenshot({
    path: join(process.cwd(), "playwright-report", "phase3-models", "model-filter-drawer-390.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
});

test("captures the zero-published catalog state", async ({ page }) => {
  const fixturePath = join(reviewDirectory, "1.json");
  const fixtureContents = await readFile(fixturePath, "utf8");
  const fixture = JSON.parse(fixtureContents) as {
    projection: { records: Array<{ site: { models?: unknown[] } }> };
  };
  for (const record of fixture.projection.records) record.site.models = [];
  const temporaryFixturePath = join(reviewDirectory, `1.${process.pid}.empty.tmp`);
  await writeFile(temporaryFixturePath, JSON.stringify(fixture), "utf8");
  await rename(temporaryFixturePath, fixturePath);
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/en/models");
    const globalEmpty = page.getByTestId(modelTestIds.catalogGlobalEmpty);
    const globalHeading = globalEmpty.getByRole("heading", { level: 2 });
    await expect(globalHeading).toBeVisible();
    await expect(globalHeading).toHaveText("No published model pricing yet");
    await expect(page.getByTestId(modelTestIds.catalogFilteredEmpty)).toHaveCount(0);
    await page.screenshot({
      path: join(report, "model-catalog-zero-published.png"),
      fullPage: true,
      animations: "disabled",
    });
  } finally {
    const restorePath = join(reviewDirectory, `1.${process.pid}.restore.tmp`);
    await writeFile(restorePath, fixtureContents, "utf8");
    await rename(restorePath, fixturePath);
  }
});
