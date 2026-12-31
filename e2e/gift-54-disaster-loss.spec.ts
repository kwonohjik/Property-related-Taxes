/**
 * E2E: 증여세 §54 재해손실공제 (재산별 입력 → 계산 → 별지 제10호 ㉛ · 재산별 내역 카드)
 *
 * 시나리오(증여 2025-03-10 · 부 → 성년 자녀 · 토지 3억 · 신고기한(연장 전) 2025-06-30):
 *   1. 증여재산 편집 모달에서 「재해손실공제 (상증법 §54)」 토글 ON → 재난 종류·발생일·손실가액 4천만·보전 가능 금액 1천만 입력
 *   2. 계산 요청 본문의 giftItems[0].giftDisasterLoss에 입력값이 그대로 실린다(침묵 strip 방지 — ⑫·⑬)
 *   3. 결과: 별지 제10호 ㉛ = 30,000,000 · 재산별 내역 카드 합계 30,000,000
 *   4. 재난 발생일이 신고기한(2025-06-30) 밖이면 ⑧이 「다음」에서 차단한다
 *
 * 주의: 로컬 worktree에서는 E2E_PORT 지정이 필요하다. 이 spec은 작성만 했고 로컬 실행은 하지 않았다(CI 게이트에서 돈다).
 */
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { addLandAsset, calcAndWaitResult, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

const TOGGLE = '[data-testid^="gift-disaster-loss-toggle-"]';

/** Step0(증여일·증여자) → Step1(토지 3억 추가 · §54 입력 · 모달 닫기) */
async function fillStep0And1(page: Page, disasterDate: { year: string; month: string; day: string }) {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "10" });
  await page.getByTestId("gift-donor-select").selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();

  // 토지 300㎡ × 1,000,000 = 3억 (모달 유지 — §54 칩은 모달 안)
  await addLandAsset(page, {
    area: "300",
    unitPrice: "1000000",
    addButtonName: /증여재산 추가/,
    keepModalOpen: true,
  });
  await page.getByPlaceholder(/본가 토지/).fill("본가 토지");

  const toggle = page.locator(TOGGLE);
  await expect(toggle).toBeVisible();
  await toggle.getByRole("switch").click();
  await expect(toggle.getByRole("switch")).toHaveAttribute("aria-checked", "true");

  await toggle.getByRole("radio", { name: /화재/ }).click();
  await fillDateAndVerify(page, disasterDate, { scope: page.locator('[data-testid^="gift-disaster-loss-date-"]') });
  await fillAndVerify(page.locator('[data-testid^="gift-disaster-loss-value-"]'), "40000000");
  await fillAndVerify(page.locator('[data-testid^="gift-disaster-loss-compensated-"]'), "10000000");
  // 화면 보조 공제액 = 손실가액 − 보전 가능 금액
  await expect(page.locator('[data-testid^="gift-disaster-loss-preview-"]')).toHaveText("30,000,000");

  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
}

test.describe("증여세 §54 재해손실공제", () => {
  test("[E2E-G54-1] 입력 → 요청 본문 → 별지 제10호 ㉛ 30,000,000 · 재산별 내역 카드", async ({ page }) => {
    test.setTimeout(120_000);
    await fillStep0And1(page, { year: "2025", month: "4", day: "20" });
    await nextSteps(page, 2);

    const request = page.waitForRequest((r) => r.url().endsWith("/api/calc/gift") && r.method() === "POST");
    await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
    const body = (await request).postDataJSON();
    expect(body.giftItems).toHaveLength(1);
    expect(body.giftItems[0].giftDisasterLoss).toEqual({
      lossValue: 40_000_000,
      compensatedValue: 10_000_000,
      disasterType: "fire",
      disasterDate: "2025-04-20",
    });

    await expect(page.getByTestId("besshi10-0-㉛")).toContainText("30,000,000");
    await expect(page.getByTestId("gift-disaster-loss-detail-card")).toBeVisible();
    await expect(page.getByTestId("gift-disaster-loss-detail-total")).toHaveText("30,000,000");
    // 별지 제6호서식 — 같은 공제액이 ④ 합계로 나간다
    await expect(page.getByTestId("gift-b6c-case-0-total")).toContainText("30,000,000");
  });

  test("[E2E-G54-2] 재난 발생일이 신고기한(2025-06-30) 밖이면 「다음」에서 차단", async ({ page }) => {
    test.setTimeout(120_000);
    await fillStep0And1(page, { year: "2025", month: "7", day: "1" });
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.locator("div.text-destructive")).toContainText("신고기한(2025-06-30) 이내");
  });
});
