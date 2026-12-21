/**
 * E2E: 가업승계 특례(조특법 §30의6) 연도 걸친 합산 — 회차별 증여일 구간 세율
 *
 * 근거: 법률 제19199호 부칙 §35① · 법률 제19936호 부칙 §38① · 사전-2024-법규재산-0526 질의1
 *   (1차 2021 과세표준은 30억까지 10%, 2차 2024는 120억 − 30억 = 90억까지 10%)
 *
 * [E2E-FBX-1] 2024-06-01 상장주식 20억(가업, 영위 30년) + 사전증여 2021-06-01 가업승계 특례 55억(납부 7억)
 *   합산 75억 − 10억 = 65억 → 2021 몫 50억 = 30억 × 10% + 20억 × 20% = 7억 · 2024 몫 15억 × 10% = 1.5억
 *   특례 세액 = 8.5억 − min(7억, §58② 한도 8.5억 × 50억 ÷ 65억 = 653,846,153) = 196,153,847 (수정 전 0)
 *   request body: priorGiftsWithin10Years[0].specialTreatmentType === "family_business" (⑬)
 * [E2E-FBX-2] 같은 사전증여를 150억(2020 한도 100억 초과)으로 넣으면 ⑧이 막는다
 */
import { test, expect, type Page } from "@playwright/test";
import {
  calcAndWaitResult,
  closePriorGiftModal,
  closeStockModal,
  fillDateAndVerify,
} from "./_helpers/tax-flow";

async function addListedStock(page: Page, shares: string): Promise<void> {
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /상장주식/ }).first().click();
  await page.getByPlaceholder(/종목명 검색 또는 자동조회 시 자동 입력/).fill("가업주식회사");
  await page.getByTestId("ls-security-info-shares").fill(shares);
  await page.getByTestId("ls-avg-price").fill("1000000");
}

async function addSpecialPrior(page: Page, opts: { year: string; amount: string; paid: string }): Promise<void> {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible({ timeout: 5_000 });
  await dialog.getByTestId("gift-prior-donor-select").selectOption("father");
  await dialog.getByRole("textbox", { name: "연도" }).first().fill(opts.year);
  await dialog.getByRole("textbox", { name: "월" }).first().fill("6");
  await dialog.getByRole("textbox", { name: "일" }).first().fill("1");
  const amount = dialog.getByPlaceholder("금액 입력").first();
  await amount.fill(opts.amount);
  await amount.press("Tab");
  await dialog.getByText("가업승계 §30의6").click();
  const paid = dialog.getByRole("textbox", { name: /그 회차에 납부한 특례세액/ });
  await expect(paid).toBeVisible();
  await paid.fill(opts.paid);
  await paid.press("Tab");
  await closePriorGiftModal(page);
}

async function setup(page: Page, prior: { year: string; amount: string; paid: string }): Promise<void> {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
  await page.getByRole("button", { name: /^다음/ }).click();
  // Step1: 상장주식 20억 (1,000,000원 × 2,000주)
  await addListedStock(page, "2000");
  await closeStockModal(page);
  await page.getByRole("button", { name: /^다음/ }).click();
  // Step2: 사전증여 — 가업승계 특례 회차
  await addSpecialPrior(page, prior);
  await page.getByRole("button", { name: /^다음/ }).click();
  // Step3: 가업승계 특례 선택·연령·영위기간·법인 총자산
  await page.getByText("조특법 과세특례 (§30의5·6)").click();
  await page.getByText("가업승계 증여세 과세특례 (§30의6)").click();
  await page.getByTestId("gift-special-donee-age").fill("40");
  await page.getByTestId("gift-special-donor-age").fill("70");
  await page.getByPlaceholder("영위 기간 입력").fill("30");
  await page.getByTestId("corporate-total-assets").first().fill("2000000000");
}

test.describe("가업승계 연도 걸친 합산 — 회차별 세율 (부칙 §35①·§38①)", () => {
  test("[E2E-FBX-1] 2021 특례 55억(7억) + 2024 20억 → 회차별 줄 · §58② 한도 줄 · 특례 세액 196,153,847", async ({ page }) => {
    test.setTimeout(120_000);
    await setup(page, { year: "2021", amount: "5500000000", paid: "700000000" });

    const reqPromise = page.waitForRequest((req) => req.url().includes("/api/calc/gift") && req.method() === "POST");
    await calcAndWaitResult(page, { taxType: "gift" });
    const body = (await reqPromise).postDataJSON() as {
      priorGiftsWithin10Years: { specialTreatmentType?: string; giftDate: string; priorSpecialTaxPaid?: number }[];
    };
    expect(body.priorGiftsWithin10Years[0].specialTreatmentType).toBe("family_business");
    expect(body.priorGiftsWithin10Years[0].giftDate).toBe("2021-06-01");

    await expect(page.getByText("조특법 과세특례 스트림").first()).toBeVisible({ timeout: 10_000 });
    await expect(
      page.getByText("종전 특례분(2021-06-01) 과세표준 몫 5,000,000,000 = 3,000,000,000 × 10% + 2,000,000,000 × 20%"),
    ).toBeVisible();
    await expect(page.getByText("이번 증여분(2024-06-01) 과세표준 몫 1,500,000,000 = 1,500,000,000 × 10%")).toBeVisible();
    await expect(page.getByText(/회차별 산출세액 합계\(과세표준 = 가업승계 한도 안 과세가액 − 공제 10억원, 증여일 순 회차 몫으로 나눔\) − 종전 특례 기납부세액 공제\(§58② 한도 안\)/)).toBeVisible();
    await expect(page.getByText(/§58② 한도 = 특례 산출세액 850,000,000 ×/)).toBeVisible();
    await expect(page.getByText("종전 특례 기납부세액 공제 (§58 — 낸 세액 700,000,000과 한도 중 작은 금액)")).toBeVisible();
    await expect(page.getByText("- 653,846,153")).toBeVisible();
    await expect(page.getByText("196,153,847").first()).toBeVisible();
  });

  test("[E2E-FBX-2] 2020 특례 150억(그 증여일 한도 100억 초과) → ⑧ 차단", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/calc/gift-tax");
    await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
    await page.getByRole("button", { name: /^다음/ }).click();
    await addListedStock(page, "2000");
    await closeStockModal(page);
    await page.getByRole("button", { name: /^다음/ }).click();
    await addSpecialPrior(page, { year: "2020", amount: "15000000000", paid: "1600000000" });
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText(/사전증여 1: .*한도 100억/).first()).toBeVisible({ timeout: 10_000 });
  });
});
