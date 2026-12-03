import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  compareTestIds as ids,
  directoryCompareTestIds as directoryIds,
} from "../src/components/compare/test-ids";
import { directoryTestIds as dirIds } from "../src/components/directory/test-ids";
import { shellTestIds } from "../src/components/shell/test-ids";
import { expectAccessible, expectMobileFit } from "./accessibility";
import { directoryFixture, writeDirectoryFixture } from "./directory-fixture";
import type { PublicDirectoryModelDto } from "../src/contracts/public/directory";

const report = join(process.cwd(), "playwright-report", "phase3-compare");

test.beforeAll(async () => {
  await writeDirectoryFixture();
  await mkdir(report, { recursive: true });
});

test("selects two sites in the directory and opens a shareable comparison", async ({
  page,
}) => {
  await page.goto("/en?select=1");
  const tray = page.getByTestId(directoryIds.tray);
  await expect(tray).toBeVisible();
  await expect(tray.getByTestId(directoryIds.status)).toContainText(
    "0/4 selected",
  );
  await expectAccessible(page, "directory-selection");
  await page.getByTestId(directoryIds.selection("openai")).check();
  await expect(tray.getByTestId(directoryIds.status)).toContainText(
    "1/4 selected",
  );
  await page.screenshot({
    path: join(report, "directory-selection-1-site.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByTestId(directoryIds.selection("groq")).check();
  await expect(page).toHaveURL(/select=1/);
  await expect(page).toHaveURL(/sites=openai,groq/);
  await expect(page.getByTestId(directoryIds.status)).toContainText(
    "Ready to compare 2 sites",
  );
  await expect(
    page.getByTestId(directoryIds.submit).getAttribute("href"),
  ).resolves?.toMatch(/\/en\/compare\?sites=openai(%2C|,)groq/);
  await page.screenshot({
    path: join(report, "directory-selection-2-sites.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByTestId(directoryIds.submit).click();
  await expect(page).toHaveURL(/\/en\/compare\?sites=openai,groq/);
  await expect(page.getByTestId(ids.page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId(ids.page)).toBeVisible();
  const desktop = page.getByTestId(ids.desktopMatrix);
  await expect(desktop.getByTestId(ids.siteColumn("openai"))).toBeVisible();
  await expect(desktop.getByTestId(ids.siteColumn("groq"))).toBeVisible();
  await expect(desktop.getByRole("rowheader", { name: /Lowest input price/ })).toBeVisible();
  await expectAccessible(page, "compare-two-sites");
});

test("blocks a fifth selection and re-enables checkboxes after removal", async ({
  page,
}) => {
  await page.goto("/en?select=1");
  for (const [index, slug] of ["openai", "groq", "siliconflow", "deepseek"].entries()) {
    await page.getByTestId(directoryIds.selection(slug)).check();
    await expect(page.getByTestId(directoryIds.status)).toContainText(
      `${index + 1}/4 selected`,
    );
  }
  const tray = page.getByTestId(directoryIds.tray);
  await expect(tray.getByTestId(directoryIds.status)).toContainText(
    "4/4 selected",
  );
  await expect(page.getByTestId(directoryIds.maxHint)).toBeVisible();
  await expect(page.getByTestId(directoryIds.selection("anthropic"))).toBeDisabled();
  await expect(page.getByTestId(directoryIds.selection("openai"))).toBeEnabled();
  await page.screenshot({
    path: join(report, "directory-selection-4-sites-max.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByTestId(directoryIds.remove("openai")).click();
  await expect(page.getByTestId(directoryIds.selection("anthropic"))).toBeEnabled();
  await expect(page).toHaveURL(/sites=groq,siliconflow,deepseek/);
  await page.goto("/en/compare?sites=openai,siliconflow,groq,deepseek");
  await expect(page.getByTestId(ids.addSite)).toBeDisabled();
});

test("keeps the selection when filters hide it and recovers with show selected", async ({
  page,
}) => {
  await page.goto("/en?select=1&sites=openai,groq");
  await page.getByTestId(dirIds.search).fill("groq.com");
  await page.getByTestId(dirIds.search).press("Enter");
  await expect(page.getByTestId(directoryIds.hiddenNotice)).toContainText(
    "1 selected site is hidden",
  );
  await expect(page.getByTestId(dirIds.row)).toHaveCount(1);
  await page.getByTestId(directoryIds.showSelected).click();
  await expect(page.getByTestId(dirIds.row)).toHaveCount(8);
  await expect(page).not.toHaveURL(/q=/);
  await expect(page.getByTestId(directoryIds.selection("groq"))).toBeChecked();
  await expect(page.getByTestId(directoryIds.selection("openai"))).toBeChecked();
});

test("removes a column, adds it back and copies the canonical link", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/en/compare?sites=openai,siliconflow,groq");
  const desktop = page.getByTestId(ids.desktopMatrix);
  await expect(page.getByTestId(ids.coverageSection)).toContainText(
    "Mixed currency model",
  );
  await expect(desktop.getByTestId(ids.siteColumn("groq"))).toBeVisible();
  await desktop.getByTestId(ids.removeSite("groq")).click();
  await expect(page).toHaveURL(/sites=openai,siliconflow/);
  await expect(desktop.getByTestId(ids.siteColumn("groq"))).toHaveCount(0);
  await expect(desktop.getByTestId(ids.siteColumn("siliconflow"))).toBeFocused();
  await page.getByTestId(ids.addSite).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByTestId(ids.addSiteSearch)).toBeFocused();
  await expect(page.getByTestId(ids.addSiteSearch)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(ids.addSite)).toBeFocused();
  await page.getByTestId(ids.addSite).click();
  await expectAccessible(page, "compare-add-site-dialog");
  await page.getByTestId(ids.addSiteOption("groq")).click();
  await expect(page).toHaveURL(/sites=openai,siliconflow,groq/);
  await expect(page.getByTestId(ids.siteColumn("groq"))).toBeVisible();
  await page.getByTestId(ids.share).click();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  const sharedUrl = new URL(shared);
  const pageUrl = new URL(page.url());
  expect(sharedUrl.pathname).toBe(pageUrl.pathname);
  expect(sharedUrl.search).toBe(pageUrl.search);
});

test("restores selection, filters and capacity across picker history", async ({ page }) => {
  await page.goto("/en/compare?sites=openai,ghost,openai&diff=1&models=shared");
  const picker = page.getByTestId(ids.picker);
  const option = (slug: string) => picker.getByTestId(ids.pickerOption(slug));
  await expect(picker.getByTestId(ids.notice)).toBeVisible();
  await expect(page).toHaveURL(/\?sites=openai&diff=1&models=shared$/);
  await option("groq").click();
  await expect(page).toHaveURL(/sites=openai,groq&diff=1&models=shared$/);
  for (const slug of ["siliconflow", "deepseek"]) {
    await option(slug).click();
    await expect(option(slug)).toHaveAttribute("aria-pressed", "true");
  }
  await expect(option("anthropic")).toBeDisabled();
  await expect(option("anthropic")).toHaveAccessibleDescription(/maximum of 4 sites/i);
  await page.goBack();
  await expect(option("deepseek")).toHaveAttribute("aria-pressed", "false");
  await expect(option("anthropic")).toBeEnabled();
  await page.goForward();
  await expect(option("anthropic")).toBeDisabled();
  await picker.getByTestId(ids.pickerClear).click();
  await expect(page).toHaveURL(/\/en\/compare$/);
  await expect(picker.getByTestId(ids.notice)).toHaveCount(0);
  await page.goBack();
  await expect(option("deepseek")).toHaveAttribute("aria-pressed", "true");
  await page.goForward();
  await option("groq").click();
  await expect(page).toHaveURL(/\?sites=groq$/);
  await expect(picker.getByTestId(ids.notice)).toHaveCount(0);
});

test("focuses the remaining site when removal opens the picker", async ({ page }) => {
  await page.goto("/en/compare?sites=openai,groq&diff=1&models=shared");
  await page.getByTestId(ids.desktopMatrix).getByTestId(ids.removeSite("groq")).click();
  await expect(page).toHaveURL(/sites=openai&diff=1&models=shared$/);
  await expect(page.getByTestId(ids.pickerOption("openai"))).toBeFocused();
});

test("opens directory comparison selection from a model page", async ({ page }) => {
  await page.goto("/en/models/mixed-currency-model");
  await page.getByRole("link", { name: "Compare 2 sites →" }).click();
  await expect(page).toHaveURL(/\/en\?select=1&sites=openai(%2C|,)siliconflow/);
  await expect(page.getByTestId(directoryIds.tray)).toBeVisible();
});

test("explains insufficient, oversized and unknown comparison links", async ({
  page,
}) => {
  await page.goto("/en/compare");
  await expect(page.getByTestId(ids.picker)).toBeVisible();
  await expect(page.getByTestId(ids.pickerSubmit)).toBeDisabled();
  await page.screenshot({
    path: join(report, "compare-picker-empty.png"),
    fullPage: true,
    animations: "disabled",
  });
  await expectAccessible(page, "compare-picker-empty");
  await page.getByTestId(ids.pickerOption("openai")).click();
  await expect(page).toHaveURL(/sites=openai/);
  await expect(page.getByTestId(ids.pickerOption("openai"))).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId(ids.pickerSubmit)).toBeDisabled();
  await page.getByTestId(ids.pickerOption("groq")).click();
  await expect(page.getByTestId(ids.pickerSubmit)).toBeEnabled();
  await page.screenshot({
    path: join(report, "compare-picker-two-selected.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByTestId(ids.pickerSubmit).click();
  await expect(page).toHaveURL(/\/en\/compare\?sites=openai,groq/);
  await expect(page.getByTestId(ids.siteColumn("groq"))).toBeVisible();

  await page.goto(
    "/en/compare?sites=openai,groq,siliconflow,deepseek,anthropic",
  );
  await expect(page).toHaveURL(/sites=openai,groq,siliconflow,deepseek$/);
  await expect(page.getByTestId(ids.page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId(ids.page)).toBeVisible();
  await expect(page.getByTestId(ids.siteColumn("deepseek"))).toBeVisible();
  await expect(page.getByTestId(ids.notice).first()).toContainText(
    "up to 4 sites",
  );
  await page.screenshot({
    path: join(report, "compare-truncated-notice.png"),
    fullPage: true,
    animations: "disabled",
  });
  await expect(page.getByTestId(ids.siteColumn("deepseek"))).toBeVisible();
  await expect(page.getByTestId(ids.siteColumn("anthropic"))).toHaveCount(0);

  await page.goto("/en/compare?sites=openai,ghost,groq");
  await expect(page.getByTestId(ids.notice).first()).toContainText(
    "not published",
  );
  await expect(page.getByTestId(ids.siteColumn("openai"))).toBeVisible();
});

test("shows shared, difference and no-model coverage states honestly", async ({
  page,
}) => {
  await page.goto("/en/compare?sites=openai,groq&models=shared");
  const coverage = page.getByTestId(ids.coverageSection);
  await expect(coverage).toContainText("No model is offered by all selected sites");
  await expect(coverage.getByTestId(ids.coverageShared)).toHaveAttribute(
    "aria-current",
    "page",
  );
  await coverage.getByRole("link", { name: /Show all \d+ models/ }).click();
  await expect(page).not.toHaveURL(/models=shared/);
  await expect(page.getByTestId(ids.coverageRow).first()).toBeVisible();

  await page.goto("/en/compare?sites=openai,groq&diff=1");
  const desktop = page.getByTestId(ids.desktopMatrix);
  await expect(page.getByTestId(ids.diffToggle)).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(
    desktop.getByRole("rowheader", { name: /All API Hub support/ }),
  ).toHaveCount(0);
  await expect(
    desktop.getByRole("rowheader", { name: /Website/ }),
  ).toBeVisible();
  await page.screenshot({
    path: join(report, "compare-differences-only.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByTestId(ids.diffToggle).click();
  await expect(page).not.toHaveURL(/diff=1/);
  await expect(
    desktop.getByRole("rowheader", { name: /All API Hub support/ }),
  ).toBeVisible();

  await page.goto("/en/compare?sites=groq,together-ai");
  await expect(page.getByTestId(ids.notice).first()).toContainText(
    "no published models",
  );
  await expect(page.getByTestId(ids.empty)).toBeVisible();
  await expect(page.getByTestId(ids.summary)).toContainText("0/0");
  await expectAccessible(page, "compare-no-models");
  await page.screenshot({
    path: join(report, "compare-no-models.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("renders published model coverage with currency isolation and three missing states", async ({
  page,
}) => {
  await page.goto("/en/compare?sites=openai,siliconflow,groq");
  await expect(page.getByTestId(ids.notice).last()).toContainText(
    "No conversion or cross-currency ranking is applied",
  );
  const coverage = page.getByTestId(ids.coverageSection);
  await expect(coverage).toContainText("Mixed currency model");
  await expect(
    coverage.getByTestId(ids.coverageCell("openai", "mixed-currency-model")).first(),
  ).toContainText("$0.40");
  await expect(
    coverage.getByTestId(ids.coverageCell("siliconflow", "mixed-currency-model")).first(),
  ).toContainText("2.80");
  await expect(
    coverage.getByTestId(ids.coverageCell("openai", "request-priced")).first(),
  ).toContainText("Not directly comparable");
  await expect(
    coverage.getByTestId(ids.coverageCell("openai", "gpt-no-price")).first(),
  ).toContainText("No public price");
  await expect(
    coverage.getByTestId(ids.coverageCell("groq", "gpt-4-1-mini")).first(),
  ).toContainText("Not offered");
  await expect(coverage).not.toContainText("Lowest");
});

test("captures desktop, mobile, dark and localized comparison states", async ({
  page,
}) => {
  await page.goto("/en/compare?sites=openai,siliconflow");
  await expect(page.getByTestId(ids.page)).toBeVisible();
  await page.screenshot({
    path: join(report, "compare-2-sites-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.goto("/en/compare?sites=openai,siliconflow,groq");
  await expect(page.getByTestId(ids.summary)).toBeVisible();
  await page.screenshot({
    path: join(report, "compare-3-sites-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.goto(
    "/en/compare?sites=openai,siliconflow,groq,anthropic",
  );
  await expect(page.getByTestId(ids.page)).toBeVisible();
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
  await page.goto("/en/compare?sites=openai,siliconflow,groq");
  await expect(page.getByTestId(ids.mobileMatrix)).toBeVisible();
  await expectMobileFit(page);
  await expectAccessible(page, "compare-mobile");
  await page.screenshot({
    path: join(report, "compare-mobile-390.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.screenshot({
    path: join(report, "compare-mobile-390-dark.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.locator("html").evaluate((element) => element.classList.remove("dark"));

  await page.goto("/en?select=1&sites=openai,siliconflow");
  const tray = page.getByTestId(directoryIds.tray);
  const pills = tray.locator("ul");
  await expect(pills).toHaveCSS("flex-basis", "100%");
  await expect(tray.getByTestId(directoryIds.remove("openai"))).toBeVisible();
  await expectMobileFit(page);
  await expectAccessible(
    page,
    "directory-selection-mobile",
    `[data-testid="${directoryIds.tray}"]`,
  );
  await page.screenshot({
    path: join(report, "directory-selection-mobile-390.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("captures matching-currency lowest labels, expands the complete model set, and exposes the download", async ({ page, context }) => {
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
    await page.goto("/en/compare?sites=openai,siliconflow");
    const coverage = page.getByTestId(ids.coverageSection);
    await expect(coverage.getByTestId(ids.coverageShowMore)).toBeVisible();
    await coverage.getByTestId(ids.coverageShowMore).click();
    expect(await coverage.getByTestId(ids.coverageRow).count()).toBeGreaterThan(60);
    const download = page.getByTestId(ids.download);
    await expect(download).toHaveAttribute("download", "site-comparison-public-data.json");
    const dataUri = await download.getAttribute("href");
    expect(dataUri).toContain("data:application/json");
    const downloaded = JSON.parse(decodeURIComponent(dataUri!.split(",")[1]!));
    expect(downloaded.sites.map(({ slug }: { slug: string }) => slug)).toEqual([
      "openai",
      "siliconflow",
    ]);
    await page.goto("/en/compare?sites=openai,siliconflow,groq,deepseek");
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
  const noJsContext = await context.browser()!.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const noJs = await noJsContext.newPage();
  await noJs.goto(new URL("/en/compare?sites=openai,siliconflow&diff=1", page.url()).toString());
  await expect(noJs.getByTestId(ids.mobileMatrix)).toBeAttached();
  await expect(noJs.getByTestId(ids.removeSite("siliconflow")).first()).toHaveAttribute(
    "href",
    /sites=openai/,
  );
  const diffLink = noJs.getByTestId(ids.diffToggle);
  const diffHref = await diffLink.getAttribute("href");
  expect(diffHref).not.toBeNull();
  await noJs.evaluate((href) => window.location.assign(href!), diffHref);
  await expect(noJs).not.toHaveURL(/diff=1/);
  await noJs.close();
  await noJsContext.close();
});
