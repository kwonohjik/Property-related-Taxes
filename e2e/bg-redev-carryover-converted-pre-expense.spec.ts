/**
 * E2E — 부담부증여 × 원조합원 재개발 × 이월과세 × 시가 평가 환산의 「인가전 분 필요경비」
 *
 * 계획서: docs/00-pm/bg-redev-statement-label.plan.md §5.1 (Q-1 a)
 * 종전: 칸을 숨기고 0을 보냈다 — 이월과세를 적용하지 않는 계산(B)이 채택되면 인가 전 비용이 공제되지 않았다.
 *
 * 실행(워크트리): E2E_PORT=3174 npx playwright test e2e/bg-redev-carryover-converted-pre-expense.spec.ts
 */
import { test, expect } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { seedWizard } from "./_helpers/split-acq-display";

const asset = {
  ...makeDefaultAsset(1),
  ...DIRECT_RESIDENCE,
  addressJibun: "서울 강남구 테스트동 1-1",
  assetKind: "redevelopment_apt",
  redevSubject: "apt",
  redevOriginalAssetType: "housing",
  redevApprovalLawBasis: "urban_renovation_art_74",
  redevApprovalDate: "2018-06-01",
  redevCompletionDate: "2021-09-01",
  redevRightsValue: "500000000",
  redevSettlementDirection: "pay",
  redevSettlementAmount: "200000000",
  redevPreApprovalExpenses: "0",
  redevManagementDisposalHousingPrice: "400000000",
  redevAcquisitionHousingPrice: "50000000",
  transferType: "burdened_gift",
  bgValuationMode: "sangjeungbeop_market",
  bgMarketValueAtTransfer: "1500000000",
  bgMortgageDebtAmount: "600000000",
  bgDonorRelation: "lineal_descendant",
  bgAcquisitionMethod: "converted",
  bgActualAcquisitionTotal: "300000000",
  standardPriceAtTransfer: "1500000000",
  bgCoDonorLandStdPriceAtAcq: "0",
  bgCoDonorBuildingStdPriceAtAcq: "50000000",
  bgCoDonorActualAcquisitionTotal: "50000000",
  acquisitionCause: "carryover_gift",
  acquisitionDate: "2017-05-01",
  carryover: {
    ...makeDefaultAsset(1).carryover,
    giftRegistryDate: "2017-05-01",
    donorAcquisitionDate: "2005-03-01",
    donorAcquisitionPrice: "50000000",
    giftDateValuation: "150000000",
    giftTaxAmount: "5000000",
    donorRelation: "spouse",
  },
};

const seed = {
  state: {
    formData: {
      assets: [asset],
      transferDate: "2026-02-16",
      filingDate: "2026-04-30",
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

test("부담부증여 이월과세 환산: 「인가전 분 필요경비」 칸이 보이고 B 채택에 공제된다", async ({ page }) => {
  test.setTimeout(240_000);
  await seedWizard(page, seed);

  const field = page.locator('[data-field="redevPreApprovalExpenses"]');
  await expect(field).toHaveCount(1);
  await expect(field).toContainText("증여 당시 평가액 × 채무비율)이 채택될 때만 채무비율만큼 공제되고");
  await expect(page.getByTestId("redev-pre-expense-lump-notice")).toHaveCount(0);
  if (!(await field.locator("input").first().isVisible())) await page.getByRole("button", { name: /3\s*취득/ }).first().click();
  await field.locator("input").first().fill("10000000");

  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
  const resP = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST");
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  const body = (await reqP).postDataJSON();
  expect((body.redevelopment as Record<string, unknown>).preApprovalExpenses).toBe(10_000_000);
  const res = await resP;
  expect(res.status()).toBe(200);
  const result = (await res.json()).data.result;
  expect(result.carryoverTaxationDetail.adoptedScenario).toBe("B");
  expect(result.redevelopmentDetail.preApproval.expenses).toBe(4_000_000);
  await page.locator('[data-print-id="form-table"]').first().waitFor({ timeout: 60_000 });
});
