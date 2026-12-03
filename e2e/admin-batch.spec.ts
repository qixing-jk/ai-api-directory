import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { adminTestIds as ids } from "../src/components/admin/test-ids";
import { shellTestIds } from "../src/components/shell/test-ids";

const screenshots = join(process.cwd(), "playwright-report", "phase3-admin");
const makeBatches = (length: number) => Array.from({ length }, (_, index) => {
  const batchId = `94c8577a-1464-4363-a6da-${String(index).padStart(12, "0")}`;
  const domain = `relay-${String(index + 1).padStart(2, "0")}.example`;
  return {
    batchId, source: "all_api_hub_extension", status: "pending", review: null,
    generatedAt: "2026-12-01T08:30:00Z", zeroSecretCheck: index !== 2,
    summary: { siteCandidates: 1, endpointCandidates: 1, modelCandidates: 2, modelRouteCandidates: 0, priceCandidates: 2, riskReviewItems: index === 1 ? 2 : 0 },
    display: { domain, names: [domain], siteTypes: ["aggregator"], endpoints: [{ kind: "api", url: `https://${domain}/v1` }] },
  };
});
const fixture = makeBatches(24);
const id = (index: number) => fixture[index].batchId;

async function capture(page: Page, name: string) {
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({
    path: join(screenshots, name + ".png"),
    animations: "disabled",
    style: "nextjs-portal { visibility: hidden; }",
  });
}

async function expectSearchHintFits(page: Page) {
  const overflow = await page.getByTestId(ids.searchInput).evaluate((input: HTMLInputElement) => {
    const probe = input.cloneNode() as HTMLInputElement;
    probe.style.cssText = `position:absolute;visibility:hidden;width:${input.getBoundingClientRect().width}px`;
    probe.value = input.placeholder;
    input.after(probe);
    const overflow = probe.scrollWidth - probe.clientWidth;
    probe.remove();
    return overflow;
  });
  expect(overflow).toBeLessThanOrEqual(1);
}

async function expectSelectionRingContrast(page: Page, batchId: string) {
  const result = await page.getByTestId(ids.batchCard(batchId)).evaluate((card) => {
    const boxShadow = getComputedStyle(card).boxShadow;
    const shadowColor = boxShadow.match(/((?:rgba?|oklab)\([^)]*\))\s+0px 0px 0px 1px inset/)?.[1];
    if (!shadowColor) throw new Error(`Selected batch card has no visible ring shadow: ${boxShadow}`);

    const backgroundColor = getComputedStyle(card).backgroundColor;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.fillStyle = backgroundColor;
    context.fillRect(0, 0, 1, 1);
    const surface = context.getImageData(0, 0, 1, 1).data;
    context.fillStyle = shadowColor;
    context.fillRect(0, 0, 1, 1);
    const ring = context.getImageData(0, 0, 1, 1).data;

    function luminance([red, green, blue]: Uint8ClampedArray) {
      const linear = [red, green, blue].map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    }

    const surfaceLuminance = luminance(surface);
    const ringLuminance = luminance(ring);
    return {
      contrast: (Math.max(surfaceLuminance, ringLuminance) + 0.05) /
        (Math.min(surfaceLuminance, ringLuminance) + 0.05),
      boxShadow,
      shadowColor,
      backgroundColor,
    };
  });
  expect(result.contrast, JSON.stringify(result)).toBeGreaterThanOrEqual(3);
}

type MockRequest = { decision: "approve" | "reject"; items: { batchId: string; reason: string }[] };
type MockResult =
  | { batchId: string; ok: true; status: "approved" | "rejected" }
  | { batchId: string; ok: false; statusCode: 409 | 422 | 503 };

