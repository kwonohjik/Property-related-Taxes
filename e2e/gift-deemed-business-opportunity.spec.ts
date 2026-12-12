import { test, expect, type Locator, type Page } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";

/**
 * E2E: 증여로 보는 경우 — §45의4 사업기회 제공(당초 증여의제이익).
 * 손계산: 이익 10억 × 40% = 4억 − 법인세 상당액(2억 × 10억/20억 = 1억) = 3억 → ÷12 × 12 × 3 = 9억.
 */

async function fillBase(page: Page, date: [string, string, string], extra?: (dialog: Locator) => Promise<void>) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-business_opportunity").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const giftDate = dialog.getByTestId("deemed-gift-date");
  await giftDate.getByLabel("연도").fill(date[0]);
  await giftDate.getByLabel("월").fill(date[1]);
  await giftDate.getByLabel("일", { exact: true }).fill(date[2]);
  for (const id of ["bo-provider-related", "bo-provision-method"]) {
    const sw = dialog.getByTestId(id).getByRole("switch");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
  }
  await dialog.getByTestId("bo-division-profit").fill("1000000000");
  await dialog.getByTestId("bo-group-ratio").fill("40");
  await dialog.getByTestId("bo-donee-ratio").fill("40");
  await dialog.getByTestId("bo-corp-tax-computed").fill("200000000");
  await dialog.getByTestId("bo-corp-tax-credits").fill("0");
  await dialog.getByTestId("bo-corp-income").fill("2000000000");
  if (extra) await extra(dialog);
  await page.getByTestId("deemed-detail-confirm").click();
}

/** 정산 신고 입력 — BS-1과 같은 값(제공일 2024.3.1. · 2025·2026 두 행 · 당초 9억·203,700,000) */
async function fillSettlement(dialog: Locator) {
  await dialog.getByTestId("bo-calc-settlement").click();
  await expect(dialog.getByTestId("bo-provision-date")).toBeVisible();
  const fillDate = async (testId: string, y: string, m: string, d: string) => {
    const box = dialog.getByTestId(testId);
    await box.getByLabel("연도").fill(y);
    await box.getByLabel("월").fill(m);
    await box.getByLabel("일", { exact: true }).fill(d);
  };
  await fillDate("bo-provision-date", "2024", "03", "01");
  const rows: [string, string, string, string][] = [
    ["2025", "800000000", "160000000", "1600000000"],
    ["2026", "600000000", "120000000", "1200000000"],
  ];
  for (const [i, [year, profit, tax, income]] of rows.entries()) {
    await dialog.getByTestId("bo-year-add").click();
    await expect(dialog.getByTestId(`bo-year-${i}`)).toBeVisible();
    await fillDate(`bo-year-${i}-end`, year, "12", "31");
    await dialog.getByTestId(`bo-year-${i}-division-profit`).fill(profit);
    await dialog.getByTestId(`bo-year-${i}-corp-tax`).fill(tax);
    await dialog.getByTestId(`bo-year-${i}-corp-credits`).fill("0");
    await dialog.getByTestId(`bo-year-${i}-corp-income`).fill(income);
  }
  await dialog.getByTestId("bo-initial-value").fill("900000000");
  await dialog.getByTestId("bo-initial-tax-paid").fill("203700000");
}

