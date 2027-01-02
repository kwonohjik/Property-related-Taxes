/**
 * E2E — 부담부증여 × 다른 사람의 앞 증여 (2027-01-02)
 *
 *  · OD-1 양도세 계산기: 사전증여 행에서 「이번 증여자와 다른 사람의 증여」를 켜면 증여일·가액만 남고, 조부 증여가 쓴 공제가 앞 회차에 반영된다.
 *  · OD-2 증여세 계산기: 증여자가 「기타」(타인)여도 양도소득세까지 계산된다(종전 400) — 요청에 사전증여가 없다.
 *
 * 실행(워크트리): E2E_PORT=3302 npx playwright test e2e/burdened-gift-other-donor-prior.spec.ts
 */
import { test, expect } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWizard } from "./_helpers/split-acq-display";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";
import { addApartmentWithDebt, enableBurdenedTransferToggle, fillApartmentTransferInfo } from "./_helpers/gift-burdened-transfer";

const row = (giftDate: string, giftAmount: string, giftTaxBase: string, computedTax: string) => ({ giftDate, giftAmount, giftTaxPaid: "0", giftTaxBase, computedTax });
/** 시가 10억 · 인수채무 9.7억 → 증여분 3천만 · 부 2014-12 3천만 · 부 2017-02 10억 */
const asset = {
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 1-1", assetKind: "general_building", acquisitionCause: "purchase", acquisitionDate: "2015-03-01", gbBuildingAcquisitionCause: "purchase",
  gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbZoneType: "general_residential", gbTransferLandPricePerSqm: "2000000", gbTransferBuildingValue: "200000000",
  gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "100000000", transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1000000000",
  bgMortgageDebtAmount: "970000000", bgMortgageSetAmount: "970000000", bgDonorRelation: "lineal_ascendant_adult", bgAcquisitionMethod: "actual", bgActualAcquisitionLand: "250000000", bgActualAcquisitionBuilding: "250000000",
  bgPriorUsedDeduction: "0",
  bgPriorGifts: [row("2014-12-01", "30000000", "0", "0"), row("2017-02-01", "1000000000", "1000000000", "240000000")],
};

test("OD-1 양도세 계산기: 조부 증여 행을 넣으면 증여세 과세표준 1,000,000,000 (넣지 않으면 980,000,000)", async ({ page }) => {
  test.setTimeout(180_000);
  await seedWizard(page, {
    state: { formData: { assets: [asset], transferDate: "2026-03-01", filingDate: "2026-04-30", contractTotalPrice: "", householdHousingCount: "2", isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false }, pendingMigration: false },
    version: 0,
  });
  await page.waitForFunction(() => { const el = document.querySelector("input"); return !!el && Object.keys(el).some((k) => k.startsWith("__react")); });
  const calculate = async () => {
    const respP = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
    await page.getByRole("button", { name: "가산세", exact: true }).first().click();
    await page.getByRole("button", { name: "세금 계산하기" }).click();
    const resp = await respP;
    expect(resp.status()).toBe(200);
    return (await resp.json()).data.transferBurdenedGiftBreakdown.giftTax as { taxBase: number; finalTax: number };
  };

  await expandAssetSection(page, 2, 0);
  await page.getByRole("button", { name: "+ 사전증여 추가" }).click();
  await expect(page.locator('[data-field="bgPriorGifts.2.computedTax"]')).toBeVisible();
  const toggle = page.getByRole("switch", { name: /이번 증여자와 다른 사람의 증여/ }).nth(2);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator('[data-field="bgPriorGifts.2.computedTax"]')).toHaveCount(0);
  const card = page.getByText("사전증여 #3", { exact: true }).locator("xpath=../..");
  await fillDateAndVerify(page, { year: "2015", month: "6", day: "1" }, { scope: card });
  const amount = card.getByRole("textbox").last();
  await amount.click();
  await fillAndVerify(amount, "100000000");
  await card.screenshot({ path: test.info().outputPath("other-donor-row.png") });

  const withGrandparent = await calculate();
  expect([withGrandparent.taxBase, withGrandparent.finalTax]).toEqual([1_000_000_000, 6_780_584]);
  await expect(page.getByTestId("bg-combined-tax").first()).toContainText("6,780,584");
});

test("OD-2 증여세 계산기: 증여자가 기타(타인)여도 부담부증여 양도소득세가 계산된다", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "15" });
  await page.locator("select").first().selectOption("other");
  await page.getByRole("button", { name: /^다음/ }).click();
  const dialog = await addApartmentWithDebt(page);
  await enableBurdenedTransferToggle(dialog);
  await fillApartmentTransferInfo(dialog);
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  expect(resp.request().postData()).not.toContain("priorGiftsWithin10Years");
  await expect(page.getByText("부담부증여 양도소득세 (채무인수분)")).toBeVisible();
  await expect(page.getByText(/양도소득세 계산에 실패했습니다/)).toHaveCount(0);
});