async function mockQueue(page: Page, handleDecision?: (input: MockRequest, token: string | undefined) =>
  { status?: number; json: { results?: MockResult[]; error?: string } } | "offline" | void,
  batches = fixture, reviewed = new Map<string, { status: "approved" | "rejected"; reason: string }>()) {
  await page.route("**/api/admin/status", (route) => route.fulfill({ json: { configured: true } }));
  await page.route("**/api/admin/observations**", async (route) => {
    if (route.request().method() === "POST") {
      const input: MockRequest = route.request().postDataJSON();
      const response = handleDecision?.(input, route.request().headers().authorization) ?? {
        json: { results: input.items.map(({ batchId }): MockResult => ({
          batchId, ok: true, status: input.decision === "approve" ? "approved" : "rejected",
        })) },
      };
      if (response === "offline") return route.abort("internetdisconnected");
      for (const item of response.json.results ?? []) {
        if (item.ok || item.statusCode === 409) reviewed.set(item.batchId, {
          status: item.ok ? item.status : "rejected",
          reason: input.items.find(({ batchId }) => batchId === item.batchId)?.reason ?? "",
        });
      }
      return route.fulfill(response);
    }
    const params = new URL(route.request().url()).searchParams;
    const all = batches.map((batch) => {
      const review = reviewed.get(batch.batchId);
      return review ? { ...batch, status: review.status, review: { ...review, reviewedAt: batch.generatedAt } } : batch;
    }).filter((batch) => batch.status === (params.get("status") ?? "pending"));
    const matches = all.filter(() => !params.has("kind") || params.get("kind")?.includes("price"))
      .filter((batch) => params.get("risk") !== "has_risk" || batch.summary.riskReviewItems > 0);
    const visible = params.has("only") ? matches.filter(({ batchId }) => params.get("only")?.split(",").includes(batchId)) : matches;
    const pageSize = Number(params.get("pageSize") ?? 20);
    const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
    const pageNumber = Math.min(Number(params.get("page") ?? 1), totalPages);
    return route.fulfill({ json: {
      batches: visible.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
      stats: { batches: { pending: batches.length - reviewed.size,
        approved: [...reviewed.values()].filter(({ status }) => status === "approved").length,
        rejected: [...reviewed.values()].filter(({ status }) => status === "rejected").length }, filteredTotal: visible.length },
      ...(params.has("reconcile") && { reconciled: Object.fromEntries(batches
        .filter(({ batchId }) => params.get("reconcile")?.split(",").includes(batchId))
        .map(({ batchId }) => [batchId, reviewed.get(batchId) ?? { status: "pending" }])) }),
      pagination: { page: pageNumber, pageSize, totalPages, hasPrevPage: pageNumber > 1, hasNextPage: pageNumber < totalPages },
      matchingSelection: matches.filter((item) => params.get("selection")?.split(",").includes(item.batchId)).map((item) => item.batchId),
    } });
  });
}

async function rejectSelection(page: Page, reason: string) {
  await page.getByTestId(ids.batchRejectOpen).click();
  await page.getByTestId(ids.batchRejectSharedInput).fill(reason);
  await page.getByTestId(ids.batchRejectConfirm).click();
  await expect(page.getByTestId(ids.batchReceipt)).toBeVisible();
}

for (const subset of ["selected", "failed"] as const) {
  test("confirms exactly the cross-page " + subset + " subset", async ({ page }) => {
    let fail = subset === "failed";
    const submitted: string[] = [];
    await mockQueue(page, ({ items }) => {
      if (fail) return { json: { results: items.map(({ batchId }) => ({ batchId, ok: false, statusCode: 503 })) } };
      submitted.push(...items.map(({ batchId }) => batchId));
    });
    await login(page);
    await page.getByTestId(ids.selectAllPage).click();
    const selectedCard = page.getByTestId(ids.batchCard(id(0)));
    await expect(selectedCard).toHaveClass(/ring-1/);
    await expect(selectedCard).not.toHaveClass(/border-l/);
    await expectSelectionRingContrast(page, id(0));
    await page.getByTestId(ids.paginationNext).click();
    await page.getByTestId(ids.batchCheckbox(id(22))).click();
    if (fail) {
      await rejectSelection(page, "Needs review");
      fail = false;
      await page.getByTestId(ids.batchReceiptFilterFailed).click();
    } else {
      await page.getByTestId(ids.batchDockOnly).click();
    }
    const expected = [...fixture.slice(0, 20), fixture[22]].map(({ batchId }) => batchId);
    await page.getByTestId(ids.selectAllFiltered).click();
    await expect(page.getByRole("dialog")).toContainText("21");
    await page.getByTestId(ids.selectFilteredConfirm).click();
    await rejectSelection(page, "Reviewed subset");
    await expect.poll(() => submitted.length).toBeGreaterThanOrEqual(expected.length);
    expect(submitted).toEqual(expected);
  });
}

