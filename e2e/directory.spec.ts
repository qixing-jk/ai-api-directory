import { expect, test, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { directoryTestIds as ids } from "../src/components/directory/test-ids";
import { shellTestIds } from "../src/components/shell/test-ids";
import { expectAccessible, expectMobileFit } from "./accessibility";

const curatedProviderSlugs = [
  "ai21",
  "aliyun-bailian",
  "anthropic",
  "baichuan",
  "baidu-qianfan",
  "cohere",
  "deepseek",
  "google-gemini",
  "hunyuan",
  "iflytek-spark",
  "minimax",
  "mistral",
  "openai",
  "reka",
  "sensenova",
  "stepfun",
  "volcengine-ark",
  "xai",
  "zhipu",
];

async function expectAtLeastCount(locator: Locator, expected: number) {
  await expect.poll(() => locator.count()).toBeGreaterThanOrEqual(expected);
}

test("public directory API excludes withdrawn services", async ({ request }) => {
  const response = await request.get("/api/directory");
  expect(response.status()).toBe(200);
  expect(
    (await response.json()).sites.map((site: { slug: string }) => site.slug).sort(),
  ).toEqual(expect.arrayContaining(curatedProviderSlugs));

  for (const slug of ["openrouter", "siliconflow", "groq", "together-ai"]) {
    const filtered = await request.get(`/api/directory?slug=${slug}`);
    expect(filtered.status()).toBe(200);
    expect((await filtered.json()).sites).toEqual([]);
  }
});

test("directory renders the nineteen official model providers", async ({ page }) => {
  await page.goto("/zh-cn");
  await expectAtLeastCount(page.getByTestId(ids.row), 19);
  for (const slug of curatedProviderSlugs) {
    await expect(page.getByTestId(ids.detail(slug))).toBeVisible();
  }
  await expect(page.getByTestId(ids.detail("openai"))).toHaveAttribute(
    "href",
    "/zh-cn/sites/openai",
  );
  await expect(page.getByTestId(ids.detail("deepseek"))).toBeVisible();
  const toolbar = await page.getByRole("tablist").boundingBox();
  const results = await page.getByTestId(ids.results).boundingBox();
  expect(results!.y).toBeGreaterThan(toolbar!.y + toolbar!.height);
  await expect(page.getByTestId(ids.view("grid"))).not.toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
});

test("keyboard search works in both views and comparison copies full endpoints", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/en");
  const search = page.getByTestId(ids.search);
  await expect(async () => {
    await page.keyboard.press("/");
    expect(
      await search.evaluate((field) => field === document.activeElement),
    ).toBe(true);
  }).toPass({ timeout: 5000 });
  await search.fill("https://generativelanguage.googleapis.com/v1beta/openai");
  await search.press("Enter");
  await expect(page.getByTestId(ids.row)).toHaveCount(1);
  const table = page.getByRole("table");
  await page.getByTestId(ids.view("table")).click();
  await expect(table.getByTestId(ids.detail("google-gemini"))).toBeVisible();
  await table.getByTestId(ids.copyEndpoint("table-google-gemini")).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("https://generativelanguage.googleapis.com/v1beta/openai");
  await page.reload();
  await expect(table.getByTestId(ids.row)).toHaveCount(1);
  await expect(async () => {
    await page.keyboard.press("Control+k");
    expect(
      await search.evaluate((field) => field === document.activeElement),
    ).toBe(true);
  }).toPass({ timeout: 5000 });
  await search.press("Escape");
  await expect(search).not.toBeFocused();
  await expect(search).toHaveValue("");
  await expectAtLeastCount(table.getByTestId(ids.row), 19);
  await page.getByTestId(ids.view("table")).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId(ids.view("grid"))).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expectAtLeastCount(page.getByTestId(ids.row), 19);
});

test("locale switching preserves the site detail route", async ({ page }) => {
  await page.goto("/zh-cn/sites/google-gemini");
  await page.getByTestId(shellTestIds.localeMenuTrigger).click();
  await page.getByTestId(shellTestIds.localeMenuOption("en")).click();
  await expect(page).toHaveURL(/\/en\/sites\/google-gemini$/);
  await expect(page.getByTestId(ids.endpoint("api"))).toHaveAttribute(
    "href",
    "https://generativelanguage.googleapis.com/v1beta/openai",
  );
});

