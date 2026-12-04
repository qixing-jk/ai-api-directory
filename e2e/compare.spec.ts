import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  compareTestIds as ids,
  directoryCompareTestIds as directoryIds,
} from "../src/components/compare/test-ids";
import { shellTestIds } from "../src/components/shell/test-ids";
import { expectAccessible, expectMobileFit } from "./accessibility";
import { directoryFixture, writeDirectoryFixture } from "./directory-fixture";
import type { PublicDirectoryModelDto } from "../src/contracts/public/directory";

const report = join(process.cwd(), "playwright-report", "phase4-compare");

test.beforeAll(async () => {
  await writeDirectoryFixture();
  await mkdir(report, { recursive: true });
});

test("builds a comparison from an empty workspace through one and two sites", async ({
  page,
}) => {
  await page.goto("/en/compare");
  await expect(page.getByTestId(ids.workspaceEmpty)).toBeVisible();
  await expect(page.getByTestId(ids.slotPickerTrigger(0))).toBeVisible();
  const preset = page.getByTestId(ids.preset(["openai", "google-gemini"]));
  await expect(preset).toBeVisible();
  await expect(preset).toContainText("1 shared model");
  await expect(page.getByTestId(ids.slotSearch(0))).toBeFocused();
  await expect(page.getByTestId(ids.desktopMatrix)).toHaveCount(0);
  await expectAccessible(page, "compare-empty-workspace");
  await page.screenshot({
    path: join(report, "compare-empty-autofocus-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(ids.slotPickerPanel(0))).toHaveCount(0);
  await page.screenshot({
    path: join(report, "compare-empty-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByTestId(ids.slotPickerTrigger(0)).click();

  const search = page.getByTestId(ids.slotSearch(0));
  await expect(search).toBeFocused();
  await search.fill("open");
  await page.getByTestId(ids.slotOption(0, "openai")).click();
  await expect(page).toHaveURL(/\/en\/compare\?sites=openai$/);
  await expect(page.getByTestId(ids.oneSiteGuide)).toBeVisible();
  const desktop = page.getByTestId(ids.desktopMatrix);
  await expect(desktop.getByTestId(ids.siteColumn("openai"))).toBeVisible();
  await expect(page.getByTestId(ids.summary)).toContainText("1/4");
  await expect(page.getByTestId(ids.slotSearch(1))).toBeFocused();
  await page.screenshot({
    path: join(report, "compare-one-site-autofocus-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: join(report, "compare-one-site-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByTestId(ids.slotPickerTrigger(1)).click();
  await expect(page.getByTestId(ids.slotSearch(1))).toBeFocused();
  await page.getByTestId(ids.slotSearch(1)).fill("google");
  await page.getByTestId(ids.slotOption(1, "google-gemini")).click();
  await expect(page).toHaveURL(/\/en\/compare\?sites=openai,google-gemini$/);
  await expect(desktop.getByTestId(ids.siteColumn("google-gemini"))).toBeVisible();
  await expect(page.getByTestId(ids.oneSiteGuide)).toHaveCount(0);
  await expect(page.getByTestId(ids.diffToggle)).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(page).toHaveTitle(/Compare/);
  await expectAccessible(page, "compare-two-sites");

  await expect(async () => {
    await page.getByTestId(ids.diffToggle).click();
    await expect(page).toHaveURL(/diff=1/, { timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByTestId(ids.diffToggle)).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByTestId(ids.diffHidden)).toBeVisible();
});

test("swaps, reorders and removes columns without leaving the workspace", async ({
  page,
}) => {
  await page.goto("/en/compare?sites=openai,google-gemini,anthropic");
  await expect(page.getByTestId(ids.slot(0))).toContainText("OpenAI");

  await page.getByTestId(ids.slotMoveRight(0)).click();
  await expect(page).toHaveURL(/sites=google-gemini,openai,anthropic/);
  await expect(page.getByTestId(ids.slot(0))).toContainText("Google Gemini");
  await expect(page.getByTestId(ids.slotMoveLeft(0))).toBeDisabled();
  await expect(page.getByTestId(ids.slotMoveRight(2))).toBeDisabled();

  await page.getByTestId(ids.slotSwap(0)).click();
  await expect(page.getByTestId(ids.slotSearch(0))).toBeFocused();
  await page.getByTestId(ids.slotSearch(0)).fill("deepseek");
  await page.getByTestId(ids.slotOption(0, "deepseek")).click();
  await expect(page).toHaveURL(/sites=deepseek,openai,anthropic/);
  await expect(page.getByTestId(ids.slot(0))).toContainText("DeepSeek");

  await page.getByTestId(ids.slotRemove(0)).click();
  await expect(page).toHaveURL(/sites=openai,anthropic$/);
  await expect(page.getByTestId(ids.slot(0))).toContainText("OpenAI");
  await expect(page.getByTestId(ids.siteColumn("deepseek"))).toHaveCount(0);
});

test("shows every official model provider in the four comparison columns", async ({ page }) => {
  await page.goto("/en/compare?sites=openai,google-gemini,anthropic,deepseek");
  await expect(page.getByTestId(ids.slot(3))).toBeVisible();
  await expect(page.getByTestId(ids.slotPickerTrigger(4))).toHaveCount(0);
  await expect(page.getByTestId(ids.diffToggle)).toBeVisible();

  await page.goto("/en/compare?sites=openai,anthropic,google-gemini,deepseek");
  await expect(page.getByTestId(ids.slot(3))).toContainText("DeepSeek");
  await expect(page.getByTestId(ids.notice).first()).not.toContainText(
    "up to 4 sites",
  );
});

test("keeps 390px slot pickers inside the viewport and mobile imports compact", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/compare?sites=openai,google-gemini");
  await expect(page.getByTestId(ids.slot(1))).toContainText("1 model · 1 comparable");

  const category = page.getByTestId(ids.slot(1)).getByText("Model provider");
  const stat = page.getByTestId(ids.slot(1)).getByText(/1 model · 1 comparable/);
  await expect(category).toBeVisible();
  await expect(stat).toBeVisible();
  const categoryBox = await category.boundingBox();
  const statBox = await stat.boundingBox();
  expect(categoryBox).not.toBeNull();
  expect(statBox).not.toBeNull();
  expect(statBox!.y).toBeGreaterThanOrEqual(categoryBox!.y + categoryBox!.height - 1);

  await page.getByTestId(ids.slotSwap(1)).click();
  const rightPanel = page.getByTestId(ids.slotPickerPanel(1));
  await expect(rightPanel).toBeVisible();
  const rightBox = await rightPanel.boundingBox();
  expect(rightBox!.x).toBeGreaterThanOrEqual(0);
  expect(rightBox!.x + rightBox!.width).toBeLessThanOrEqual(391);
  await page.keyboard.press("Escape");

  await page.getByTestId(ids.slotPickerTrigger(2)).click();
  const leftPanel = page.getByTestId(ids.slotPickerPanel(2));
  await expect(leftPanel).toBeVisible();
  const leftBox = await leftPanel.boundingBox();
  expect(leftBox!.x).toBeGreaterThanOrEqual(0);
  expect(leftBox!.x + leftBox!.width).toBeLessThanOrEqual(391);
  await page.screenshot({
    path: join(report, "compare-mobile-slot-picker-390.png"),
    fullPage: false,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");

  const importButton = page.locator(
    `[data-testid="${ids.importSite("openai")}"]:visible`,
  ).first();
  await expect(importButton).toContainText("Import");
  const importBox = await importButton.boundingBox();
  expect(importBox!.x).toBeGreaterThanOrEqual(0);
  expect(importBox!.x + importBox!.width).toBeLessThanOrEqual(391);
  await expectMobileFit(page);
});

test("redirects the retired directory selection link into the workspace", async ({
  page,
}) => {
  await page.goto("/en?select=1&sites=openai,anthropic");
  await expect(page).toHaveURL(/\/en\/compare\?sites=openai,anthropic$/);
  await expect(page.getByTestId(ids.page)).toBeVisible();
  await page.goto("/en?sites=google-gemini");
  await expect(page).toHaveURL(/\/en\/compare\?sites=google-gemini$/);
});

test("links the directory, site detail and model page directly into the workspace", async ({
  page,
}) => {
  await page.goto("/en");
  await expect(page.getByTestId(directoryIds.addSite("openai"))).toHaveAttribute(
    "href",
    "/en/compare?sites=openai",
  );
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByTestId("directory-compare-tray")).toHaveCount(0);
  await page.getByTestId(directoryIds.addSite("openai")).click();
  await expect(page).toHaveURL(/\/en\/compare\?sites=openai$/);
  await expect(page.getByTestId(ids.slot(0))).toContainText("OpenAI");

  await page.goto("/en/sites/openai");
  await expect(page.getByTestId(directoryIds.relation)).toHaveAttribute(
    "href",
    "/en/compare?sites=openai",
  );

  await page.goto("/en/models/mixed-currency-model");
  const compareLink = page.getByRole("link", { name: /Compare 2 sites/ }).first();
  await expect(compareLink).toHaveAttribute(
    "href",
    /\/en\/compare\?sites=openai(%2C|,)google-gemini$/,
  );
  await compareLink.click();
  await expect(page).toHaveURL(/\/en\/compare\?sites=openai,google-gemini$/);
  await expect(page.getByTestId(ids.slot(1))).toContainText("Google Gemini");
});

test("collapses identical groups, exposes hints and searches model coverage", async ({
  page,
}) => {
  await page.goto("/en/compare?sites=openai,google-gemini,anthropic&diff=1");
  const desktop = page.getByTestId(ids.desktopMatrix);
  await expect(
    desktop.getByRole("rowheader", { name: /All API Hub support/ }),
  ).toHaveCount(0);
  await expect(
    desktop.getByRole("rowheader", { name: /Website/ }),
  ).toBeVisible();
  await expect(page.getByTestId(ids.diffHidden)).toContainText("hidden");

  const hint = page.getByTestId(ids.hint("lowestInput")).first();
  await hint.click();
  await expect(hint).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("note")).toContainText(/cheapest model may differ/i);
  await page.keyboard.press("Escape");

  const collapsed = page.getByTestId(ids.collapsedGroup("verification"));
  if (await collapsed.count()) {
    await collapsed.click();
    await expect(
      desktop.getByRole("rowheader", { name: /Last reviewed/ }),
    ).toBeVisible();
  }

  const coverage = page.getByTestId(ids.coverageSection);
  const search = coverage.getByTestId(ids.coverageSearch);
  await search.fill("mixed-currency-model");
  await expect(coverage.locator("table").getByTestId(ids.coverageRow)).toHaveCount(1);
  await expect(coverage).toContainText("Mixed currency model");
  await search.fill("no-such-model");
  await expect(coverage).toContainText("No matching models");
  await search.fill("");
  await expectAccessible(page, "compare-differences-and-coverage");
});

test("renders published coverage with isolated currencies and honest missing states", async ({
  page,
}) => {
  await page.goto("/en/compare?sites=openai,google-gemini,anthropic");
  await expect(page.getByTestId(ids.notice).last()).toContainText(
    "No conversion or cross-currency ranking is applied",
  );
  const coverage = page.getByTestId(ids.coverageSection);
  await expect(coverage).toContainText("Mixed currency model");
  await expect(
    coverage.getByTestId(ids.coverageCell("openai", "mixed-currency-model")).first(),
  ).toContainText("$0.40");
  await expect(
    coverage.getByTestId(ids.coverageCell("google-gemini", "mixed-currency-model")).first(),
  ).toContainText("2.80");
  await expect(
    coverage.getByTestId(ids.coverageCell("openai", "request-priced")).first(),
  ).toContainText("Not directly comparable");
  await expect(
    coverage.getByTestId(ids.coverageCell("openai", "gpt-no-price")).first(),
  ).toContainText("No public price");
  await expect(
    coverage.getByTestId(ids.coverageCell("anthropic", "gpt-4-1-mini")).first(),
  ).toContainText("Not offered");
  await expect(coverage).not.toContainText("Lowest");
  await coverage.getByTestId(ids.coverageShared).click();
  await expect(page).toHaveURL(/models=shared/);
});

test("exports the selected public data and still serves links without JavaScript", async ({
  page,
  context,
}) => {
  await page.goto("/en/compare?sites=openai,google-gemini");
  const download = page.getByTestId(ids.download);
  await expect(download).toHaveAttribute(
    "download",
    "site-comparison-public-data.json",
  );
  const dataUri = await download.getAttribute("href");
  expect(dataUri).toContain("data:application/json");
  const downloaded = JSON.parse(decodeURIComponent(dataUri!.split(",")[1]!));
  expect(downloaded.sites.map(({ slug }: { slug: string }) => slug)).toEqual([
    "openai",
    "google-gemini",
  ]);

  const noJsContext = await context.browser()!.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const noJs = await noJsContext.newPage();
  await noJs.goto(
    new URL("/en/compare?sites=openai,google-gemini&diff=1", page.url()).toString(),
  );
  await expect(noJs.getByTestId(ids.mobileMatrix)).toBeAttached();
  await expect(
    noJs.getByTestId(ids.slotRemove(1)).first(),
  ).toHaveAttribute("href", /sites=openai/);
  const diffLink = noJs.getByTestId(ids.diffToggle);
  const diffHref = await diffLink.getAttribute("href");
  expect(diffHref).not.toBeNull();
  await noJs.evaluate((href) => window.location.assign(href!), diffHref);
  await expect(noJs).not.toHaveURL(/diff=1/);
  await noJs.close();
  await noJsContext.close();
});

test("captures light, dark, localized and 390px two-site focus states", async ({
  page,
}) => {
  await page.goto("/en/compare?sites=openai,google-gemini");
  await expect(page.getByTestId(ids.page)).toBeVisible();
  await page.screenshot({
    path: join(report, "compare-2-sites-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.goto("/en/compare?sites=openai,google-gemini,anthropic");
  await expect(page.getByTestId(ids.summary)).toBeVisible();
  await page.screenshot({
    path: join(report, "compare-3-sites-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.goto(
    "/en/compare?sites=openai,google-gemini,anthropic,deepseek",
  );
  await expect(page.getByTestId(ids.page)).toBeVisible();
  await expect(page.getByTestId(ids.slot(3))).toContainText("DeepSeek");
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.screenshot({
    path: join(report, "compare-4-sites-dark.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.locator("html").evaluate((element) => element.classList.remove("dark"));

  await page.getByTestId(shellTestIds.localeMenuTrigger).click();
  await page.getByTestId(shellTestIds.localeMenuOption("zh-cn")).click();
  await expect(page).toHaveURL(/\/zh-cn\/compare\?sites=openai/);
  await expect(page.getByTestId(ids.page)).toContainText("对比站点");
  await page.screenshot({
    path: join(report, "compare-zh-cn-light.png"),
    fullPage: true,
    animations: "disabled",
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/compare?sites=openai,google-gemini,anthropic");
  await expect(page.getByTestId(ids.mobileMatrix)).toBeVisible();
  await expect(page.getByTestId(ids.mobilePairBar)).toBeVisible();
  await expectMobileFit(page);
  await expectAccessible(page, "compare-mobile");
  await page.screenshot({
    path: join(report, "compare-mobile-390.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByTestId(ids.pairTrigger(0)).click();
  await page.getByTestId(ids.pairOption(0, "anthropic")).click();
  await expect(page.getByTestId(ids.mobileSiteColumn("anthropic"))).toBeVisible();
  await expect(page.getByTestId(ids.mobileSiteColumn("openai"))).toHaveCount(0);
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: "header { display: none !important; }" });
  await page.screenshot({
    path: join(report, "compare-mobile-pair-dark-390.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.locator("html").evaluate((element) => element.classList.remove("dark"));
});

test("labels matching-currency lowest prices and expands the complete coverage set", async ({
  page,
}) => {
  const appendModel = (models: unknown[], model: PublicDirectoryModelDto) => {
    models.push(model);
  };
  const openai = directoryFixture.projection.records[0]!.site;
  const originalModels = openai.models!.slice();
  const siliconflow = directoryFixture.projection.records[1]!.site;
  const originalSiliconflowModels = siliconflow.models!.slice();
  const lowestPrice = {
    currency: "USD",
    billingUnit: "per_1m_tokens",
    inputPer1M: 0.4,
    outputPer1M: 1.6,
    isComparableTokenPrice: true,
    observedAt: "2026-12-01T00:00:00.000Z",
    evidenceLevel: "listed",
  } satisfies NonNullable<PublicDirectoryModelDto["price"]>;
  appendModel(openai.models!, {
    modelKey: "lowest-fixture",
    displayName: "Lowest fixture",
    family: "Fixture",
    capabilities: ["text"],
    routeModelId: "lowest-fixture-openai",
    price: lowestPrice,
  });
  appendModel(siliconflow.models!, {
    modelKey: "lowest-fixture",
    displayName: "Lowest fixture",
    family: "Fixture",
    capabilities: ["text"],
    routeModelId: "lowest-fixture-siliconflow",
    price: { ...lowestPrice, inputPer1M: 0.5 },
  });
  try {
    for (let index = 0; index < 61; index += 1) {
      appendModel(openai.models!, {
        modelKey: `coverage-fixture-${index}`,
        displayName: `Coverage fixture ${index}`,
        family: "Fixture",
        capabilities: ["text"],
        routeModelId: `coverage-fixture-${index}`,
      });
    }
    await writeDirectoryFixture();
    await page.goto("/en/compare?sites=openai,google-gemini");
    const coverage = page.getByTestId(ids.coverageSection);
    await expect(coverage.getByTestId(ids.coverageShowMore)).toBeVisible();
    await coverage.getByTestId(ids.coverageShowMore).click();
    expect(
      await coverage.locator("table").getByTestId(ids.coverageRow).count(),
    ).toBeGreaterThan(60);
    await page.goto("/en/compare?sites=openai,google-gemini,anthropic,deepseek");
    await expect(page.getByTestId(ids.coverageSection)).toContainText("Lowest");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId(ids.coverageSection)).toContainText("Lowest");
    await page.screenshot({
      path: join(report, "compare-lowest-labels.png"),
      fullPage: true,
      animations: "disabled",
    });
  } finally {
    openai.models = originalModels;
    siliconflow.models = originalSiliconflowModels;
    await writeDirectoryFixture();
  }
});
