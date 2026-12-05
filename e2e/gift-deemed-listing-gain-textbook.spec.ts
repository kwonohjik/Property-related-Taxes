import { test, expect } from "@playwright/test";
import { fillListingFacts } from "./_helpers/listing-gain-facts";

/**
 * E2E: 교재 계산사례 「주식 등의 상장 등에 따른 이익의 증여」 (2) — 「상증법」§41의3, 「상증령」§31의3⑤ 자동계산.
 * 증여일 2021.7.1 · 1주당 증여재산가액 10,000 · 50,000주 · 정산기준일(2023.9.30) 평가액 50,000.
 * 1주당 기업가치 실질증가이익 = (10,000 + 15,000 + 5,000) ÷ 30개월 × 27개월 = 27,000.
 * 증여이익 = (50,000 − 10,000 − 27,000) × 50,000 = 650,000,000 ≥ 기준금액 min(555,000,000, 3억) = 3억.
 */
test("§41의3 교재 사례(2) — 월수 산식 자동계산 27,000 → 증여이익 650,000,000", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-listing_gain").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const giftDate = dialog.getByTestId("deemed-gift-date");
  await giftDate.getByLabel("연도").fill("2021");
  await giftDate.getByLabel("월").fill("7");
  await giftDate.getByLabel("일", { exact: true }).fill("1");
  // 정산기준일 2023.9.30 = 상장일 2023.6.30부터 3개월이 되는 날
  await fillListingFacts(page, { event: ["2023", "6", "30"], market: "kosdaq" });

  await dialog.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("50000");
  await dialog.getByPlaceholder("1주당 과세가액(취득가액) (원)").fill("10000");
  await dialog.getByTestId("lg-corp-growth-mode-auto").click();
  await dialog.getByLabel("사업연도별 1주당 순손익액 합계", { exact: true }).fill("30000");
  await dialog.getByLabel("사업연도개시일~상장전일 월수", { exact: true }).fill("30");
  await dialog.getByLabel("증여·취득일~정산기준일 월수", { exact: true }).fill("27");
  await dialog.getByPlaceholder("증여·유상취득 주식수").fill("50000");
  await expect(dialog.getByTestId("lg-corp-growth-echo")).toContainText("27,000");
  await page.getByTestId("deemed-detail-confirm").click();

  const request = page.waitForRequest((r) => r.url().includes("/api/calc/") && r.method() === "POST");
  await page.getByTestId("deemed-calc-btn").click();
  expect((await request).postDataJSON()).toMatchObject({
    type: "listing_gain",
    corpGrowthAuto: {
      totalNetIncomePerShare: 30_000,
      monthsBusinessStartToListingPrevDay: 30,
      monthsAcqToSettlement: 27,
    },
  });

  await expect(page.getByTestId("deemed-result-value")).toContainText("650,000,000");
  const result = page.getByTestId("deemed-result");
  await expect(result.getByRole("row").filter({ hasText: "1주당 기업가치 실질증가이익" })).toContainText("27,000");
  await expect(result.getByRole("row").filter({ hasText: "1주당 이익" })).toContainText("13,000");
  await expect(result.getByRole("row").filter({ hasText: "기준금액" })).toContainText("300,000,000");
  // V-13 0단계 — 당초 증여 가산 정산 고지(세액 변화 없음)
  await expect(page.getByTestId("listing-settlement-notice")).toContainText("당초 증여세 과세가액에 더해 다시 계산");
});

// 나누어떨어지지 않는 합계 — 월평균을 먼저 절사하지 않는다(31,000 ÷ 30 × 27 = 27,900). 화면 미리보기와 결과가 같아야 한다.
test("§41의3 월수 산식 — 나누어떨어지지 않아도 미리보기·결과 27,900 → 605,000,000", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-listing_gain").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const giftDate = dialog.getByTestId("deemed-gift-date");
  await giftDate.getByLabel("연도").fill("2021");
  await giftDate.getByLabel("월").fill("7");
  await giftDate.getByLabel("일", { exact: true }).fill("1");
  // 정산기준일 2023.9.30 = 상장일 2023.6.30부터 3개월이 되는 날
  await fillListingFacts(page, { event: ["2023", "6", "30"], market: "kosdaq" });

  await dialog.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("50000");
  await dialog.getByPlaceholder("1주당 과세가액(취득가액) (원)").fill("10000");
  await dialog.getByTestId("lg-corp-growth-mode-auto").click();
  await dialog.getByLabel("사업연도별 1주당 순손익액 합계", { exact: true }).fill("31000");
  await dialog.getByLabel("사업연도개시일~상장전일 월수", { exact: true }).fill("30");
  await dialog.getByLabel("증여·취득일~정산기준일 월수", { exact: true }).fill("27");
  await dialog.getByPlaceholder("증여·유상취득 주식수").fill("50000");
  await expect(dialog.getByTestId("lg-corp-growth-echo")).toContainText("27,900");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("605,000,000");
});
