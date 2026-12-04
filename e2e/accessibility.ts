import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

export async function expectAccessible(
  page: Page,
  state: string,
  selector?: string,
) {
  await test.step(`Scan ${state} with axe`, async () => {
    await page.evaluate(() => document.fonts.ready);
    const builder = new AxeBuilder({ page });
    if (selector) builder.include(selector);
    const { violations } = await builder.analyze();
    const findings = violations.map(({ id, impact, nodes }) => ({
      id,
      impact,
      nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    }));
    await test.info().attach(`axe-${state}`, {
      body: JSON.stringify(findings, null, 2),
      contentType: "application/json",
    });
    expect.soft(
      findings.filter(({ impact }) => impact === "critical" || impact === "serious"),
      `Accessibility violations in ${state}`,
    ).toEqual([]);
  });
}

export async function expectMobileFit(page: Page) {
  await expect.poll(() => page.evaluate(
    () => document.documentElement.scrollWidth,
  )).toBeLessThanOrEqual(390);
}
