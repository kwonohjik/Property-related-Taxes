/**
 * E2E: 신탁수익권(상증령 §61)·정기금받을권리(상증령 §62) 평가
 *
 * 계획: docs/00-pm/inheritance-gift-trust-benefit-valuation-61.plan.md
 * 설계: docs/02-design/features/inheritance-gift-trust-benefit-valuation-61.{engine,ui}.design.md
 *
 * 검증:
 *   TBV-1 동일수익자(§61①1호) — 신탁재산 8억 → 800,000,000 (수익권 PV 미가산)
 *   PP-3  무기정기금(§62 2호) — 1년분 1천만 → 200,000,000 (1년분×20)
 *   PP-1  유기정기금(§62 1호) — 1년분 1천만·만기 5년 → 45,797,069 (floor-per-term)
 *
 * 정책: [[feedback_browser_verify_with_playwright]] · ToggleCard/Radio=role=switch/클릭
 *   · DateInput=getByLabel(연/월/일) dialog scope [[feedback_e2e_gift_modal_chip_switch_selectors]]
 *   · 워크트리 E2E_PORT=3102
 */

import { test, expect, type Locator } from "@playwright/test";
import { addHeir, fillDateAndVerify, calcAndWaitResult, nextSteps } from "./_helpers/tax-flow";

/** scope(dialog 또는 testid 래퍼) 내 DateInput 연/월/일 입력 */
async function fillScopeDate(
  scope: Locator,
  date: { year: string; month: string; day: string },
): Promise<void> {
  await scope.getByLabel("연도").first().fill(date.year);
  await scope.getByLabel("월").first().fill(date.month);
  await scope.getByLabel("일").first().fill(date.day);
}

