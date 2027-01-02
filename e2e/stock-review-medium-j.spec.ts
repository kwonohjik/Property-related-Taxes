/**
 * 주식 리뷰 묶음 J — 다종목 이력에서 기타자산 종목을 골라 합산(ST-60) · 기타자산 2종목의 합계 산출세액과 전자신고 공제(ST-62·63)
 * · §94② 주식의 예정신고 기간(ST-59)
 * 설계: docs/02-design/features/stock-review-medium-J.design.md
 *
 * 이력을 IndexedDB에 넣고 시작한다. 폼은 앱의 기본 폼에서 출발한다. 세액은 손계산이다.
 */
import { expect, test, type Page } from "@playwright/test";
import { putCalculationRecord } from "./_helpers/history-seed";
import { createInitialStockFormData } from "../lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "../lib/stores/calc-wizard-stock-types";
import type { StockTransferFormData } from "../lib/stores/calc-wizard-stock-form";

type F = Partial<StockTransferFormData>;
const NOW = "2024-09-17T00:00:00.000Z";

/** 비상장 대주주 · 1,000주 × (300,000 − 100,000) = 차익 2억 */
const stock = (securityName: string, o: F = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName,
  marketType: "unlisted",
  isMajorShareholder: true,
  selfShareRatio: "10",
  selfMarketCap: "10000000000",
  combinedShareRatio: "0",
  combinedMarketCap: "0",
  totalIssuedShares: "100000",
  priorYearEndDate: "2023-12-31",
  acquisitionDate: "2020-01-02",
  transferDate: "2024-06-15",
  shareCount: "1000",
  transferActualInputMode: "per_share",
  perShareTransferPrice: "300000",
  acquisitionMode: "actual",
  acquisitionActualInputMode: "per_share",
  perShareAcquisitionPrice: "100000",
  expenseMode: "actual",
  filingType: "preliminary",
  filingDate: "2024-08-31",
  ...o,
});
/** 라목(부동산과다보유 법인 주식) — 기타자산(소득세법 §94②) */
const heavy = (name: string, o: F = {}) => stock(name, { isHeavyRealEstateForRate: true, ...o });

const record = (id: string, taxType: string, title: string, inputData: unknown, resultData: unknown) => ({
  id, userId: "local-user", taxType, title, inputData, resultData, taxLawVersion: "2024",
  linkedCalculationId: null, clientId: null, createdAt: NOW, updatedAt: NOW,
});

async function seed(page: Page, path: string, ...records: unknown[]) {
  await page.goto(path);
  for (const r of records) await putCalculationRecord(page, r);
  await page.reload();
  await page.waitForLoadState("networkidle");
}

/** 이력 「편집」 → 3단계 */
async function editToStep3(page: Page) {
  await page.getByRole("button", { name: "편집" }).first().click();
  await expect(page.getByPlaceholder("종목명을 입력하세요")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "필요경비·신고 단계로 이동" }).click();
  await expect(page.getByRole("button", { name: "결과 보기" })).toBeVisible({ timeout: 30_000 });
}
const stockResponse = (page: Page) =>
  page.waitForResponse((r) => r.url().endsWith("/api/calc/stock-transfer") && r.request().method() === "POST", { timeout: 60_000 });

test.beforeEach(() => test.setTimeout(180_000));

