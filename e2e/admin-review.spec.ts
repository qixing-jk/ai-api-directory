import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { adminTestIds as ids } from "../src/components/admin/test-ids";
import { expectAccessible, expectMobileFit } from "./accessibility";

const screenshots = join(process.cwd(), "playwright-report", "phase2-admin");
const batchId = "94c8577a-1464-4363-a6da-8ba8ece1ba25";
const pending = {
  batchId,
  source: "all_api_hub_extension",
  generatedAt: "2026-12-01T08:30:00.000Z",
  status: "pending",
  review: null,
  summary: { riskReviewItems: 0 },
  zeroSecretCheck: true,
  entries: [
    { kind: "site", payload: { siteKey: "phase2-demo", displayName: "Phase Two Demo", origin: "https://api.phase2-demo.example", siteType: "aggregator" } },
    { kind: "endpoint", payload: { endpointKind: "api", origin: "https://api.phase2-demo.example/v1" } },
  ],
};
const approved = { ...pending, status: "approved", review: { reviewedAt: "2026-12-02T04:00:00.000Z", reason: "零密钥校验通过" } };

async function interceptAdmin(page: Page) {
  let reviewed = false;
  await page.route("**/api/admin/status", (route) => route.fulfill({ json: { configured: true } }));
  await page.route("**/api/admin/observations**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      reviewed = true;
      await route.fulfill({ json: { batchId, status: "approved" } });
      return;
    }
    await route.fulfill({ json: {
      batches: [reviewed ? approved : pending],
      stats: { batches: { pending: reviewed ? 0 : 1, approved: reviewed ? 1 : 0, rejected: 0 } },
    } });
  });
}

test("admin authentication gate and pending review workspace", async ({ page }) => {
  await mkdir(screenshots, { recursive: true });
  await interceptAdmin(page);
  await page.goto("/admin");
  await expect(page.getByTestId(ids.authForm)).toBeVisible();
  await page.screenshot({ path: join(screenshots, "01-admin-gate.png"), fullPage: true, animations: "disabled" });
  await page.getByTestId(ids.tokenInput).fill("visual-review-token");
  await page.getByTestId(ids.authSubmit).click();
  await expect(page.getByTestId(ids.batchCard(batchId))).toBeVisible();
  await expect(page.getByText("api.phase2-demo.example", { exact: true })).toBeVisible();
  await expect(page.getByText("12/1/2026")).toHaveCount(0);
  await expect(page.locator("dd").filter({ hasText: "2026年12月1日" })).toBeVisible();
  await expect(page.getByTestId(ids.endpointCopy(`${batchId}-0`))).toBeVisible();
  await page.screenshot({ path: join(screenshots, "02-review-queue.png"), fullPage: true, animations: "disabled" });
  await page.getByTestId(ids.approveButton(batchId)).click();
  await expect(page.getByRole("status")).toContainText("已通过并发布");
  await expect(page.getByTestId(ids.batchCard(batchId))).toHaveCount(0);
  await expect(page.getByTestId(ids.tabPending)).toContainText("0");
  await expect(page.getByText("暂无待审核的候选批次")).toBeVisible();
  await page.screenshot({ path: join(screenshots, "03-review-feedback.png"), fullPage: true, animations: "disabled" });
  await page.getByTestId(ids.tabApproved).click();
  await expect(page.getByTestId(ids.tabApproved)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId(ids.batchCard(batchId))).toBeVisible();
  await expect(page.getByText("零密钥校验通过", { exact: true })).toBeVisible();
  await page.screenshot({ path: join(screenshots, "08-approved-archive.png"), fullPage: true, animations: "disabled" });
});