test.describe("신탁수익권 §61 · 정기금받을권리 §62 평가", () => {
  test("TBV-1 동일수익자 신탁 → 800,000,000", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2024", month: "1", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /신탁수익권/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/신탁수익권 평가/).first()).toBeVisible();

    // 수익자 구성 기본 = 동일수익자(1호). 신탁재산 구성 1건 = 8억
    await dialog.getByTestId("trust-asset-add").click();
    await dialog.getByTestId("trust-asset-row-0-value").fill("800000000");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("800,000,000").first()).toBeVisible({ timeout: 30_000 });
  });

  test("PP-3 무기정기금 → 200,000,000", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2024", month: "1", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /정기금받을권리/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    // 종류: 무기정기금
    await dialog.getByText("무기정기금").first().click();
    // 1년분 정기금액 1천만
    await dialog.getByTestId(/periodic-annual/).first().fill("10000000");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("200,000,000").first()).toBeVisible({ timeout: 30_000 });
  });

  test("PP-1 유기정기금 만기 5년 → 45,797,069", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    // 평가기준일 2024-01-01, 만기 2029-01-01 → 잔존 5년
    await fillDateAndVerify(page, { year: "2024", month: "1", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /정기금받을권리/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    // 종류 기본 = 유기정기금. 1년분 1천만 + 만기일 2029-01-01
    await dialog.getByTestId(/periodic-annual/).first().fill("10000000");
    const maturity = dialog.getByTestId(/periodic-maturity/);
    await fillScopeDate(maturity, { year: "2029", month: "1", day: "1" });

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("45,797,069").first()).toBeVisible({ timeout: 30_000 });
  });

  test("TFI-2 수익권·첫 수익 지급일 1년 뒤 → 191,440,415 (n=1,2,3)", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    // 평가기준일 2026-01-03, 첫 지급 2027-01-03, 만기 2029-01-03 → 3회, n=1,2,3
    await fillDateAndVerify(page, { year: "2026", month: "1", day: "3" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /신탁수익권/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("수익권 (수익자 다름, 2호나)").first().click();
    await dialog.getByTestId("trust-asset-add").click();
    await dialog.getByTestId("trust-asset-row-0-value").fill("800000000");
    await dialog.getByRole("switch", { name: /연수익률 확정/ }).click();
    await dialog.getByTestId(/trust-yield-/).first().fill("10");
    await dialog.getByTestId(/trust-withholding-/).first().fill("15.4");
    await fillScopeDate(dialog.getByTestId(/trust-first-income-/), { year: "2027", month: "1", day: "3" });
    await fillScopeDate(dialog.getByTestId(/trust-maturity-/), { year: "2029", month: "1", day: "3" });

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    const reqPromise = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
    await calcAndWaitResult(page);
    const body = (await reqPromise).postDataJSON();
    const trust = body.estateItems.find((i: { category: string }) => i.category === "trust_benefit");
    expect(trust.trustFirstIncomeDate).toBe("2027-01-03");
    expect(trust.trustFirstIncomeYears).toBe(1);
    expect(trust.trustRemainingYears).toBe(3);
    await expect(page.getByText("191,440,415").first()).toBeVisible({ timeout: 30_000 });
  });

  test("PP-4 2016.12.1. 상속 유기 10년 — 이자율 3.5% → 99,799,258 · 요청 본문에 평가기준일", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2016", month: "12", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /정기금받을권리/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();
    // 2016.3.21.~2017.3.9. 상속분 → 이자율 3.5% 안내 · 2019.2.12. 전이라 일시금 칸 대신 미적용 안내
    await expect(dialog.getByTestId(/periodic-rate-note/)).toContainText("3.5%");
    await expect(dialog.getByTestId(/periodic-surrender-pre2019/)).toBeVisible();
    // 3.5%는 상증칙 원문 확인분 — 6.5% 고시 미대조 안내 없음
    await expect(dialog.getByTestId(/periodic-rate-unverified/)).toHaveCount(0);

    await dialog.getByTestId(/periodic-annual/).first().fill("12000000");
    await fillScopeDate(dialog.getByTestId(/periodic-maturity/), { year: "2026", month: "12", day: "1" });

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    const reqPromise = page.waitForRequest(
      (r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
      { timeout: 30_000 },
    );
    await calcAndWaitResult(page);
    const body = (await reqPromise).postDataJSON() as {
      estateItems?: Array<{ category?: string; periodicValuationDate?: string; periodicRemainingYears?: number }>;
    };
    const item = (body.estateItems ?? []).find((it) => it.category === "periodic_payment");
    expect(item?.periodicValuationDate).toBe("2016-12-01");
    expect(item?.periodicRemainingYears).toBe(10);
    await expect(page.getByText("99,799,258").first()).toBeVisible({ timeout: 30_000 });
  });

  test("PP-5 종신 매월 수령·연수 20년 직접 입력 → 183,885,580 (재산세과-313)", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2024", month: "1", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /정기금받을권리/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByText("종신정기금").first().click();
    await dialog.getByText("매월 수령").first().click();
    await dialog.getByTestId(/periodic-annual/).first().fill("12000000");
    await dialog.getByText("남", { exact: true }).first().click();
    await dialog.getByTestId(/periodic-age/).getByRole("textbox").fill("60");
    await dialog.getByTestId(/periodic-years-override/).getByRole("textbox").fill("20");

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    const reqPromise = page.waitForRequest(
      (r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
      { timeout: 30_000 },
    );
    await calcAndWaitResult(page);
    const body = (await reqPromise).postDataJSON() as {
      estateItems?: Array<{ category?: string; periodicPaymentFrequency?: string; periodicRemainingYears?: number }>;
    };
    const item = (body.estateItems ?? []).find((it) => it.category === "periodic_payment");
    expect(item?.periodicPaymentFrequency).toBe("monthly");
    expect(item?.periodicRemainingYears).toBe(20);
    await expect(page.getByText("183,885,580").first()).toBeVisible({ timeout: 30_000 });
  });

  /** 수익권 카드를 열어 8억·10%·15.4%까지 채운다 (만기일·첫 지급일은 각 테스트가 정한다) */
  async function openIncomeTrust(page: import("@playwright/test").Page, death: { year: string; month: string; day: string }) {
    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, death);
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();
    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /신탁수익권/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByText("수익권 (수익자 다름, 2호나)").first().click();
    await dialog.getByTestId("trust-asset-add").click();
    await dialog.getByTestId("trust-asset-row-0-value").fill("800000000");
    await dialog.getByRole("switch", { name: /연수익률 확정/ }).click();
    await dialog.getByTestId(/trust-yield-/).first().fill("10");
    await dialog.getByTestId(/trust-withholding-/).first().fill("15.4");
    return dialog;
  }

  /**
   * 1단계(재산) 「다음」에서 ⑧ 오류 문구가 보이고 계산 API가 불리지 않았는지 본다 — 상속 1단계 게이트가 최종 ⑧과 같은
   * 자산 종류별 검사(신탁 수익 일정·평가기준일)를 부른다(IB-2, 2026-12-07). 종전에는 3단계를 넘어가 「계산하기」에서야 막혔다.
   */
  async function expectBlockedAtEstateStep(page: import("@playwright/test").Page, message: RegExp) {
    let posted = false;
    page.on("request", (r) => {
      if (r.url().includes("/api/calc/inheritance") && r.method() === "POST") posted = true;
    });
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText(message).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /상속재산 추가/ })).toBeVisible();
    expect(posted).toBe(false);
  }

  test("TS-1 수익 만기일 미입력 → 입력 화면(⑧)에서 차단, API 미호출", async ({ page }) => {
    test.setTimeout(120_000);
    const dialog = await openIncomeTrust(page, { year: "2026", month: "1", day: "3" });
    await fillScopeDate(dialog.getByTestId(/trust-first-income-/), { year: "2027", month: "1", day: "3" });
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();
    await expectBlockedAtEstateStep(page, /수익 만기일을 입력하세요/);
  });

  test("TE-1 평가기준일 2016.6.1. 수익권 → 2017.3.10. 전 차단, API 미호출", async ({ page }) => {
    test.setTimeout(120_000);
    const dialog = await openIncomeTrust(page, { year: "2016", month: "6", day: "1" });
    await fillScopeDate(dialog.getByTestId(/trust-first-income-/), { year: "2017", month: "6", day: "1" });
    await fillScopeDate(dialog.getByTestId(/trust-maturity-/), { year: "2019", month: "6", day: "1" });
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();
    await expectBlockedAtEstateStep(page, /2017\.3\.10\. 전이면 원본권·수익권을 계산할 수 없습니다/);
  });

  test("PP-6 2010.6.30. 상속 유기 10년 — 이자율 6.5% → 86,265,959 · 고시 원문 미대조 안내(입력·결과)", async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2010", month: "6", day: "30" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /정기금받을권리/ }).first().click();
    const dialog = page.getByTestId("estate-edit-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId(/periodic-rate-note/)).toContainText("6.5%");
    await expect(dialog.getByTestId(/periodic-rate-unverified/)).toContainText("원문은 확인하지 못했습니다");

    await dialog.getByTestId(/periodic-annual/).first().fill("12000000");
    await fillScopeDate(dialog.getByTestId(/periodic-maturity/), { year: "2020", month: "6", day: "30" });

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();

    await nextSteps(page, 3);
    await calcAndWaitResult(page);
    await expect(page.getByText("86,265,959").first()).toBeVisible({ timeout: 30_000 });
    // 재산별 평가 경고는 「재산 평가 내역」(기본 접힘·인쇄 시 펼침) 안에 표시된다
    await page.getByRole("button", { name: /재산 평가 내역/ }).click();
    await expect(page.getByText(/6\.5%는 교재 개정연혁 표의 값/).first()).toBeVisible();
  });
});