test("J-1: 다종목 이력에서 고른 기타자산 종목만 다시 계산해 부동산과 합산한다", async ({ page }) => {
  const realEstate = {
    groupTaxes: [], calculatedTaxByGroups: 149_060_000, calculatedTax: 149_060_000, taxBase: 437_500_000,
    clause1BucketTaxBase: 437_500_000, clause1BucketTax: 149_060_000, clause8TaxBase: 0, clause8Tax: 0,
    basicDeduction: 2_500_000, reductionAmount: 0,
  };
  const g = { basicDeductionGroup: "real_estate_and_other_asset" };
  await seed(
    page,
    "/calc/cross-104-5",
    record("j-re", "transfer", "부동산 다건 2024", { __multiTransfer: true, taxYear: 2024 }, realEstate),
    record(
      "j-oa", "stock_transfer", "주식 다종목 2024",
      { __multiStock: true, items: [stock("비상장C"), heavy("라목A"), heavy("라목B")] },
      { items: [{ basicDeductionGroup: "stock" }, g, g] },
    ),
  );

  const card = page.getByTestId("cross-candidate").filter({ hasText: "주식 다종목 2024" });
  await expect(card.getByRole("switch")).toHaveCount(2); // 주식 종목은 목록에 없다
  await expect(card.getByTestId("other-asset-item-1")).toContainText("라목A");
  await expect(card.getByTestId("other-asset-item-2")).toContainText("라목B");

  let response = stockResponse(page);
  await card.getByRole("button", { name: "다시 계산" }).click();
  const body = JSON.parse((await response).request().postData() ?? "{}");
  expect(body.items).toHaveLength(2);
  await expect(card.getByText("다시 계산함")).toBeVisible({ timeout: 30_000 });

  await page.getByText("부동산 다건 2024").click();
  await card.getByRole("radio").click();
  await page.getByRole("button", { name: "합산 계산" }).click();
  // (437,500,000 + 397,500,000) × 42% − 35,940,000
  await expect(page.getByText("314,760,000").first()).toBeVisible({ timeout: 30_000 });

  // 종목을 끄면 앞 결과를 버리고, 한 종목은 단건으로 다시 계산한다
  await card.getByRole("switch", { name: /라목B/ }).click();
  await expect(page.getByText("314,760,000")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "합산 계산" })).toBeDisabled();
  response = stockResponse(page);
  await card.getByRole("button", { name: "다시 계산" }).click();
  expect(JSON.parse((await response).request().postData() ?? "{}").items).toBeUndefined();

  // 모두 끄면 할 일을 적는다
  await expect(card.getByText("다시 계산함")).toBeVisible({ timeout: 30_000 });
  await card.getByRole("switch", { name: /라목A/ }).click();
  await expect(card.getByText("기타자산 종목을 하나 이상 고르세요.")).toBeVisible();
});

test("J-2: 기타자산 2종목 · 전자신고 — 신고서 24-4행과 합산 카드가 차이를 적고 공제는 합계에만 있다", async ({ page }) => {
  const e: F = { isElectronicFiling: true };
  await seed(page, "/history", record("j-2", "stock_transfer", "주식 다종목 2024", { __multiStock: true, items: [heavy("라목A", e), heavy("라목B", e)] }, {}));
  await editToStep3(page);
  const response = stockResponse(page);
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await response;
  expect(resp.ok(), await resp.text()).toBeTruthy();

  await expect(page.getByText("기타자산 합산 산출세액 (소득세법 §104⑤)")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/종목별 산출세액의 합 111,170,000원 = 차이 21,890,000원/)).toBeVisible();
  await expect(page.getByTestId("stock-aggregate-electronic-credit")).toContainText("20,000원");
  const row = (label: string) => page.locator("tr").filter({ hasText: label }).first();
  await expect(row("24-4.")).toContainText("21,890,000");
  await expect(row("25. 산출세액")).toContainText("133,060,000");
  await expect(row("28. 전자신고 세액공제").getByText("20,000")).toHaveCount(1);
});

test("J-3: 부동산과다보유 법인 주식을 2월·5월에 나눠 팔면 예정신고를 달 단위로 막고, 확정신고로 바꾸면 간다", async ({ page }) => {
  const form = heavy("라목A", {
    lotsMode: "split",
    costAllocationMethod: "fifo",
    acquisitionLots: [
      { ...createEmptyAcquisitionLot(), id: "a", acquisitionDate: "2020-01-02", shareCount: "1000", perShareAcquisitionPrice: "100000" },
    ],
    transferLots: [
      { id: "t1", transferDate: "2024-02-20", shareCount: "500", perShareTransferPrice: "300000" },
      { id: "t2", transferDate: "2024-05-15", shareCount: "500", perShareTransferPrice: "300000" },
    ],
  });
  await seed(page, "/history", record("j-3", "stock_transfer", "라목A 2024", form, {}));
  await editToStep3(page);
  await page.getByRole("button", { name: "결과 보기" }).click();
  await expect(page.getByText(/서로 다른 달\(2024년 2월·2024년 5월\)/).first()).toBeVisible({ timeout: 10_000 });

  await page.getByRole("radio", { name: "확정신고" }).first().click();
  const response = stockResponse(page);
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await response;
  expect(resp.ok(), await resp.text()).toBeTruthy();
  expect((await resp.json()).result.calculatedTax).toBe(55_110_000);
});