test("locale switching preserves shareable directory filters", async ({ page }) => {
  await page.goto("/en?type=api_aggregator&sort=updated_desc");
  await page.getByTestId(shellTestIds.localeMenuTrigger).click();
  await page.getByTestId(shellTestIds.localeMenuOption("zh-cn")).click();
  await expect(page).toHaveURL("/zh-cn?type=api_aggregator&sort=updated_desc");
  await expect(page.getByTestId(ids.sort)).toHaveValue("updated_desc");
});

test("bridge defaults closed while offline JSON remains available", async ({
  page,
}) => {
  const screenshots = join(process.cwd(), "playwright-report", "phase2-admin");
  await mkdir(screenshots, { recursive: true });
  await page.goto("/en/sites/openai");
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sites", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Models", exact: true })).toBeVisible();
  await expect(page.getByTestId(ids.bridgeImport)).toBeDisabled();
  await expect(page.getByTestId(ids.bridgeStatus)).toHaveAttribute(
    "data-state",
    "disabled",
  );
  await expect(page.getByTestId(ids.bridgeStatus)).toHaveText(
    "Web one-click import is not yet open. You can still copy or download the site JSON below to import offline in All API Hub.",
  );
  await expect(page.getByTestId(ids.checkBridge)).toHaveCount(0);
  await expect(page.getByTestId(ids.installGuide)).toHaveCount(0);
  await expect(page.getByTestId(ids.advanced)).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.getByTestId(ids.downloadJson)).toBeVisible();
  await page.screenshot({ path: join(screenshots, "04-public-disabled.png"), fullPage: true, animations: "disabled" });
  await page.goto("/zh-cn/sites/openai");
  await expect(page.getByTestId(ids.bridgeStatus)).toHaveText(
    "网页一键导入功能暂未开放。您仍可在下方复制或下载站点 JSON，在 All API Hub 中完成离线导入。",
  );
});

for (const responds of [true, false]) {
  test(`enabled bridge ${responds ? "opens extension confirmation" : "offers installation on timeout"}`, async ({
    page,
  }) => {
    await page.route("**/api/directory/flags", (route) =>
      route.fulfill({
        json: {
          schemaVersion: "1",
          updatedAt: new Date().toISOString(),
          ttlSeconds: 300,
          minExtensionVersion: "3.0.0",
          notice: null,
          directoryImportEnabled: true,
          directoryWebBridgeEnabled: true,
          observationContributionEnabled: false,
        },
      }),
    );
    if (responds)
      await page.addInitScript(() => {
        window.addEventListener("message", (event) => {
          if (
            event.source === window &&
            event.origin === location.origin &&
            event.data?.type === "ALL_API_HUB_DIRECTORY_IMPORT_REQUEST"
          ) {
            window.postMessage(
              {
                type: "ALL_API_HUB_DIRECTORY_IMPORT_ACK",
                requestId: event.data.requestId,
                schemaVersion: "1",
                extensionVersion: "3.2.0",
                status: "accepted",
              },
              location.origin,
            );
          }
        });
      });
    await page.goto("/en/sites/google-gemini");
    await expect(page.getByTestId(ids.bridgeImport)).toBeEnabled();
    await page.getByTestId(ids.bridgeImport).click();
    await expect(page.getByTestId(ids.bridgeStatus)).toHaveAttribute(
      "data-state",
      responds ? "opened" : "unavailable",
    );
    if (!responds)
      await expect(page.getByTestId(ids.installGuide)).toBeVisible();
  });
}

test("a directory row starts the same bridge flow without leaving the list", async ({
  page,
}) => {
  await page.route("**/api/directory/flags", (route) =>
    route.fulfill({
      json: {
        schemaVersion: "1",
        updatedAt: new Date().toISOString(),
        ttlSeconds: 300,
        minExtensionVersion: null,
        notice: null,
        directoryImportEnabled: true,
        directoryWebBridgeEnabled: true,
        observationContributionEnabled: false,
      },
    }),
  );
  await page.goto("/en");
  await page.getByTestId(ids.import("google-gemini")).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByTestId(ids.bridgeStatus)).toHaveAttribute(
    "data-state",
    "unavailable",
  );
  await expect(page.getByTestId(ids.copyJson)).toBeHidden();
  await expect(page).toHaveURL(/\/en$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByTestId(ids.import("google-gemini"))).toBeFocused();
});

