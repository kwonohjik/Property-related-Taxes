/**
 * 분양권 이월과세 환산 — 방식은 일반 하나 · 기준시가는 납입액 + 프리미엄 · 개산공제 1%.
 * 계획서 `docs/00-pm/presale-carryover-estimation.plan.md`. 사람이 직접 한 수동 확인은 아니다(headless).
 */
import { test, expect } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "../lib/stores/calc-wizard-asset-carryover";
import { singleSeed, seedWizard, calculate } from "./_helpers/split-acq-display";
import { expandAssetSection } from "./_helpers/expandAssetSection";

test("PCE-1: 분양권 이월과세 환산 — 방식 1개 · 1% 표시 · 그 값으로 계산", async ({ page }) => {
  test.setTimeout(240_000);
  const asset = {
    ...makeDefaultAsset(1),
    addressJibun: "서울 강남구 테스트동 1-1",
    regionCode: "1168010100",
    assetKind: "presale_right",
    acquisitionCause: "carryover_gift",
    acquisitionDate: "2023-06-01",
    actualSalePrice: "900000000",
    carryover: {
      ...CARRYOVER_DEFAULTS,
      giftRegistryDate: "2023-06-01",
      donorAcquisitionDate: "2000-06-01",
      giftDateValuation: "600000000",
      giftTaxAmount: "0",
      donorRelation: "lineal",
      donorSameHousehold: "no",
      useEstimatedAcquisition: true,
      estimationMode: "general",
      donorStandardPriceAtAcquisition: "200000000",
      donorStandardPriceAtTransfer: "500000000",
    },
  };
  await seedWizard(page, singleSeed([asset], { contractTotalPrice: "900000000" }));
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-asset-card-index="0"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  }, null, { timeout: 120_000 });
  await expandAssetSection(page, 3);
  const card = page.locator('[data-asset-card-index="0"]');
  await expect(card.locator('input[type="radio"][name^="carryoverEstimationMode"]')).toHaveCount(1);
  await expect(card).toContainText("납입한 금액 + 프리미엄");
  await expect(card).toContainText("취득시 기준시가 × 1%");
  await expect(card).toContainText("2,000,000");
  const body = await calculate(page);
  expect([body.standardPriceAtAcquisition, body.standardPriceAtTransfer]).toEqual([200_000_000, 500_000_000]);
});