test("admin login reports rejected token and recovers from review conflict", async ({ page }) => {
  await mkdir(screenshots, { recursive: true });
  await page.route("**/api/admin/status", (route) => route.fulfill({ json: { configured: true } }));
  await page.route("**/api/admin/observations**", async (route) => {
    if (route.request().method() === "POST")
      await route.fulfill({ status: 409, json: { error: "observation_review_conflict" } });
    else if (route.request().headers()["authorization"] === "Bearer invalid-token")
      await route.fulfill({ status: 401, json: { error: "admin_access_denied" } });
    else
      await route.fulfill({ json: { batches: [pending], stats: { batches: { pending: 1, approved: 0, rejected: 0 } } } });
  });
  await page.goto("/admin");
  await page.getByTestId(ids.tokenInput).fill("invalid-token");
  await page.getByTestId(ids.authSubmit).click();
  await expect(page.getByTestId(ids.authError)).toContainText("访问口令无效");
  await page.getByTestId(ids.tokenInput).fill("valid-token");
  await page.getByTestId(ids.authSubmit).click();
  await page.getByTestId(ids.approveButton(batchId)).click();
  await expect(page.locator('p[role="status"]').filter({ hasText: "该候选批次状态已变更" })).toBeVisible();
});

test("handles unconfigured server and 503 login, archive empty state, and rejection dialog", async ({ page }) => {
  await mkdir(screenshots, { recursive: true });
  let configured = false;
  let rejected = false;
  await page.route("**/api/admin/status", (route) => route.fulfill({ json: { configured } }));
  await page.route("**/api/admin/observations**", async (route) => {
    if (route.request().method() === "POST") {
      rejected = true;
      await route.fulfill({ json: { batchId, status: "rejected" } });
    } else if (route.request().headers()["authorization"] === "Bearer temporary") {
      await route.fulfill({ status: 503, json: { error: "observation_review_unavailable" } });
    } else {
      await route.fulfill({ json: {
        batches: rejected ? [{ ...pending, status: "rejected", review: { reviewedAt: "2026-12-02T04:00:00.000Z", reason: "信息不完整" } }] : [pending],
        stats: { batches: { pending: rejected ? 0 : 1, approved: 0, rejected: rejected ? 1 : 0 } },
      } });
    }
  });
  await page.goto("/admin");
  await expect(page.getByTestId(ids.unconfiguredBanner)).toBeVisible();
  await page.screenshot({ path: join(screenshots, "05-admin-unconfigured.png"), fullPage: true, animations: "disabled" });
  configured = true;
  await page.getByRole("button", { name: "重新检查状态" }).click();
  await page.getByTestId(ids.tokenInput).fill("temporary");
  await page.getByTestId(ids.authSubmit).click();
  await expect(page.getByTestId(ids.authError)).toContainText("验证服务暂时不可用");
  await page.getByTestId(ids.tokenInput).fill("valid-token");
  await page.getByTestId(ids.authSubmit).click();
  await expect(page.getByTestId(ids.batchCard(batchId))).toBeVisible();
  await page.getByTestId(ids.rejectButton(batchId)).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: join(screenshots, "06-reject-dialog.png"), fullPage: true, animations: "disabled" });
  await page.getByTestId(ids.rejectConfirm).click();
  await expect(page.getByText("请填写驳回原因", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "信息不完整" }).click();
  await page.getByTestId(ids.rejectConfirm).click();
  await expect(page.getByRole("status")).toContainText("已驳回");
  await page.getByTestId(ids.tabRejected).click();
  await expect(page.getByTestId(ids.batchCard(batchId))).toBeVisible();
  await page.getByTestId(ids.tabApproved).click();
  await expect(page.getByText("暂无已通过的记录")).toBeVisible();
  await page.screenshot({ path: join(screenshots, "07-empty-approved.png"), fullPage: true, animations: "disabled" });
});