test("single-site JSON stays collapsed and can be copied and downloaded", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/api/directory/flags", (route) =>
    route.fulfill({
      json: {
        schemaVersion: "1",
        updatedAt: new Date().toISOString(),
        ttlSeconds: 300,
        minExtensionVersion: null,
        notice: null,
        directoryImportEnabled: true,
        directoryWebBridgeEnabled: true,
        observationContributionEnabled: false,
      },
    }),
  );
  await page.goto("/en/sites/google-gemini");
  await expect(page.getByTestId(ids.bridgeImport)).toBeEnabled();
  await expect(page.getByTestId(ids.copyJson)).toBeHidden();
  await page.getByTestId(ids.advanced).click();
  await page.getByTestId(ids.copyJson).click();
  const copied = JSON.parse(
    await page.evaluate(() => navigator.clipboard.readText()),
  );
  expect(copied.sites).toHaveLength(1);
  expect(copied.sites[0].apiBaseUrl).toBe("https://generativelanguage.googleapis.com/v1beta/openai");
  const downloadEvent = page.waitForEvent("download");
  await page.getByTestId(ids.downloadJson).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("all-api-hub-google-gemini.json");
  expect(JSON.parse(await readFile((await download.path())!, "utf8"))).toEqual(
    copied,
  );
  await page.getByTestId(ids.copyEndpoint("api")).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "https://generativelanguage.googleapis.com/v1beta/openai",
  );
});

test("exports the complete directory and navigates to a detail with intact API paths", async ({
  page,
}) => {
  await page.goto("/zh-cn?q=google-gemini");
  const downloadEvent = page.waitForEvent("download");
  await page.getByTestId(ids.export).click();
  const download = await downloadEvent;
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported.schemaVersion).toBe("1");
  expect(exported.sites.length).toBeGreaterThanOrEqual(19);
  await page.getByTestId(ids.detail("google-gemini")).click();
  await expect(page).toHaveURL(/\/zh-cn\/sites\/google-gemini$/);
  await expect(page.getByTestId(ids.endpoint("api"))).toHaveText(
    "https://generativelanguage.googleapis.com/v1beta/openai",
  );
});

test("filters combine, survive reload and back, and clear from an empty result", async ({
  page,
}) => {
  await page.goto("/en");
  await page.getByTestId(ids.search).fill("ai.google.dev");
  await page.getByTestId(ids.search).press("Enter");
  await page.getByTestId(ids.category).click();
  await page
    .getByTestId(ids.filterOption("type", "model_provider"))
    .click();
  await page.getByTestId(ids.hub).click();
  await page.getByTestId(ids.filterOption("hub", "bookmark_only")).click();
  await expect(page.getByTestId(ids.row)).toHaveCount(1);
  await expect(page).toHaveURL(
    /q=ai.google.dev&type=model_provider&hub=bookmark_only/,
  );
  await page.reload();
  await expect(page.getByTestId(ids.search)).toHaveValue("ai.google.dev");
  await page.getByTestId(ids.search).fill("no-such-service");
  await page.getByTestId(ids.apply).click();
  await expect(page.getByTestId(ids.empty)).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId(ids.row)).toHaveCount(1);
  await page.getByTestId(ids.hub).click();
  await page.getByTestId(ids.filterOption("hub", "full_account")).click();
  await expect(page.getByTestId(ids.empty)).toBeVisible();
  await page.getByTestId(ids.clear).click();
  await expect(page).toHaveURL(/\/en$/);
  await expectAtLeastCount(page.getByTestId(ids.row), 19);
});

test("clearing all site filters discards a pending search", async ({ page }) => {
  await page.goto("/en");
  await page.getByTestId(ids.category).click();
  await page.getByTestId(ids.filterOption("type", "model_provider")).click();
  await expect(page).toHaveURL("/en?type=model_provider");

  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
  const search = page.getByTestId(ids.search);
  await search.fill("ai.google.dev");
  await page.getByTestId(ids.clearAll).click();
  await expect(page).toHaveURL("/en");
  await page.clock.runFor(250);

  await expect(page).toHaveURL("/en");
  await expect(search).toHaveValue("");
});

