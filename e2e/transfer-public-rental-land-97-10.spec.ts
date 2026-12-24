/**
 * 공공매입임대주택 건설용 토지 감면(조특법 §97의10) — 선택 → 질문 → 계산 → 결과 카드.
 *
 * 토지 20억/4억 · 2005-01-01 취득 → 산출세액 436,935,000. 15% = 65,540,250 · 10% = 43,693,500.
 */
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { gotoTransferHoldingsStep } from "./_helpers/transfer-seed";

async function seed(page: Page, transferDate: string) {
  await gotoTransferHoldingsStep(page, {
    houses: [],
    assetOver: {
      assetKind: "land", addressJibun: "제주특별자치도 제주시 1-1", regionCode: "5011010100", acquisitionDate: "2005-01-01",
      actualSalePrice: "2000000000", fixedAcquisitionPrice: "400000000", acquisitionArea: "100", transferArea: "100",
    },
    formOver: { transferDate, filingDate: "", contractTotalPrice: "2000000000", isRegulatedArea: false, householdHousingCount: "0" },
  });
  await page.getByRole("button", { name: "감면·공제" }).first().click();
  await page.getByText("공공매입임대주택 건설용 토지 감면 (§97의10)").click();
}
async function calculate(page: Page) {
  await page.getByRole("button", { name: "가산세" }).first().click();
  const response = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST");
  await page.getByRole("button", { name: /계산하기/ }).click();
  const res = await response;
  expect(res.ok()).toBe(true);
  return (await res.json()).data.result;
}

test("2027년 양도 — 요건을 확인하면 15%를 감면한다", async ({ page }) => {
  await seed(page, "2027-06-01");
  await page.getByTestId("prl-qualified-0").getByText("예", { exact: true }).click();
  await expect(page.getByTestId("filed-from-2027-land-0")).toHaveCount(0);
  const r = await calculate(page);
  expect([r.calculatedTax, r.reductionAmount]).toEqual([436_935_000, 65_540_250]);
  await expect(page.getByText("공공매입임대주택 건설용 토지 감면 상세 (조특법 §97의10)")).toBeVisible();
});

test("2026-12-01 양도 — 2027년 이후 신고하면 규정을 고른다", async ({ page }) => {
  await seed(page, "2026-12-01");
  await page.getByTestId("prl-qualified-0").getByText("예", { exact: true }).click();
  await page.getByTestId("filed-from-2027-land-0").getByText("예", { exact: true }).click();
  await page.getByTestId("prl-rule-0").getByText("종전 규정 10%").click();
  const r = await calculate(page);
  expect(r.reductionAmount).toBe(43_693_500);
  await expect(page.getByText("10% — 종전 규정(종합한도에 합산하지 않음)")).toBeVisible();
});

test("자경농지 감면과 함께 고르면 세액 합계가 작은 쪽을 적용하고 진 감면에 표시한다", async ({ page }) => {
  await seed(page, "2027-06-01");
  await page.getByTestId("prl-qualified-0").getByText("예", { exact: true }).click();
  await page.getByText("자경농지 감면 (§69)").click();
  await page.getByText("자경 기간 입력").locator("..").locator("input").first().fill("10");
  const r = await calculate(page);
  // §69 한도 1억 · 농특세 없음 < §97의10 65,540,250 · 농특세 20%
  expect([r.reductionTypeApplied, r.reductionAmount]).toEqual(["self_farming", 100_000_000]);
  await expect(page.getByText(/중복배제 — 아래 감면은/)).toHaveCount(1);
});