test("requires a new confirmation after leaving batch reauthentication", async ({ page }) => {
  const requests: MockRequest[] = [];
  await mockQueue(page, (input) => {
    requests.push(input);
    if (requests.length === 2) return { status: 403, json: { error: "expired" } };
  });
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(11))).press("Shift+Space");
  await page.getByTestId(ids.batchRejectOpen).click();
  await page.getByTestId(ids.batchRejectSharedInput).fill("Retain this draft");
  await page.getByTestId(ids.batchRejectConfirm).click();
  await page.getByTestId(ids.reauthExit).click();
  await page.getByTestId(ids.tokenInput).fill("renewed");
  await page.getByTestId(ids.authSubmit).click();
  await expect(page.getByTestId(ids.batchReceiptGroup("completed")).locator("li")).toHaveCount(10);
  await page.getByTestId(ids.batchRejectOpen).click();
  await expect(page.getByTestId(ids.batchRejectSharedInput)).toHaveValue("Retain this draft");
  expect(requests).toHaveLength(2);
  await page.getByTestId(ids.batchRejectConfirm).click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests[2]).toEqual(requests[1]);
});

test("invalidates the confirmation after history narrows the review scope", async ({ page }) => {
  const submitted: string[] = [];
  await mockQueue(page, ({ items }) => { submitted.push(...items.map(({ batchId }) => batchId)); });
  await login(page, "/admin?risk=has_risk");
  await page.getByTestId(ids.filterRisk).selectOption("all");
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(1))).click();
  await page.getByTestId(ids.batchRejectOpen).click();
  await page.getByTestId(ids.batchRejectSharedInput).fill("Reviewed");
  await page.goBack();
  await expect(page).toHaveURL(/risk=has_risk/);
  await expect(page.getByTestId(ids.batchRejectConfirm)).toHaveCount(0);
  await rejectSelection(page, "Reviewed narrowed scope");
  expect(submitted).toEqual([id(1)]);
});

test("reconciles lost responses by original ID before retrying with the frozen reason", async ({ page }) => {
  const requests: MockRequest[] = [];
  const reviewed = new Map<string, { status: "rejected"; reason: string }>();
  await mockQueue(page, (input) => {
    requests.push(input);
    if (requests.length === 1) {
      reviewed.set(id(0), { status: "rejected", reason: input.items[0].reason });
      return "offline";
    }
  }, fixture, reviewed);
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(1))).click();
  await rejectSelection(page, "Original reason");
  await page.getByTestId(ids.filterRisk).selectOption("has_risk");
  await page.getByTestId(ids.batchReceiptRefresh).click();
  await expect(page.getByTestId(ids.batchReceiptGroup("completed")).locator("li")).toHaveCount(1);
  await expect(page.getByTestId(ids.batchReceiptRetry)).toContainText("(1)");
  await page.getByTestId(ids.batchReceiptRetry).click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1].items).toEqual([{ batchId: id(1), reason: "Original reason" }]);
});

test("counts confirmed cross-page chunks once when the next response is lost", async ({ page }) => {
  let calls = 0;
  await mockQueue(page, () => { if (++calls === 2) return "offline"; });
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(9))).press("Shift+Space");
  await page.getByTestId(ids.paginationNext).click();
  await page.getByTestId(ids.batchCheckbox(id(20))).click();
  await rejectSelection(page, "Cross-page review");
  await expect(page.getByTestId(ids.tabPending)).toContainText("14");
  await expect(page.getByTestId(ids.tabRejected)).toContainText("10");
  await page.getByTestId(ids.batchReceiptRetry).click();
  await expect(page.getByTestId(ids.tabRejected)).toContainText("11");
});