test("site filters draft in the 390px drawer and apply a shareable price-and-capability state", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mkdir(join(process.cwd(), "playwright-report", "phase3-models"), { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en");
  await expect(page.getByTestId(ids.row).first()).toBeVisible();
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-directory");
  await page.getByTestId(ids.drawerTrigger).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByTestId(ids.filterOptionFor("type", "model_provider")).click();
  await expect(page).toHaveURL("/en");
  await expectAccessible(page, "mobile-directory-filters");
  await page.screenshot({ path: join(process.cwd(), "playwright-report", "phase3-models", "site-filter-drawer-390.png"), fullPage: true, animations: "disabled" });
  await page.getByTestId(ids.filterApply).click();
  await expect(page).toHaveURL(/type=model_provider$/);
  await expect
    .poll(async () => {
      const text = await page.getByTestId(ids.resultCount).textContent();
      return Number(text?.match(/\d+/)?.[0] ?? 0);
    })
    .toBeGreaterThanOrEqual(19);
  await expectMobileFit(page);
  await page.getByTestId(ids.search).fill("no-such-service");
  await page.getByTestId(ids.search).press("Enter");
  await expect(page.getByTestId(ids.empty)).toBeVisible();
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-directory-empty");
  await page.getByTestId(ids.clear).click();
  await expect(page).toHaveURL("/en");
  await expectAtLeastCount(page.getByTestId(ids.row), 19);
  await page.getByTestId(ids.detail("openai")).click();
  await expect(page).toHaveURL("/en/sites/openai");
  await expect(page.getByTestId(ids.endpoint("api"))).toBeVisible();
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-site-detail");
});

test("captures localized directory filter states and always offers model-search recovery", async ({ page }) => {
  const report = join(process.cwd(), "playwright-report", "phase3-models");
  await mkdir(report, { recursive: true });
  await page.goto("/en?price=budget");
  await expect(page.getByTestId(ids.removeFilter("price"))).toBeVisible();
  await page.screenshot({ path: join(report, "site-filters-light.png"), fullPage: true, animations: "disabled" });
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.screenshot({ path: join(report, "site-filters-dark.png"), fullPage: true, animations: "disabled" });
  await page.locator("html").evaluate((element) => element.classList.remove("dark"));
  await page.goto("/zh-cn?price=budget");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId(ids.removeFilter("price"))).toBeVisible();
  await page.screenshot({ path: join(report, "site-filters-zh-cn.png"), fullPage: true, animations: "disabled" });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en");
  await page.getByTestId(ids.drawerTrigger).click();
  const dialog = page.getByRole("dialog");
  const bounds = await dialog.boundingBox();
  expect(bounds!.height).toBeLessThanOrEqual(844 * 0.65 + 1);
  expect(await dialog.getByTestId(ids.filterOptionFor("price", "budget")).evaluate((button) => Number.parseFloat(getComputedStyle(button).height))).toBeGreaterThanOrEqual(36);
  await page.screenshot({ path: join(report, "site-filter-drawer-390.png"), fullPage: true, animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.goto("/en?q=unpublished-model-query");
  await expect(page.getByTestId(ids.empty)).toBeVisible();
  await expect(page.getByTestId(ids.modelSearch)).toHaveAttribute("href", "/en/models?q=unpublished-model-query");
  await page.screenshot({ path: join(report, "site-search-empty-recovery.png"), fullPage: true, animations: "disabled" });
});

test("mobile pages fit the viewport and unknown sites have a localized recovery", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/zh-cn", "/zh-cn/sites/google-gemini"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  const importPanel = await page.getByTestId(ids.importPanel).boundingBox();
  const endpoint = await page.getByTestId(ids.endpoint("api")).boundingBox();
  expect(importPanel!.y + importPanel!.height).toBeLessThan(endpoint!.y);
  await page.goto("/zh-cn?view=table");
  await expect(page.getByRole("table")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.goto("/en/sites/not-published");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Page not found",
  );
  await expect(page.getByTestId(ids.endpoint("api"))).toHaveCount(0);
});
