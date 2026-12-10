/**
 * E2E: 전환사채 등의 평가 (상증법 §63①2호·상증령 §58의2)
 *
 * 계획: docs/02-design/features/inheritance-gift-cb-valuation.plan.md
 * 설계: docs/02-design/features/inheritance-gift-cb-valuation.{engine,ui}.design.md
 *
 * 검증 (비거래소 전환사채, 교재 사례 A):
 *   CB-1 전환금지(Ⅰ 2009.11.1) → 512,493,150
 *   CB-2 전환가능(Ⅱ 2010.4.1) → 1,993,835,617
 *
 * 정책: [[feedback_browser_verify_with_playwright]] · ToggleCard=role=switch [[feedback_e2e_gift_modal_chip_switch_selectors]]
 */

import { test, expect, type Locator } from "@playwright/test";
import { addHeir, fillDateAndVerify, calcAndWaitResult, nextSteps } from "./_helpers/tax-flow";
import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

async function fillDateField(
  scope: Locator,
  date: { year: string; month: string; day: string },
): Promise<void> {
  await scope.getByLabel("연도").first().fill(date.year);
  await scope.getByLabel("월").first().fill(date.month);
  await scope.getByLabel("일").first().fill(date.day);
}

test.describe("전환사채 등의 평가 §58의2", () => {
  test("CB-1 비거래소 전환사채 전환금지 → 512,493,150", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2009", month: "11", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/전환사채등 평가/).first()).toBeVisible();

    // 증권 종류: 전환사채 (기본값이나 명시)
    await dialog.getByText("전환사채", { exact: true }).first().click();

    // 거래소 거래 OFF(기본) → 비거래소 B 입력 노출
    await dialog.getByTestId(/cb-principal/).first().fill("500000000");
    await dialog.getByTestId(/cb-coupon-rate/).first().fill("3");
    await dialog.getByTestId(/cb-maturity/).first().fill("3");
    await fillDateField(dialog.getByTestId(/cb-interest-base-date/), {
      year: "2009",
      month: "1",
      day: "1",
    });

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("512,493,150").first()).toBeVisible({ timeout: 30_000 });
  });

  test("CB-2 비거래소 전환사채 전환가능 → 1,993,835,617", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2010", month: "4", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("전환사채", { exact: true }).first().click();

    await dialog.getByTestId(/cb-principal/).first().fill("500000000");
    await dialog.getByTestId(/cb-coupon-rate/).first().fill("3");
    await dialog.getByTestId(/cb-maturity/).first().fill("3");
    await fillDateField(dialog.getByTestId(/cb-interest-base-date/), {
      year: "2009",
      month: "12",
      day: "31",
    });

    // 주식전환 가능 토글 ON (switch: 0=거래소, 1=평균액 단서, 2=상환할증, 3=주식전환)
    await dialog.getByRole("switch").nth(3).click();

    await dialog.getByTestId(/cb-conv-share-value/).first().fill("2000000000");
    await dialog.getByTestId(/cb-face-value/).first().fill("5000");
    await dialog.getByTestId(/cb-prior-dividend-rate/).first().fill("5");
    await dialog.getByTestId(/cb-share-count/).first().fill("100000");
    await fillDateField(dialog.getByTestId(/cb-dividend-base-date/), {
      year: "2010",
      month: "4",
      day: "1",
    });

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("1,993,835,617").first()).toBeVisible({ timeout: 30_000 });
  });

  test("CB-3 신주인수권증권 전환금지(상환할증) → 79,211,756 (엔진값, 교재 79,211,758 ±2)", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2021", month: "7", day: "5" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("신주인수권증권", { exact: true }).first().click();

    await dialog.getByTestId(/cb-principal/).first().fill("1000000000");
    await dialog.getByTestId(/cb-coupon-rate/).first().fill("2");
    await dialog.getByTestId(/cb-maturity/).first().fill("3");
    // 상환할증 토글 ON (switch: 0=거래소, 1=평균액 단서, 2=상환할증)
    await dialog.getByRole("switch").nth(2).click();
    await dialog.getByTestId(/cb-redemption-premium/).first().fill("95000000");
    await dialog.getByTestId(/cb-issue-rate/).first().fill("5");
    // 주식전환 OFF(기본) → 전환금지

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("79,211,756").first()).toBeVisible({ timeout: 30_000 });
  });

  test("CB-4 신주인수권증권 전환가능 → 400,000,000", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2023", month: "1", day: "4" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("신주인수권증권", { exact: true }).first().click();

    await dialog.getByTestId(/cb-principal/).first().fill("1000000000");
    await dialog.getByTestId(/cb-coupon-rate/).first().fill("2");
    await dialog.getByTestId(/cb-maturity/).first().fill("3");
    await dialog.getByRole("switch").nth(2).click(); // 상환할증 ON
    await dialog.getByTestId(/cb-redemption-premium/).first().fill("95000000");
    await dialog.getByTestId(/cb-issue-rate/).first().fill("5");
    await dialog.getByRole("switch").nth(3).click(); // 주식전환 ON

    await dialog.getByTestId(/cb-conv-share-value/).first().fill("1200000000");
    await dialog.getByTestId(/cb-subscription-price/).first().fill("800000000");
    // 직전기 배당 없음 → 배당차액 0

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("400,000,000").first()).toBeVisible({ timeout: 30_000 });

    // 재산 평가 내역 펼침 → 큰 가액 비교 근거(1호가목 vs 2호다목) 노출 — method가 standard_price여도 전환사채등은 표시
    await page.getByRole("button", { name: /재산 평가 내역/ }).click();
    const basis = page.getByTestId("valuation-breakdown");
    await expect(basis).toBeVisible();
    await expect(basis.getByText("신주인수권증권 평가액 (1호가목)")).toBeVisible();
    await expect(basis.getByText("79,211,756")).toBeVisible();
    await expect(basis.getByText("신주인수권증권 평가액 (2호다목, 큰 가액)")).toBeVisible();
  });

  test("CB-5 신주인수권부사채 전환가능 → 1,278,624,603", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2016", month: "4", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("신주인수권부사채", { exact: true }).first().click();

    await dialog.getByTestId(/cb-principal/).first().fill("1000000000");
    await dialog.getByTestId(/cb-coupon-rate/).first().fill("3");
    await dialog.getByTestId(/cb-maturity/).first().fill("3");
    // 발생이자 91일 근사(2016 윤년 date-fns 92일) → 직접입력 override
    await dialog.getByTestId(/cb-accrued-override/).first().fill("7479452");
    await dialog.getByRole("switch").nth(3).click(); // 주식전환 ON (0=거래소,1=평균액 단서,2=상환할증 OFF,3=주식전환)

    await dialog.getByTestId(/cb-conv-share-value/).first().fill("1200000000");
    await dialog.getByTestId(/cb-subscription-price/).first().fill("800000000");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("1,278,624,603").first()).toBeVisible({ timeout: 30_000 });
  });

  test("CB-6 신주인수권증서 비거래소 → 400,000,000", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2023", month: "1", day: "4" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("신주인수권증서", { exact: true }).first().click();

    // 신주인수권증서는 사채 본체 없음(원금 등 숨김) → 주식전환 ON (0=거래소, 1=주식전환)
    await dialog.getByRole("switch").nth(2).click();
    await dialog.getByTestId(/cb-exrights-prior/).first().fill("1200000000");
    await dialog.getByTestId(/cb-subscription-price/).first().fill("800000000");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("400,000,000").first()).toBeVisible({ timeout: 30_000 });
    await expectNoPageHScroll(page);
    // 별지 명세 머리 줄(제목 + PDF·펼치기 버튼) — 375에서는 PDF 버튼 로딩 상태에 따라 1px로만 드러나 320에서 본다.
    // 줄바꿈이 없으면 버튼 묶음이 줄 밖으로 나간다.
    await page.setViewportSize({ width: 320, height: 900 });
    const besshiHead = page.getByTestId("besshi-forms-root").locator(":scope > div").first();
    await expect.poll(() => besshiHead.evaluate((r) => r.scrollWidth - r.clientWidth), { message: "별지 머리 줄 넘침" }).toBeLessThanOrEqual(0);
  });

  test("CB-8 §58의2② 단서 — 둘 이상의 자 평가 평균액 3곳 → 512,333,333", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2023", month: "1", day: "4" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("전환사채", { exact: true }).first().click();
    const toggle = dialog.getByTestId(/cb-expert-appraisal-toggle/);
    await expect(toggle).toContainText("회계법인·세무법인 중 둘 이상");
    await toggle.getByRole("switch").click();
    // 켜면 산식 칸(원금 등)은 숨는다
    await expect(dialog.getByTestId(/cb-principal/)).toHaveCount(0);

    await dialog.getByTestId(/cb-expert-appraisal-0-/).fill("510000000");
    await dialog.getByTestId(/cb-expert-appraisal-1-/).fill("512000000");
    await dialog.getByTestId(/cb-expert-appraisal-add/).click();
    await dialog.getByTestId(/cb-expert-appraisal-2-/).fill("515000000");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("512,333,333").first()).toBeVisible({ timeout: 30_000 });

    await page.getByRole("button", { name: /재산 평가 내역/ }).click();
    const basis = page.getByTestId("valuation-breakdown");
    await expect(basis.getByText("둘 이상의 자가 평가한 금액의 평균액 (3곳)")).toBeVisible();
  });

  test("CB-9 평가기준일 2001.1.1. 전 — 카드에 구 §58의2 안내", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2000", month: "6", day: "30" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    const notice = dialog.getByTestId(/cb-pre-regime-notice/);
    await expect(notice).toContainText("평가기준일이 2001.1.1. 전입니다");
    await expect(notice).toContainText("구 상증령 §58의2(1997.11.10. 신설)");
  });

  test("CB-7 거래소 거래 전환사채(실적有) → 512,000,000", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2023", month: "1", day: "4" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /전환사채등/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("전환사채", { exact: true }).first().click();
    // 거래소 거래 ON (switch 0) → 거래실적 ON (switch 1)
    await dialog.getByRole("switch").nth(0).click();
    await dialog.getByRole("switch").nth(1).click();
    await dialog.getByTestId(/cb-2m-avg/).first().fill("510000000");
    await dialog.getByTestId(/cb-latest/).first().fill("512000000");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("512,000,000").first()).toBeVisible({ timeout: 30_000 });
  });
});
