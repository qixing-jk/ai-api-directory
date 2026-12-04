import { chromium } from "@playwright/test";
import { resolve } from "node:path";

const out = resolve(".scratch/brand-mark-options");
const browser = await chromium.launch({ headless: true });
try {
  for (const direction of ["self-hosted", "service", "monogram"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 1 });
    const externalRequests = [];
    page.on("request", (request) => {
      if (!request.url().startsWith("file:")) externalRequests.push(request.url());
    });
    await page.goto(`file:///${out.replaceAll("\\", "/")}/${direction}.html`);
    await page.addStyleTag({ content: "*{transition:none!important;animation:none!important}" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(out, `${direction}-light.png`), fullPage: true });
    await page.getByRole("button", { name: "切换深色" }).click();
    await page.screenshot({ path: resolve(out, `${direction}-dark.png`), fullPage: true });
    await page.getByRole("button", { name: "模拟加载失败" }).click();
    await page.screenshot({ path: resolve(out, `${direction}-failure.png`), fullPage: true });
    const metrics = await page.locator(".site .mark.m40").evaluateAll((marks) => ({
      sites: marks.length,
      failed: marks.filter((mark) => mark.classList.contains("broken")).length,
      brokenImages: marks.filter((mark) => [...mark.querySelectorAll("img")].some((image) => !image.complete || image.naturalWidth === 0)).length,
    }));
    if (externalRequests.length) throw new Error(`Preview made external requests: ${externalRequests.join(", ")}`);
    console.log(`${direction}: ${JSON.stringify(metrics)}`);
    await page.close();
  }
} finally {
  await browser.close();
}
