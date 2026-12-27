/**
 * E2E: 함께 양도 둘째 자산(토지)의 다필지. 계획서: docs/00-pm/companion-multi-parcel-support.plan.md §5
 *
 *   CMP-1. 둘째 토지에서 토글을 켜고 필지 2개를 입력 → 계산 · request body `companionAssets[0].parcels` 2건 · 200
 *   CMP-2. 둘째 자산 필지의 취득가액을 비우고 「다음」 → 「자산 2: 필지 1: …」
 *   CMP-3. 단건 토지에 단기 필지 + 장기 필지 → 필지 카드에 필지마다 다른 세율 문구
 *   CMP-4. 수용 감면(조특법 §77) — 사업인정고시일 2년 전까지 취득한 필지만 감면대상으로 보인다
 *   CMP-5. 개발제한구역 감면(조특법 §77의3) — 필지마다 감면율(40% · 25% · 없음)을 정해 보인다
 *   CMP-7. 토지·건물을 따로 취득한 주택 — 개발제한구역 감면을 토지분·건물분으로 나눠 판정한다
 *   CMP-8. 환산 필지 + 실가 필지 — 상세명세서가 필지마다 산정방식(환산취득가·실거래가, 개산공제·양도비)을 적는다
 *   CMP-9. 감정가액 + 실가 함께 양도 — 합계 줄 산정방식 이름 · 차감되지 않은 자본적지출 주석
 *   CMP-6. 대토보상 감면(조특법 §77의2) — 사업인정고시일 2년 전까지 취득한 필지만 감면대상으로 보인다
 * 세액은 DB 세율에 따라 달라 단언하지 않는다(vitest anchor `companion-multi-parcel.anchor.test.ts`가 mock 세율로 고정).
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { rosterForDeclaredCount } from "./_helpers/roster-for-declared-count";

const PARCEL = {
  id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "", acquisitionArea: "60", transferArea: "60",
  standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0",
  useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same",
};
const land = (n: number, over: Record<string, unknown> = {}) => ({
  ...makeDefaultAsset(n), assetId: `a${n}`, addressJibun: `서울 강남구 테스트동 ${n}-1`, assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
  actualSalePrice: "500,000,000", fixedAcquisitionPrice: "300,000,000", standardPriceAtTransfer: "500,000,000", acquisitionArea: "100", transferArea: "100", ...over,
});

async function seed(page: Page, second?: unknown, first: unknown = land(1)) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor({ timeout: 120_000 });
  const formData = rosterForDeclaredCount({
    assets: second ? [first, second] : [first], transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
    isUnregistered: false, contractTotalPrice: second ? "1000000000" : "500000000", bundledSaleMode: "actual",
  });
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), { state: { formData, pendingMigration: false }, version: 0 });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await expandAssetSection(page, 3, 0);
  if (second) await expandAssetSection(page, 3, 1);
}
const card = (page: Page) => page.locator('[data-asset-card-index="1"]');
const field = (page: Page, i: number, name: string) => {
  const f = card(page).locator(`[data-field="parcels.${i}.${name}"]`);
  return f.locator("input").or(f.and(page.locator("input"))).first();
};
const next = (page: Page) => page.getByRole("main").getByRole("button", { name: "다음" });

test.describe("함께 양도 둘째 자산 다필지", () => {
  test.setTimeout(240_000);

  test("CMP-1: 토글 ON → 필지 2개 입력 → 계산", async ({ page }) => {
    await seed(page, land(2, { parcels: [PARCEL, { ...PARCEL, id: "p2", acquisitionDate: "2010-01-01", acquisitionArea: "40", transferArea: "40" }] }));
    await card(page).getByRole("switch", { name: /여러 필지를 각각 다른 시기에 취득했나요/ }).click();
    await field(page, 0, "acquisitionPrice").fill("60000000");
    await field(page, 1, "acquisitionPrice").fill("40000000");
    await card(page).screenshot({ path: "test-results/cmp-1-card.png" });
    const res = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 90_000 });
    for (let i = 0; i < 4; i++) {
      const calc = page.getByRole("button", { name: /계산하기/ }).last();
      if (await calc.isVisible()) { await calc.click(); break; }
      await next(page).click();
      await page.waitForTimeout(400);
    }
    const r = await res;
    expect(r.status()).toBe(200);
    const body = r.request().postDataJSON();
    expect(body.parcels).toBeUndefined();
    expect(body.companionAssets[0].parcels.map((p: Record<string, unknown>) => [p.acquisitionDate, p.acquisitionPrice, p.transferArea])).toEqual([["2015-01-01", 60_000_000, 60], ["2010-01-01", 40_000_000, 40]]);
    // 신고서 표 — 둘째 자산 열의 취득가액이 필지 합계(1억)다.
    await expect(page.getByRole("columnheader", { name: /자산 2/ }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("row", { name: /^취득가액/ }).first()).toContainText("100,000,000");
    await page.screenshot({ path: "test-results/cmp-1-result.png", fullPage: true });
  });

  test("CMP-2: 둘째 자산 필지 취득가액 빈칸 → 자산 이름이 붙은 오류", async ({ page }) => {
    await seed(page, land(2, { parcelMode: true, parcels: [PARCEL] }));
    await next(page).click();
    await expect(page.getByText("자산 2: 필지 1: 취득가액을 입력하세요.").first()).toBeVisible();
    await expect(field(page, 0, "acquisitionPrice")).toBeInViewport();
  });

  test("CMP-3: 단기 필지 + 장기 필지 → 필지마다 자기 취득일로 정한 세율을 보인다", async ({ page }) => {
    const parcels = [{ ...PARCEL, acquisitionDate: "2025-08-01", acquisitionPrice: "60000000" }, { ...PARCEL, id: "p2", acquisitionDate: "2010-01-01", acquisitionPrice: "40000000", acquisitionArea: "40", transferArea: "40" }];
    await seed(page, undefined, land(1, { parcelMode: true, parcels }));
    const res = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 90_000 });
    for (let i = 0; i < 4; i++) {
      const calc = page.getByRole("button", { name: /계산하기/ }).last();
      if (await calc.isVisible()) { await calc.click(); break; }
      await next(page).click();
      await page.waitForTimeout(400);
    }
    expect((await res).status()).toBe(200);
    const rows = page.getByTestId("parcel-rate-basis");
    await expect(rows).toHaveCount(2, { timeout: 30_000 });
    await expect(rows).toHaveText([/보유 1년 미만 — 50%/, /보유 2년 이상 — 기본세율/]);
    await page.screenshot({ path: "test-results/cmp-3-result.png", fullPage: true });
  });

  test("CMP-4: 수용 감면 — 필지마다 취득 시기 요건을 판정해 보인다", async ({ page }) => {
    const parcels = [{ ...PARCEL, acquisitionDate: "2010-01-01", acquisitionPrice: "60000000" }, { ...PARCEL, id: "p2", acquisitionDate: "2023-06-01", acquisitionPrice: "40000000", acquisitionArea: "40", transferArea: "40" }];
    await seed(page, undefined, land(1, {
      parcelMode: true, parcels, transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-01",
      reductions: [{ type: "public_expropriation", expropriationCash: "500000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-01" }],
    }));
    const res = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 90_000 });
    for (let i = 0; i < 4; i++) {
      const calc = page.getByRole("button", { name: /계산하기/ }).last();
      if (await calc.isVisible()) { await calc.click(); break; }
      await next(page).click();
      await page.waitForTimeout(400);
    }
    expect((await res).status()).toBe(200);
    const rows = page.getByTestId("parcel-reduction-basis");
    await expect(rows).toHaveText([/감면대상/, /감면 제외/], { timeout: 30_000 });
    await expect(page.getByTestId("expropriation-part-wise")).toContainText("감면대상 필지 1 양도소득금액");
    await page.screenshot({ path: "test-results/cmp-4-result.png", fullPage: true });
  });

  const calculate = async (page: Page) => {
    const res = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 90_000 });
    for (let i = 0; i < 4; i++) {
      const calc = page.getByRole("button", { name: /계산하기/ }).last();
      if (await calc.isVisible()) { await calc.click(); break; }
      await next(page).click();
      await page.waitForTimeout(400);
    }
    expect((await res).status()).toBe(200);
  };
  const lot = (id: string, acquisitionDate: string, area: string) => ({ ...PARCEL, id, acquisitionDate, acquisitionPrice: "40000000", acquisitionArea: area, transferArea: area });

  test("CMP-8: 환산 필지 + 실가 필지 → 명세서가 필지마다 산정방식을 적는다", async ({ page }) => {
    const est = { ...PARCEL, acquisitionMethod: "estimated", standardPricePerSqmAtAcq: "1000000", standardPricePerSqmAtTransfer: "5000000", capitalExpenditure: "1000000" };
    await seed(page, undefined, land(1, { parcelMode: true, parcels: [est, { ...lot("p2", "2010-01-01", "40"), transferExpense: "2000000" }] }));
    await calculate(page);
    const body = page.locator("body");
    await expect(body).toContainText("취득가액 100,000,000 = 필지 1 환산취득가 60,000,000 + 필지 2 실거래가 40,000,000", { timeout: 30_000 });
    await expect(body).toContainText("필요경비 3,800,000 = 필지 1 개산공제 1,800,000 + 필지 2 양도비 2,000,000");
    await expect(body).toContainText("환산 필지의 자본적지출·양도비 1,000,000은 필요경비개산공제로 갈음되어 차감되지 않습니다");
    await expect(body).not.toContainText("(실제 거래가액)");
    await page.screenshot({ path: "test-results/cmp-8-result.png", fullPage: true });
  });

  test("CMP-9: 감정가액 토지 + 실가 토지 → 합계 줄은 「감정가액」, 차감되지 않은 금액은 신고서 주석에", async ({ page }) => {
    const appraised = land(1, { acquisitionMethod: "appraisal", isAppraisalAcquisition: true, fixedAcquisitionPrice: "200,000,000", standardPriceAtAcq: "100000000", capitalExpenditure: "1000000" });
    await seed(page, land(2), appraised);
    await calculate(page);
    const body = page.locator("body");
    await expect(body).toContainText("산정방식: 실거래가·감정가액", { timeout: 30_000 });
    await expect(body).not.toContainText("산정방식: 실거래가·환산취득가");
    await expect(body).toContainText("자본적지출·양도비 1,000,000은 필요경비개산공제로 갈음되어 차감되지 않습니다");
    await page.screenshot({ path: "test-results/cmp-9-result.png", fullPage: true });
  });

  test("CMP-5: 개발제한구역 감면 — 필지마다 감면율을 정해 보인다", async ({ page }) => {
    await seed(page, undefined, land(1, {
      acquisitionDate: "1995-01-01", parcelMode: true, parcels: [lot("p1", "1995-01-01", "40"), lot("p2", "2003-01-01", "30"), lot("p3", "2015-01-01", "30")],
      reductions: [{ type: "gb_designated_land", gbBranch: "in_zone", gbPurchaseRoute: "negotiated", gbDesignationDate: "2000-01-01", gbTriggerDate: "2026-02-01", gbReleasedDate: "", gbFreeEconZone: false, gbResided: true }],
    }));
    await calculate(page);
    await expect(page.getByTestId("parcel-reduction-basis")).toHaveText([/감면율 40%/, /감면율 25%/, /감면 제외/], { timeout: 30_000 });
    await expect(page.getByTestId("reduction-part-wise")).toContainText("감면 제외 필지 3");
    await page.screenshot({ path: "test-results/cmp-5-result.png", fullPage: true });
  });

  test("CMP-6: 대토보상 감면 — 필지마다 취득 시기 요건을 판정해 보인다", async ({ page }) => {
    await seed(page, undefined, land(1, {
      acquisitionDate: "2010-01-01", parcelMode: true, parcels: [lot("p1", "2010-01-01", "60"), lot("p2", "2023-06-01", "40")],
      transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-01",
      reductions: [{ type: "replacement_land_comp", rlCashComp: "0", rlLandComp: "500000000" }],
    }));
    await calculate(page);
    await expect(page.getByTestId("parcel-reduction-basis")).toHaveText([/감면대상/, /감면 제외/], { timeout: 30_000 });
    await expect(page.getByTestId("reduction-part-wise")).toContainText("감면대상 필지 1 양도소득금액");
    await page.screenshot({ path: "test-results/cmp-6-result.png", fullPage: true });
  });

  test("CMP-7: 토지·건물 따로 취득 — 감면을 토지분·건물분으로 나눠 판정한다", async ({ page }) => {
    await seed(page, undefined, {
      ...land(1), assetKind: "housing", landNature: undefined, acquisitionDate: "2003-03-02", landAcquisitionCause: "purchase", landCauseHost: "purchase", landAcquisitionDate: "1995-01-10",
      hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "100,000,000", buildingAcquisitionPrice: "100,000,000", saleSplitMode: "actual",
      landTransferPrice: "300,000,000", buildingTransferPrice: "200,000,000", landStandardPriceAtTransfer: "300,000,000", buildingStandardPriceAtTransfer: "200,000,000",
      reductions: [{ type: "gb_designated_land", gbBranch: "in_zone", gbPurchaseRoute: "negotiated", gbDesignationDate: "2000-01-01", gbTriggerDate: "2026-02-01", gbReleasedDate: "", gbFreeEconZone: false, gbResided: true }],
    });
    await calculate(page);
    await expect(page.getByTestId("reduction-part-wise")).toContainText("토지·건물별 판정", { timeout: 30_000 });
    await expect(page.getByTestId("reduction-part-wise")).toContainText("감면대상 건물분, 토지분");
    await page.screenshot({ path: "test-results/cmp-7-result.png", fullPage: true });
  });
});