test("keeps a publication block after closing the receipt", async ({ page }) => {
  await mockQueue(page, () => ({ json: { results: [{ batchId: id(0), ok: false, statusCode: 422 }] } }));
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchApproveOpen).click();
  await page.getByTestId(ids.batchApproveConfirm).click();
  await page.getByTestId(ids.batchReceiptClose).click();
  await expect(page.getByTestId(ids.approveButton(id(0)))).toBeDisabled();
  await expect(page.getByTestId(ids.batchApproveOpen)).toBeDisabled();
  await expect(page.getByTestId(ids.rejectButton(id(0)))).toBeEnabled();
});

for (const tab of [ids.tabApproved, ids.tabRejected]) {
  test("dismisses the receipt on " + tab, async ({ page }) => {
    await mockQueue(page);
    await login(page);
    await page.getByTestId(ids.batchCheckbox(id(0))).click();
    await rejectSelection(page, "Review complete");
    await page.getByTestId(tab).click();
    await expect(page.getByTestId(ids.batchReceiptClose)).toBeEnabled();
    await page.getByTestId(ids.batchReceiptClose).click();
    await expect(page.getByTestId(ids.batchReceipt)).toHaveCount(0);
  });
}

test("restores a single rejection draft after reauthentication", async ({ page }) => {
  const submitted: string[] = [];
  await mockQueue(page);
  await page.route("**/" + id(0) + "/decision", (route) => {
    submitted.push(route.request().postDataJSON().reason);
    return route.fulfill({ status: submitted.length === 1 ? 401 : 200, json: {} });
  });
  await login(page);
  await page.getByTestId(ids.rejectButton(id(0))).click();
  await page.getByTestId(ids.rejectReasonInput).fill("Keep this single reason");
  await page.getByTestId(ids.rejectConfirm).click();
  await page.getByTestId(ids.reauthTokenInput).fill("renewed");
  await page.getByTestId(ids.reauthSubmit).click();
  await expect(page.getByTestId(ids.rejectReasonInput)).toHaveValue("Keep this single reason");
  expect(submitted).toHaveLength(1);
  await page.getByTestId(ids.rejectConfirm).click();
  await expect.poll(() => submitted).toEqual(["Keep this single reason", "Keep this single reason"]);
});

test("explains why selecting a page would exceed the batch limit", async ({ page }) => {
  const batches = makeBatches(60);
  await mockQueue(page, undefined, batches);
  await login(page);
  await page.getByTestId(ids.selectAllPage).click();
  await page.getByTestId(ids.paginationNext).click();
  await page.getByTestId(ids.batchCheckbox(batches[20].batchId)).click();
  await page.getByTestId(ids.batchCheckbox(batches[34].batchId)).press("Shift+Space");
  await page.getByTestId(ids.paginationNext).click();
  const select = page.getByTestId(ids.selectAllPage);
  await expect(select).toBeDisabled();
  await expect(select).toHaveAccessibleDescription(/超过.*50/);
  await select.scrollIntoViewIfNeeded();
  await capture(page, "11-page-limit");
});

test("dismisses desktop candidate types with Escape and outside clicks", async ({ page }) => {
  await mockQueue(page);
  await login(page);
  const trigger = page.getByTestId(ids.filterKind);
  const option = page.getByTestId(ids.filterKind + "-price");
  await trigger.click();
  await expect(option).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(option).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByTestId(ids.searchInput).click();
  await expect(option).toBeHidden();
});

test("restores excluded risk batches before explicitly confirming", async ({ page }) => {
  await mockQueue(page);
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(1))).click();
  await page.getByTestId(ids.batchApproveOpen).click();
  await page.getByTestId(ids.batchApproveExcludeRisk).click();
  await expect(page.getByTestId(ids.batchApproveConfirm)).toBeDisabled();
  await expect(page.getByTestId(ids.batchApproveExcludeRisk)).toBeVisible();
  await capture(page, "12-risk-excluded");
  await page.getByTestId(ids.batchApproveExcludeRisk).click();
  await page.getByTestId(ids.batchApproveRiskAck).check();
  await expect(page.getByTestId(ids.batchApproveConfirm)).toBeEnabled();
});

