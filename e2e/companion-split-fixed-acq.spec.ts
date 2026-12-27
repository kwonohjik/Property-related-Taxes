/**
 * E2E — 함께 양도 두 번째 자산 × 매매 별개 취득 (2026-10-21)
 *
 * 계획서: docs/00-pm/companion-split-fixed-acq-price.plan.md (Q-1 a)
 *
 * 종전: ⑧은 통과하는데 계산 요청이 400 `companionAssets.0.fixedAcquisitionPrice`(화면에 없는 자산 전체 취득가액)였다.
 * 지금: 계산되고, 요청에는 자산 전체 취득가액 없이 토지·건물 파트 가액만 실린다.
 *
 * 실행(워크트리): E2E_PORT=3276 npx playwright test e2e/companion-split-fixed-acq.spec.ts
 */
import { test, expect } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { calculate, seedWizard } from "./_helpers/split-acq-display";

const first = {
  ...makeDefaultAsset(1),
  ...DIRECT_RESIDENCE,
  addressJibun: "서울 강남구 테스트동 2-2",
  // 비조정 지역 코드(인천 서구) — 강남 코드면 양도 당시 조정대상지역이라 ⑧ 「같은 날 양도 주택 묶음」 차단이 먼저 걸려(④와 같은 실효값 —
  //   regulated-area-skip-step4 계획서 R-3 · Step4를 거친 경우와 같다) 이 테스트가 보는 두 번째 자산 계산 요청이 나가지 않는다.
  regionCode: "2826010100",
  assetKind: "housing",
  acquisitionCause: "purchase",
  acquisitionDate: "2010-03-02",
  fixedAcquisitionPrice: "300000000",
  actualSalePrice: "400000000",
};

const second = {
  ...makeDefaultAsset(2),
  assetId: "a2",
  addressJibun: "서울 강남구 테스트동 1-1",
  // SR1225-79(Q-40) — 묶인 주택 중 하나라도 조정대상지역이면 같은 날 양도 묶음 차단이 걸린다. 두 번째 자산도 비조정 지역 코드(인천 서구)로 둔다.
  regionCode: "2826010100",
  assetKind: "housing",
  acquisitionCause: "purchase",
  acquisitionDate: "2015-06-01",
  hasSeperateLandAcquisitionDate: true,
  landAcquisitionDate: "2003-06-01",
  landAcqMode: "actual",
  buildingAcqMode: "actual",
  landAcquisitionPrice: "300000000",
  buildingAcquisitionPrice: "250000000",
  saleSplitMode: "actual",
  landTransferPrice: "1200000000",
  buildingTransferPrice: "300000000",
  actualSalePrice: "1500000000",
  landStandardPriceAtTransfer: "900000000",
  buildingStandardPriceAtTransfer: "600000000",
};

const seed = {
  state: {
    formData: {
      assets: [first, second],
      transferDate: "2025-06-30",
      filingDate: "2025-08-31",
      contractTotalPrice: "1900000000",
      bundledSaleMode: "actual",
      householdHousingCount: "2",
      householdNoOtherHousesConfirmed: true,
      householdNoPresaleRightsConfirmed: true,
      isOneHousehold: false,
      isRegulatedArea: false,
      wasRegulatedAtAcquisition: false,
      isUnregistered: false,
    },
    pendingMigration: false,
  },
  version: 0,
};

test("두 번째 자산이 매매 별개 취득이어도 계산된다 — 요청에 자산 전체 취득가액 없이 파트 가액만", async ({ page }) => {
  test.setTimeout(240_000);
  await seedWizard(page, seed);
  const body = await calculate(page);
  const comp = (body.companionAssets as Record<string, unknown>[])[0];
  expect(comp.isSeparateAcquisition).toBe(true);
  expect(comp.fixedAcquisitionPrice).toBeUndefined();
  expect(comp.landAcquisitionPrice).toBe(300_000_000);
  expect(comp.buildingAcquisitionPrice).toBe(250_000_000);
  await expect(page.getByText("입력값이 올바르지 않습니다")).toHaveCount(0);
});
