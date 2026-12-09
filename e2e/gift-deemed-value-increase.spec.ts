import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";

/**
 * E2E: §42의3 재산취득 후 가치증가 — 계산사례 프리셋·증여재산가액·적용요건 echo·§41의3 경계.
 * 국세청 2004 개정세법 해설 pp.197~200 사례1(형질변경 18.7억)·사례3(비상장주식 상장 90억).
 */

/** 공통 증여일 입력 (모달 상단 DateInput — 취득일·사유발생일보다 먼저 위치 → .first()) */
async function fillGiftDate(dialog: ReturnType<Page["getByTestId"]>, yyyy: string, mm: string, dd: string) {
  await dialog.getByPlaceholder("YYYY").first().fill(yyyy);
  await dialog.getByPlaceholder("MM").first().fill(mm);
  await dialog.getByPlaceholder("DD").first().fill(dd);
}

async function openValueIncreaseModal(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-value_increase").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await expect(dialog).toBeVisible();
  await fillGiftDate(dialog, "2025", "3", "15");
  return dialog;
}

test("사례1 형질변경 프리셋 → 증여재산가액 18.7억 + 적용요건 echo", async ({ page }) => {
  const dialog = await openValueIncreaseModal(page);
  await dialog.getByTestId("deemed-vi-preset-1").click();
  await fillViDates(page, dialog, { year: "2022", month: "3", day: "15" }, { year: "2025", month: "3", day: "15" });
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("1,870,000,000", { timeout: 15_000 });
  const detail = page.getByTestId("deemed-vi-detail");
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("형질변경");
});

test("사례3 비상장주식 상장 프리셋 → 90억 + §41의3 경계 안내", async ({ page }) => {
  const dialog = await openValueIncreaseModal(page);
  await dialog.getByTestId("deemed-vi-preset-3").click();
  await fillViDates(page, dialog, { year: "2022", month: "3", day: "15" }, { year: "2025", month: "3", day: "15" });
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("9,000,000,000", { timeout: 15_000 });
  await expect(page.getByTestId("deemed-vi-exchange-notice")).toBeVisible();
});

/** 취득일·사유발생일 입력 — 각 날짜 칸 testid로 스코프 */
async function fillViDates(
  page: Page,
  dialog: ReturnType<Page["getByTestId"]>,
  acq: { year: string; month: string; day: string },
  ev: { year: string; month: string; day: string },
) {
  await fillDateAndVerify(page, acq, { scope: dialog.getByTestId("deemed-vi-acq-date") });
  await fillDateAndVerify(page, ev, { scope: dialog.getByTestId("deemed-vi-event-date") });
}

test("5년 초과 → 과세 제외, §42의3③ 토글 ON → 기간 제한 없이 18.7억 (집행기준 42의3-32의3-2)", async ({ page }) => {
  const dialog = await openValueIncreaseModal(page);
  await dialog.getByTestId("deemed-vi-preset-1").click();
  await fillViDates(page, dialog, { year: "2018", month: "6", day: "1" }, { year: "2024", month: "6", day: "1" });
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-exclusion")).toContainText("5년", { timeout: 15_000 });
  await expect(page.getByTestId("deemed-vi-detail")).toContainText("✕ (초과)");

  // 같은 입력에 §42의3③ 토글만 켠다
  await page.getByTestId("deemed-edit-btn").click();
  const dialog2 = page.getByTestId("deemed-detail-dialog");
  await expect(dialog2).toBeVisible();
  await dialog2.getByTestId("deemed-vi-fraud-toggle").click();
  await page.getByTestId("deemed-detail-confirm").click();
  const req = page.waitForRequest((r) => r.url().includes("/api/calc/gift-deemed") && r.method() === "POST");
  await page.getByTestId("deemed-calc-btn").click();
  expect((await req).postDataJSON()).toMatchObject({ isFraudulent: true, acquisitionDate: "2018-06-01" });

  await expect(page.getByTestId("deemed-result-value")).toContainText("1,870,000,000", { timeout: 15_000 });
  await expect(page.getByTestId("deemed-vi-fraud-echo")).toBeVisible();
});

test("사유발생일 2016.1.1. 전 → 계산하지 않고 구 §42④ 안내 (요청 미전송)", async ({ page }) => {
  const dialog = await openValueIncreaseModal(page);
  await dialog.getByTestId("deemed-vi-preset-1").click();
  await fillViDates(page, dialog, { year: "2013", month: "6", day: "1" }, { year: "2015", month: "12", day: "31" });
  await page.getByTestId("deemed-detail-confirm").click();
  let posted = false;
  page.on("request", (r) => {
    if (r.url().includes("/api/calc/gift-deemed")) posted = true;
  });
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-error")).toContainText("2016.1.1. 전", { timeout: 15_000 });
  expect(posted).toBe(false);
});