test("checks a lost approval response before retry and distinguishes unpublished approvals", async ({ page }) => {
  const reviewed = new Map<string, { status: "approved"; reason: string }>();
  const submitted: string[][] = [];
  await mockQueue(page, ({ items }) => {
    submitted.push(items.map(({ batchId }) => batchId));
    if (submitted.length === 1) {
      reviewed.set(id(0), { status: "approved", reason: items[0].reason });
      return "offline";
    }
  }, fixture, reviewed);
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(3))).click();
  await page.getByTestId(ids.batchApproveOpen).click();
  await page.getByTestId(ids.batchApproveConfirm).click();
  await page.getByTestId(ids.batchReceiptRetry).click();
  await expect.poll(() => submitted.length).toBe(2);
  expect(submitted[1]).toEqual([id(3)]);
  await expect(page.getByTestId(ids.batchReceiptGroup("conflict")).locator("li")).toHaveCount(1);
});

async function login(page: Page, path = "/admin") {
  await page.goto(path);
  await page.getByTestId(ids.tokenInput).fill("batch-fixture");
  await page.getByTestId(ids.authSubmit).click();
}

test("keeps range and cross-page selection, then confirms the matching scope", async ({ page }) => {
  await mockQueue(page);
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(3))).press("Shift+Space");
  await expect(page.getByTestId(ids.batchCheckbox(id(1)))).toBeChecked();
  await expect(page.getByTestId(ids.batchApproveOpen)).toContainText("(3)");
  await expect(page.getByTestId(ids.batchRejectOpen)).toContainText("(4)");
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture(page, "01-selection");
  await page.getByTestId(ids.paginationNext).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByTestId(ids.batchCheckbox(id(20)))).toBeVisible();
  await expect(page.getByTestId(ids.batchRejectOpen)).toContainText("(4)");
  await page.getByTestId(ids.selectAllPage).click();
  await page.getByTestId(ids.selectAllFiltered).click();
  await expect(page.getByTestId(ids.batchRejectOpen)).toContainText("(8)");
  await page.getByTestId(ids.selectFilteredConfirm).click();
  await expect(page.getByTestId(ids.batchRejectOpen)).toContainText("(24)");
  await page.getByTestId(ids.filterRisk).selectOption("has_risk");
  await expect(page.getByTestId(ids.batchRejectOpen)).toContainText("(1)");
  await expect(page.getByTestId(ids.batchCheckbox(id(1)))).toBeChecked();
  await page.getByTestId(ids.batchDockClear).click();
  await expect(page.getByTestId(ids.batchDock)).toHaveCount(0);
});

test("keeps per-item rejection drafts through reauthentication and shows a partial receipt", async ({ page }) => {
  await mockQueue(page, ({ items }, token) => token !== "Bearer renewed"
    ? { status: 401, json: { error: "admin_access_denied" } }
    : { json: { results: items.map(({ batchId }, index) => index === 0
      ? { batchId, ok: true, status: "rejected" }
      : { batchId, ok: false, statusCode: 503 }) } });
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(2))).click({ modifiers: ["Shift"] });
  await page.getByTestId(ids.batchRejectOpen).click();
  await page.getByTestId(ids.batchRejectModePerItem).click();
  for (let index = 0; index < 3; index++) {
    await page.getByTestId(ids.batchRejectItemInput(id(index))).fill(`Review reason ${index}`);
  }
  await capture(page, "02-reject");
  await expect(page.getByRole("dialog").getByTestId(ids.batchRejectFillEmpty)).toBeDisabled();
  await expect(page.getByRole("dialog").getByTestId(ids.batchRejectPreset(0))).toBeDisabled();
  await expect(page.getByRole("dialog")).toContainText("检测到疑似敏感字段");
  await page.getByTestId(ids.batchRejectConfirm).click();
  await expect(page.getByTestId(ids.reauthDialog)).toBeVisible();
  await capture(page, "03-reauth");
  await page.getByTestId(ids.reauthTokenInput).fill("renewed");
  await page.getByTestId(ids.reauthSubmit).click();
  await expect(page.getByTestId(ids.batchReceipt)).toBeVisible();
  await expect(page.getByTestId(ids.batchReceiptRetry)).toBeVisible();
  await expect(page.getByTestId(ids.batchCheckbox(id(1)))).toBeChecked();
  await page.getByTestId(ids.batchRejectOpen).click();
  await page.getByTestId(ids.batchRejectModePerItem).click();
  await expect(page.getByTestId(ids.batchRejectItemInput(id(1)))).toHaveValue("Review reason 1");
});

