import { expect, test } from "@playwright/test";

test("unpublished site slugs return a localized not-found response", async ({ page }) => {
  const missingResponse = await page.goto("/zh-cn/sites/phase2-rejected-site");

  expect(missingResponse?.status()).toBe(404);
  await expect(page.locator("body")).toContainText("页面不存在");

  const publishedResponse = await page.goto("/zh-cn/sites/openai");

  expect(publishedResponse?.status()).toBe(200);
  await expect(page.locator("main")).toBeVisible();
});