test("captures recovery, validation, dark, and mobile admin states", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await mkdir(screenshots, { recursive: true });
  let decisionMode: "conflict" | "failure" | "ok" = "ok";
  let releaseStatusResponse!: () => void;
  const statusResponse = new Promise<void>((resolve) => {
    releaseStatusResponse = resolve;
  });
  await page.route("**/api/admin/status", async (route) => {
    await statusResponse;
    await route.fulfill({ json: { configured: true } });
  });
  await page.route("**/api/admin/observations**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      if (decisionMode === "conflict") await route.fulfill({ status: 409, json: { error: "observation_review_conflict" } });
      else if (decisionMode === "failure") await route.fulfill({ status: 503, json: { error: "unavailable" } });
      else await route.fulfill({ json: { batchId, status: "rejected" } });
    } else if (request.headers()["authorization"] === "Bearer wrong-token") {
      await route.fulfill({ status: 401, json: { error: "admin_access_denied" } });
    } else {
      await route.fulfill({ json: {
        batches: [pending, { ...pending, batchId: `${batchId}-unsafe`, zeroSecretCheck: false }],
        stats: { batches: { pending: 2, approved: 0, rejected: 0 } },
      } });
    }
  });
  await page.goto("/admin");
  await expect(page.getByRole("status")).toBeVisible();
  await expectAccessible(page, "mobile-admin-gate-loading");
  releaseStatusResponse();
  const login = page.getByTestId(ids.authForm);
  const tokenInput = login.getByTestId(ids.tokenInput);
  const submit = login.getByTestId(ids.authSubmit);
  await expect(login).toBeVisible();
  await expect(tokenInput).toBeEditable();
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-admin-gate");
  await tokenInput.fill("wrong-token");
  await submit.click();
  await expect(login.getByTestId(ids.authError)).toBeVisible();
  await expect(tokenInput).toBeEditable();
  await expectAccessible(page, "mobile-admin-gate-error");
  await page.screenshot({ path: join(screenshots, "09-401-wrong-password.png"), fullPage: true });
  await tokenInput.fill("valid-token");
  await submit.click();
  await expect(page.getByTestId(ids.batchCard(`${batchId}-unsafe`))).toBeVisible();
  await expectMobileFit(page);
  await expectAccessible(page, "mobile-review-queue");
  await expect(page.getByTestId(ids.approveButton(`${batchId}-unsafe`))).toBeDisabled();
  await page.screenshot({ path: join(screenshots, "11-zero-secret-fail.png"), fullPage: true });
  decisionMode = "conflict";
  await page.getByTestId(ids.rejectButton(batchId)).click();
  await page.getByTestId(ids.rejectReasonInput).fill("Stale review");
  await page.getByTestId(ids.rejectConfirm).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator('p[role="status"]').filter({ hasText: "该候选批次状态已变更" })).toBeVisible();
  await page.screenshot({ path: join(screenshots, "10-409-conflict.png"), fullPage: true });
  await page.getByTestId(ids.rejectButton(batchId)).click();
  await page.getByTestId(ids.rejectConfirm).click();
  await expect(page.getByText("请填写驳回原因", { exact: true })).toBeVisible();
  await page.screenshot({ path: join(screenshots, "12-reject-validation.png"), fullPage: true });
  await page.getByTestId(ids.rejectReasonInput).fill("Needs more evidence");
  await expect(page.getByText("请填写驳回原因", { exact: true })).toHaveCount(0);
  decisionMode = "failure";
  await page.getByTestId(ids.rejectConfirm).click();
  await expect(page.getByRole("dialog")).toContainText("提交审核结果失败");
  await page.screenshot({ path: join(screenshots, "13-reject-5xx-inline-error.png"), fullPage: true });
  await page.locator("html").evaluate((element) => element.classList.add("dark"));
  await page.screenshot({ path: join(screenshots, "14-dark-mode.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: join(screenshots, "15-mobile-admin.png"), fullPage: true });
});

test("enables approval for a candidate with a derived comparable-price flag", async ({ page }) => {
  const priceBatchId = "d4a05f9c-6202-4b67-b8f4-cbf7dd2f4c37";
  await page.route("**/api/admin/status", (route) => route.fulfill({ json: { configured: true } }));
  await page.route("**/api/admin/observations**", (route) => route.fulfill({ json: {
    batches: [{
      batchId: priceBatchId,
      source: "all_api_hub_extension",
      generatedAt: "2026-12-01T08:30:00.000Z",
      status: "pending",
      review: null,
      summary: { riskReviewItems: 0 },
      zeroSecretCheck: true,
      entries: [{
        kind: "price",
        payload: { billingUnit: "per_1m_tokens", isComparableTokenPrice: true },
      }],
    }],
    stats: { batches: { pending: 1, approved: 0, rejected: 0 } },
  } }));

  await page.goto("/admin");
  await page.getByTestId(ids.tokenInput).fill("valid-token");
  await page.getByTestId(ids.authSubmit).click();
  await expect(page.getByTestId(ids.batchCard(priceBatchId))).toBeVisible();
  await expect(page.getByTestId(ids.approveButton(priceBatchId))).toBeEnabled();
});
