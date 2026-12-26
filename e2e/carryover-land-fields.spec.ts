/**
 * 이월과세 **토지** — 환산의 공시지가 조회(G-1)와 부담부증여 당초 증여자 칸(G-2).
 * 계획서 `docs/00-pm/carryover-land-fields-g1-g2.plan.md`. 공시지가 조회는 mock. 사람이 직접 한 수동 확인은 아니다(headless).
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "../lib/stores/calc-wizard-asset-carryover";
import { singleSeed, seedWizard, calculate } from "./_helpers/split-acq-display";
import { expandAssetSection } from "./_helpers/expandAssetSection";

const land = (over: Record<string, unknown> = {}, co: Record<string, unknown> = {}) => ({
  ...makeDefaultAsset(1),
  addressJibun: "서울 강남구 테스트동 1-1",
  regionCode: "1168010100",
  assetKind: "land",
  landNature: "standalone",
  acquisitionCause: "carryover_gift",
  acquisitionDate: "2023-06-01",
  actualSalePrice: "900000000",
  acquisitionArea: "100",
  transferArea: "100",
  carryover: {
    ...CARRYOVER_DEFAULTS,
    giftRegistryDate: "2023-06-01",
    donorAcquisitionDate: "2000-06-01",
    giftDateValuation: "600000000",
    giftTaxAmount: "0",
    donorRelation: "lineal",
    donorSameHousehold: "no",
    ...co,
  },
  ...over,
});

async function open(page: Page, asset: Record<string, unknown>, section: 2 | 3 = 3) {
  await page.route("**/api/address/**", (r) => {
    const url = new URL(r.request().url());
    if (!url.pathname.endsWith("/standard-price")) return r.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    const year = Number(url.searchParams.get("year"));
    return r.fulfill({
      json: { pnu: "1168010100100010001", priceType: "land_price", year: String(year), price: year >= 2024 ? 5_000_000 : 1_000_000, announcedDate: `${year}-05-31`, message: "조회" },
    });
  });
  await seedWizard(page, singleSeed([asset], { contractTotalPrice: "900000000" }));
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-asset-card-index="0"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  }, null, { timeout: 120_000 });
  await expandAssetSection(page, section);
  return page.locator('[data-asset-card-index="0"]');
}

const ESTIMATED = { useEstimatedAcquisition: true, estimationMode: "general" };

test("CLF-1: 토지 이월과세 환산 — 방식 1개 · 공시지가 조회가 총액을 채우고 그 값으로 계산", async ({ page }) => {
  test.setTimeout(240_000);
  const card = await open(page, land({}, ESTIMATED));
  await expect(card.locator('input[type="radio"][name^="carryoverEstimationMode"]')).toHaveCount(1);
  await expect(card.getByTestId("carryover-land-sec164-open")).toHaveCount(0);
  const acq = card.locator('[data-field="carryover.donorStandardPriceAtAcquisition"]').first();
  const tr = card.locator('[data-field="carryover.donorStandardPriceAtTransfer"]').first();
  await acq.getByRole("button", { name: "공시가격 조회" }).click();
  await expect(acq.locator('input[value="100,000,000"]')).toHaveCount(1);
  await tr.getByRole("button", { name: "공시가격 조회" }).click();
  await expect(tr.locator('input[value="500,000,000"]')).toHaveCount(1);
  const body = await calculate(page);
  expect([body.standardPriceAtAcquisition, body.standardPriceAtTransfer]).toEqual([100_000_000, 500_000_000]);
});

test("CLF-2: 증여자 취득이 1990.8.30. 전 — 취득시 조회 대신 §164④ 계산 버튼", async ({ page }) => {
  test.setTimeout(240_000);
  const card = await open(page, land({}, { ...ESTIMATED, donorAcquisitionDate: "1988-05-01" }));
  const acq = card.locator('[data-field="carryover.donorStandardPriceAtAcquisition"]').first();
  await expect(acq.getByRole("button", { name: "공시가격 조회" })).toHaveCount(0);
  await card.getByTestId("carryover-land-sec164-open").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("§164④ 환산");
  await expect(dialog.getByTestId("carryover-land-sec164-apply")).toBeDisabled();
});

test("CLF-3: 토지 부담부증여 이월과세 — 남은 건물 금액은 보이고, 지우면 칸이 사라져 계산된다", async ({ page }) => {
  test.setTimeout(240_000);
  const card = await open(
    page,
    land({
      transferType: "burdened_gift",
      bgValuationMode: "sangjeungbeop_standard",
      bgLendingDepositTotal: "300000000",
      bgMortgageDebtAmount: "200000000",
      bgDonorRelation: "lineal_descendant",
      bgAcquisitionMethod: "actual",
      standardPriceAtTransfer: "800000000",
      standardPriceAtAcq: "400000000",
      bgCoDonorLandStdPriceAtAcq: "100000000",
      bgCoDonorBuildingStdPriceAtAcq: "50000000", // 종전에 저장된 값
    }),
    2, // 부담부증여 입력은 ② 양도정보
  );
  await expect(card.getByTestId("bg-codonor-land-std")).toBeVisible();
  const input = card.getByTestId("bg-codonor-building-std");
  await expect(input).toBeVisible();
  // 사용자가 지우듯 — 클릭(전체 선택) 뒤 지우기 키
  await input.click();
  await expect(input).toBeFocused();
  await input.press("ControlOrMeta+a");
  await input.press("Backspace");
  await expect(card.getByTestId("bg-codonor-building-std")).toHaveCount(0);
  const body = (await calculate(page)) as { burdenedGiftInfo?: { carryoverDonorBasis?: Record<string, unknown> } };
  expect(body.burdenedGiftInfo?.carryoverDonorBasis?.buildingStdPriceAtAcquisition).toBe(0);
});