test("restores filters and pagination from the URL and uses a drawer at 390px in dark mode", async ({ page }) => {
  await mockQueue(page);
  await login(page, "/admin?kind=price&page=2");
  await expect(page.getByTestId(ids.batchCheckbox(id(20)))).toBeVisible();
  await capture(page, "05-filter-pagination");
  await expectSearchHintFits(page);
  await page.getByTestId(ids.paginationNext).scrollIntoViewIfNeeded();
  await capture(page, "10-page-controls");
  await page.reload();
  await expect(page.getByTestId(ids.batchCheckbox(id(20)))).toBeVisible();
  await page.getByTestId(ids.paginationPrev).click();
  await expect(page).toHaveURL(/kind=price$/);
  await page.goBack();
  await expect(page.getByTestId(ids.batchCheckbox(id(20)))).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectSearchHintFits(page);
  await page.getByTestId(shellTestIds.themeMenuTrigger).click();
  await page.getByTestId(shellTestIds.themeMenuOption("dark")).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByTestId(ids.filterDrawerTrigger).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByTestId(ids.filterSource).selectOption("all_api_hub_extension");
  for (const control of [drawer.getByTestId(ids.filterKind + "-price"), drawer.getByTestId(ids.filterSource)]) {
    const contrast = await control.evaluate((element) => {
      const canvas = document.createElement("canvas").getContext("2d")!;
      function luminance(color: string) {
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        const [r, g, b] = Array.from(canvas.getImageData(0, 0, 1, 1).data, (channel) => {
          const value = channel / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return r * 0.2126 + g * 0.7152 + b * 0.0722;
      }
      const background = luminance(getComputedStyle(element).backgroundColor);
      const surface = luminance(getComputedStyle(element.closest('[role="dialog"]')!).backgroundColor);
      return (Math.max(background, surface) + 0.05) / (Math.min(background, surface) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(3);
  }
  await page.getByRole("dialog").getByTestId(ids.filterRisk).selectOption("has_risk");
  await capture(page, "06-mobile-dark-filters");
  await page.getByTestId(ids.filterApply).click();
  await expect(page).toHaveURL(/risk=has_risk/);
  await expect(page.getByTestId(ids.batchCheckbox(id(1)))).toBeVisible();
  await page.getByTestId(ids.batchCheckbox(id(1))).click();
  await expect(page.getByTestId(ids.batchDock)).toBeInViewport();
  await expect(page.getByTestId(ids.batchCard(id(1)))).toHaveClass(/ring-1/);
  await expect(page.getByTestId(ids.batchCard(id(1)))).not.toHaveClass(/border-l/);
  await expectSelectionRingContrast(page, id(1));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await capture(page, "07-mobile-dark-selection");
});

test("pauses after an authenticated chunk and resumes with the original reasons", async ({ page }) => {
  const requests: MockRequest[] = [];
  await mockQueue(page, (input, token) => {
    requests.push(input);
    if (requests.length === 2 && token !== "Bearer renewed") return { status: 401, json: { error: "admin_access_denied" } };
  });
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(11))).click({ modifiers: ["Shift"] });
  await page.getByTestId(ids.batchRejectOpen).click();
  await page.getByTestId(ids.batchRejectSharedInput).fill("Verify provider metadata");
  await page.getByTestId(ids.batchRejectModePerItem).click();
  await page.getByTestId(ids.batchRejectItemInput(id(11))).fill("Duplicate entry");
  await page.getByTestId(ids.batchRejectConfirm).click();
  await expect(page.getByTestId(ids.reauthDialog)).toContainText(/已处理 10 条.*剩余 2 条/);
  await capture(page, "08-mid-batch-reauth");
  await page.getByTestId(ids.reauthTokenInput).fill("renewed");
  await page.getByTestId(ids.reauthSubmit).click();
  await expect(page.getByTestId(ids.batchReceiptGroup("completed")).locator("li")).toHaveCount(12);
  expect(requests.map(({ items }) => items.length)).toEqual([10, 2, 2]);
  expect(requests[2]).toEqual({
    decision: "reject",
    items: [
      { batchId: id(10), reason: "Verify provider metadata" },
      { batchId: id(11), reason: "Duplicate entry" },
    ],
  });
  await expect(page.getByTestId(ids.batchDock)).toHaveCount(0);
});

test("shows four receipt groups and retries only recoverable outcomes", async ({ page }) => {
  const requests: MockRequest[] = [];
  await mockQueue(page, (input) => {
    requests.push(input);
    if (requests.length !== 1) return;
    return { json: { results: [
      { batchId: id(0), ok: true, status: "approved" },
      { batchId: id(1), ok: false, statusCode: 409 },
      { batchId: id(3), ok: false, statusCode: 422 },
      { batchId: id(4), ok: false, statusCode: 503 },
    ] } };
  });
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchCheckbox(id(4))).click({ modifiers: ["Shift"] });
  await page.getByTestId(ids.batchApproveOpen).click();
  await expect(page.getByTestId(ids.batchApproveConfirm)).toBeDisabled();
  await page.getByTestId(ids.batchApproveRiskAck).check();
  await page.getByTestId(ids.batchApproveNote).fill("Confirmed public provenance");
  await capture(page, "09-approve-preflight");
  await page.getByTestId(ids.batchApproveConfirm).click();
  for (const group of ["completed", "conflict", "blocked", "temporary"]) {
    await expect(page.getByTestId(ids.batchReceiptGroup(group)).locator("li")).toHaveCount(1);
  }
  await expect(page.getByTestId(ids.batchCheckbox(id(1)))).toHaveCount(0);
  await expect(page.getByTestId(ids.batchCheckbox(id(4)))).toBeChecked();
  await expect(page.getByTestId(ids.batchApproveOpen)).toContainText("(1)");
  await expect(page.getByTestId(ids.approveButton(id(3)))).toBeDisabled();
  await capture(page, "04-partial-receipt");
  await page.getByTestId(ids.batchReceiptFilterFailed).click();
  await expect(page.getByTestId(ids.batchCheckbox(id(2)))).toHaveCount(0);
  await page.getByTestId(ids.batchReceiptRetry).click();
  await expect(page.getByTestId(ids.batchReceiptGroup("completed")).locator("li")).toHaveCount(2);
  expect(requests[1]).toEqual({ decision: "approve", items: [{ batchId: id(4), reason: "Confirmed public provenance" }] });
});

test("keeps unknown outcomes selected after a network interruption and reuses the entered reason", async ({ page }) => {
  const requests: MockRequest[] = [];
  await mockQueue(page, (input) => {
    requests.push(input);
    if (requests.length === 1) return "offline";
  });
  await login(page);
  await page.getByTestId(ids.batchCheckbox(id(0))).click();
  await page.getByTestId(ids.batchRejectOpen).click();
  await page.getByTestId(ids.batchRejectSharedInput).fill("No public documentation");
  await page.getByTestId(ids.batchRejectConfirm).click();
  await expect(page.getByTestId(ids.batchReceipt).getByRole("alert")).toContainText("网络连接中断");
  await expect(page.getByTestId(ids.batchCheckbox(id(0)))).toBeChecked();
  await page.getByTestId(ids.batchReceiptRetry).click();
  await expect(page.getByTestId(ids.batchReceiptGroup("completed")).locator("li")).toHaveCount(1);
  expect(requests[1]).toEqual(requests[0]);
});