test.describe("증여로 보는 경우 — §45의4 사업기회 제공", () => {
  test("이익 10억·지분 40%·법인세 상당액 1억·12개월 → 9억 + 산출근거", async ({ page }) => {
    await fillBase(page, ["2024", "12", "31"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    await expect(page.getByTestId("bo-r-share-profit")).toContainText("400,000,000");
    await expect(page.getByTestId("bo-r-corp-tax")).toContainText("100,000,000");
    // 별지 제10호의4서식(본표)·부표3 — 접힌 상태에서 펼쳐 금액 칸 확인
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104b-15-1")).toHaveText("1,000,000,000");
    await expect(form.getByTestId("bo104b-21")).toHaveText("900,000,000");
    await expect(form.getByTestId("bo104-22")).toHaveText("900,000,000");
  });

  test("간접보유비율 4% → 신고서 ⑳ 직접 36%·간접 4% · ㉒ 직접 810,000,000·간접 90,000,000 (세액 계산은 합계 40% 그대로)", async ({ page }) => {
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-donee-indirect-ratio").fill("4");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104-20-direct")).toHaveText("36%");
    await expect(form.getByTestId("bo104-20-indirect")).toHaveText("4%");
    await expect(form.getByTestId("bo104-22-direct")).toHaveText("810,000,000");
    await expect(form.getByTestId("bo104-22-indirect")).toHaveText("90,000,000");
  });

  test("증여세 결과 화면(당초 신고) — 이관 후 별지 제10호의4서식 ㉒ 직접·간접 행 · ㉓ 900,000,000", async ({ page }) => {
    test.setTimeout(120_000);
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-donee-indirect-ratio").fill("4");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    await page.getByTestId("deemed-to-wizard").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    await fillDateAndVerify(page, { year: "2024", month: "12", day: "31" });
    await page.locator("select").first().selectOption("father");
    await page.getByRole("button", { name: /^다음/ }).click();
    await page.getByRole("button", { name: /^다음/ }).click();
    await page.getByRole("button", { name: /^다음/ }).click();
    await calcAndWaitResult(page, { taxType: "gift" });
    const form = page.getByTestId("bo104-gift-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104-22-direct")).toHaveText("810,000,000");
    await expect(form.getByTestId("bo104-22-indirect")).toHaveText("90,000,000");
    await expect(form.getByTestId("bo104-23")).toHaveText("900,000,000");
  });

  test("손익 명세로 계산 — 부문 1,020,000,000 + 10,000,000 − 30,000,000 = 10억 → 9억 · 부표4·부표3 ⑬⑭ 채움", async ({ page }) => {
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-input-statement").click();
      const fill: [string, string][] = [
        ["bo-st-total-sales", "3000000000"],
        ["bo-st-total-cost", "1500000000"],
        ["bo-st-total-sga", "300000000"],
        ["bo-st-division-sales", "2000000000"],
        ["bo-st-division-cost", "800000000"],
        ["bo-st-division-sga", "180000000"],
        ["bo-st-adj-plus", "10000000"],
        ["bo-st-adj-minus", "30000000"],
      ];
      for (const [id, v] of fill) await dialog.getByTestId(id).fill(v);
      await expect(dialog.getByTestId("bo-st-computed")).toContainText("1,000,000,000원");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104b-13-1")).toHaveText("1,020,000,000");
    await expect(form.getByTestId("bo104b-14m-1")).toHaveText("30,000,000");
    await expect(form.getByTestId("bo104b-15-1")).toHaveText("1,000,000,000");
    await expect(form.getByTestId("bo104d-1-5-total")).toHaveText("1,200,000,000");
    await expect(form.getByTestId("bo104d-1-5-div")).toHaveText("1,020,000,000");
  });

  test("개시사업연도 2016.1.1.~12.31.(2016 시행본 구간) → 현행과 같은 9억", async ({ page }) => {
    await fillBase(page, ["2016", "12", "31"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
  });

  test("개시사업연도 종료일 2016.6.30.(2016.1.1. 전 시작) → 계산하지 않음(시기 차단)", async ({ page }) => {
    await fillBase(page, ["2016", "06", "30"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-detail-dialog")).toBeVisible();
    await expect(page.getByTestId("deemed-detail-error")).toContainText("계산하지 않습니다");
  });

  test("정산 신고 — 2025·2026 이익 감소 → 정산 7.2억 · 환급 52,380,000", async ({ page }) => {
    test.setTimeout(90_000);
    await fillBase(page, ["2024", "12", "31"], fillSettlement);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("720,000,000");
    await expect(page.getByTestId("bo-r-s-tax")).toContainText("151,320,000");
    await expect(page.getByTestId("bo-r-s-refund")).toContainText("52,380,000");
    // 정산 본표: ㉖ 정산 산출세액 156,000,000 < ㉗ 당초 9억의 산출세액 210,000,000 → 환급이라 ㉛ 빈칸
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104-26")).toHaveText("156,000,000");
    await expect(form.getByTestId("bo104-27")).toHaveText("210,000,000");
    await expect(form.getByTestId("bo104-31")).toHaveText("");
    await expect(page.getByTestId("deemed-to-wizard")).toHaveCount(0);
  });

  test("정산 × §45의3 동시적용연도 이익 10억 → 큰 금액 10억 기준 · 추가 납부 29,100,000 (재산세제과-882)", async ({ page }) => {
    test.setTimeout(90_000);
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await fillSettlement(dialog);
      const sw = dialog.getByTestId("bo-settle-453-toggle").getByRole("switch");
      await sw.click();
      await expect(sw).toHaveAttribute("aria-checked", "true");
      await dialog.getByTestId("bo-settle-453-profit").fill("1000000000");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("bo-r-s-value")).toContainText("720,000,000");
    await expect(page.getByTestId("bo-r-s-applied")).toContainText("1,000,000,000");
    await expect(page.getByTestId("bo-r-s-tax")).toContainText("232,800,000");
    await expect(page.getByTestId("bo-r-s-additional")).toContainText("29,100,000");
  });
});
