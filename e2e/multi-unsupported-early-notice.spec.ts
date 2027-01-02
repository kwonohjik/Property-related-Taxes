/**
 * 연간 합산(다건) — 계산하지 않는 건을 목록·편집 화면에서 바로 알리고, 미분양주택 감면은 계산한다.
 *
 *   MU-E1 특수관계인 가격 조정 건: 목록에 사유 + 편집 화면에 같은 사유(종전에는 「세액 계산」을 눌러야 나왔다). 일반 토지 건에는 없다.
 *   MU-E2 §98(20%) 주택 + 토지: 안내 없이 「세액 계산」 200 · 결정세액 97,560,000 (종전 차단)
 *   MU-E3 §98의7 주택(5년 뒤 양도) + 토지: 200 · 감면 카드와 농어촌특별세가 결과에 나온다
 *   MU-E4 §98(20%) 주택 + 수용 토지: 안내 없이 200 · 감면세액 7,269,000(20% 주택과 나눠 산정 — 종전 차단)
 *   MU-E5 다필지 토지 + 가업상속 토지: 안내 없이 200 · 건별 상세에 필지별 내역과 가업상속 의제 취득가액이 나온다(종전 차단)
 *   MU-E8 겸용주택 + 겸용주택 부담부증여: 안내 없이 200 · 건별 상세에 주택·상가 카드와 증여세 명세가 나온다(종전 차단)
 *   MU-E6 재개발 완공 APT + 조합원입주권: 안내 없이 200 · 건별 상세에 재개발·입주권 카드가 나온다(종전 차단)
 *   MU-E7 같은 날 판 주택 + 재개발 APT가 둘 다 1주택: 요청을 보내지 않고 모순을 알린다(종전에는 재개발 APT를 대조하지 않았다)
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

type Loose = Record<string, unknown>;
const KEY = "multi-transfer-tax-wizard";
const house = (over: Loose) => ({
  ...makeDefaultAsset(1), addressJibun: "강원특별자치도 춘천시 테스트동 1-1", addressDong: "101", addressHo: "101", assetKind: "housing", acquisitionCause: "purchase",
  fixedAcquisitionPrice: "500000000", actualSalePrice: "800000000", fixedSalePrice: "800000000", ...over,
});
const LAND = {
  ...makeDefaultAsset(1), addressJibun: "강원특별자치도 춘천시 테스트동 2-2", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2024-03-01",
  fixedAcquisitionPrice: "1000000000", actualSalePrice: "1200000000", fixedSalePrice: "1200000000",
};
const formOf = (asset: Loose, transferDate: string, price: string) => ({
  assets: [asset], transferDate, filingDate: "", contractTotalPrice: price, totalTransferExpense: "0", householdHousingCount: "2",
  householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, isOneHousehold: false, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
});
const R98 = { type: "unsold_98", contractDate98: "1996-06-01", isResident98: true, isNationalScale98: true, isOutsideSeoul98: true, isUnsoldConfirmed98: true, isNotRentalHousing98: true, isFirstBuyerNoOccupancy98: true, rentedFor5Years98: true };
const R987 = {
  type: "unsold_98_7", isDomestic987: true, contractDate987: "2012-10-15", acquisitionPrice987: "500000000", isUnsoldAtCutoff987: true, isFirstContract987: true, isNotOccupiedAtContract987: true, isNotRecontract987: true,
  standardPriceAtAcquisition987: "200000000", standardPriceAt5Years987: "300000000", standardPriceAtTransfer987: "500000000",
};

async function seedMulti(page: Page, forms: Loose[], step: "list" | "settings") {
  await page.goto("/calc/transfer-tax/multi");
  await page.waitForFunction((k) => !!sessionStorage.getItem(k), KEY);
  await page.evaluate(
    ({ k, fs, st }) => {
      const parsed = JSON.parse(sessionStorage.getItem(k)!);
      Object.assign(parsed.state.form, {
        taxYear: 2026, activePropertyIndex: 0, activeStep: st,
        properties: fs.map((f, i) => ({ propertyId: `mu-${i + 1}`, propertyLabel: `양도 ${i + 1}번`, form: f, completionPercent: 100 })),
      });
      sessionStorage.setItem(k, JSON.stringify(parsed));
    },
    { k: KEY, fs: forms.map((f) => seedWithDeclaredRoster(f)), st: step },
  );
  await page.reload();
}
async function calculate(page: Page) {
  const button = page.getByRole("button", { name: "세액 계산" });
  await expect(button).toBeVisible({ timeout: 30_000 });
  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer/multi") && r.request().method() === "POST", { timeout: 30_000 });
  await button.click();
  const r = await resp;
  const json = (await r.json()) as { data?: { determinedTax: number; ruralSurtax: number } };
  expect(r.status(), JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data!;
}

test("MU-E1: 특수관계인 가격 조정 건은 목록과 편집 화면에서 바로 사유가 보인다", async ({ page }) => {
  test.setTimeout(150_000);
  const MSG = "다건 합산은 특수관계인 가격 조정(소득세법 §96③·시행령 §163⑩)을 지원하지 않습니다";
  await seedMulti(page, [formOf(LAND, "2026-09-01", "1200000000"), formOf(house({ acquisitionDate: "2010-01-15", rpSaleCounterparty: "related_person" }), "2026-06-01", "800000000")], "list");
  await expect(page.getByTestId("multi-unsupported-list-notice")).toHaveText(MSG, { timeout: 30_000 });
  await expect(page.getByTestId("multi-unsupported-list-summary")).toBeVisible();
  await page.screenshot({ path: "e2e/_artifacts/mu-list.png", fullPage: true });

  await page.getByRole("button", { name: "편집" }).nth(1).click();
  await expect(page.getByTestId("multi-unsupported-edit-notice")).toContainText(MSG);
  await page.screenshot({ path: "e2e/_artifacts/mu-edit.png" });
  await page.getByRole("button", { name: "자산 목록으로" }).first().click();
  await page.getByRole("button", { name: "편집" }).nth(0).click();
  await expect(page.getByText("편집 중: 양도 1번")).toBeVisible();
  await expect(page.getByTestId("multi-unsupported-edit-notice")).toHaveCount(0);
});

test("MU-E2: §98 20% 주택 + 토지 — 안내 없이 계산된다", async ({ page }) => {
  test.setTimeout(150_000);
  const forms = [formOf(house({ acquisitionDate: "1996-06-15", reductions: [R98] }), "2026-06-01", "800000000"), formOf(LAND, "2026-09-01", "1200000000")];
  await seedMulti(page, forms, "list");
  await expect(page.getByText("양도 2번")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("multi-unsupported-list-notice")).toHaveCount(0);
  await seedMulti(page, forms, "settings");
  expect((await calculate(page)).determinedTax).toBe(97_560_000);
  await expect(page.getByText("97,560,000").first()).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: "e2e/_artifacts/mu-98.png", fullPage: true });
});

test("MU-E3: §98의7 주택(5년 뒤 양도) + 토지 — 감면 카드·농어촌특별세가 결과에 나온다", async ({ page }) => {
  test.setTimeout(150_000);
  await seedMulti(page, [formOf(house({ acquisitionDate: "2013-01-15", reductions: [R987] }), "2026-06-01", "800000000"), formOf(LAND, "2026-09-01", "1200000000")], "settings");
  const data = await calculate(page);
  expect(data.determinedTax).toBe(112_260_000); // (222,000,000 − 74,000,000 + 200,000,000 − 2,500,000) × 40% − 25,940,000
  expect(data.ruralSurtax).toBe(5_920_000); // 감면 전후 산출세액 차 29,600,000 × 20%
  await expect(page.getByText("5,920,000").first()).toBeAttached({ timeout: 15_000 });
  await expect(page.getByText(/§98의7/).first()).toBeAttached();
  await expect(page.getByText(/별도 토지 카드가 있습니다/)).toHaveCount(0); // 다른 날 판 토지다
  await page.screenshot({ path: "e2e/_artifacts/mu-987.png", fullPage: true });
});

test("MU-E4: §98 20% 주택 + 수용 토지 — 막지 않고 감면세액을 나눠 산정한다", async ({ page }) => {
  test.setTimeout(150_000);
  const expropriated = {
    ...LAND, acquisitionDate: "2021-09-01",
    reductions: [{ type: "public_expropriation", expropriationCash: "1200000000", expropriationBond: "0", expropriationApprovalDate: "2026-03-01" }],
  };
  const forms = [formOf(house({ acquisitionDate: "1996-06-15", reductions: [R98] }), "2026-06-01", "800000000"), formOf(expropriated, "2026-09-01", "1200000000")];
  await seedMulti(page, forms, "list");
  await expect(page.getByText("양도 2번")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("multi-unsupported-list-notice")).toHaveCount(0);
  await seedMulti(page, forms, "settings");
  const data = await calculate(page);
  expect(data.determinedTax).toBe(82_691_000); // 41,500,000 + 48,460,000 − 7,269,000
  expect(data.ruralSurtax).toBe(1_453_800);
  await expect(page.getByText("7,269,000").first()).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: "e2e/_artifacts/mu-98-expro.png", fullPage: true });
});

test("MU-E5: 다필지 토지 + 가업상속 토지 — 막지 않고 계산하고 건별 상세에 근거가 나온다", async ({ page }) => {
  test.setTimeout(150_000);
  const parcel = (id: string) => ({
    id, acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "200000000", acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtAcq: "1000000",
    standardPricePerSqmAtTransfer: "2000000", expenses: "0", capitalExpenditure: "3000000", transferExpense: "0", useDayAfterReplotting: false, replottingConfirmDate: "",
    useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "", compensationPerSqm: "", compensationBasisStdPrice: "",
  });
  const land = { ...LAND, landNature: "standalone", acquisitionArea: "200", transferArea: "200" };
  const parcels = { ...land, acquisitionDate: "2015-01-01", parcelMode: true, parcels: [parcel("a"), parcel("b")], fixedAcquisitionPrice: "", actualSalePrice: "800000000", fixedSalePrice: "800000000" };
  const familyBusiness = {
    ...land, acquisitionCause: "inheritance", acquisitionDate: "2020-01-01", inheritanceStartDate: "2020-01-01", decedentAcquisitionDate: "2005-01-01", inheritanceAssetKind: "land",
    publishedValueAtInheritance: "1000000000", fixedAcquisitionPrice: "1000000000", actualSalePrice: "2000000000", fixedSalePrice: "2000000000",
    familyBusinessInheritance: {
      decedentAcquisitionPrice: 200_000_000, inheritanceMarketValue: 1_000_000_000, fbDeductionAppliedRate: 1 / 3, inheritanceDate: "2020-01-01",
      fbRateBasis: { kind: "deduction_ratio", deductionAmount: 40_000_000_000, businessEstateValue: 120_000_000_000 },
    },
  };
  const forms = [formOf(parcels, "2026-06-01", "800000000"), formOf(familyBusiness, "2026-09-01", "2000000000")];
  await seedMulti(page, forms, "list");
  await expect(page.getByText("양도 2번")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("multi-unsupported-list-notice")).toHaveCount(0);
  await seedMulti(page, forms, "settings");
  const data = await calculate(page);
  await expect(page.getByText(data.determinedTax.toLocaleString("ko-KR")).first()).toBeVisible({ timeout: 15_000 });
  const detail = page.locator('[data-print-id="per-property"]');
  await detail.getByText("양도 1번", { exact: true }).first().click();
  await expect(detail.getByText("필지별 계산 내역")).toBeVisible();
  await expect(detail.getByText(/^필지 [12]$/)).toHaveCount(2);
  await expect(detail.getByText(/안분가 400,000,000/)).toHaveCount(0); // 첫 필지 산식을 자산 전체 산식으로 보이지 않는다
  await detail.screenshot({ path: "e2e/_artifacts/mu-parcel.png" });
  await detail.getByText("양도 1번", { exact: true }).first().click();
  await detail.getByText("양도 2번", { exact: true }).first().click();
  await expect(detail.getByText(/733,333,332/).first()).toBeVisible();
  await detail.screenshot({ path: "e2e/_artifacts/mu-fb.png" });
});

const REDEV = {
  ...house({ assetKind: "redevelopment_apt", redevSubject: "apt", acquisitionDate: "2005-03-01", fixedAcquisitionPrice: "" }),
  redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2017-06-01", redevOriginalAssetType: "housing", redevSettlementDirection: "pay", redevSettlementAmount: "100000000",
  redevRightsValue: "900000000", redevIsSuccessorMember: "no", redevActualAcquisitionPrice: "400000000", redevCompletionDate: "2020-06-01", actualSalePrice: "1500000000", fixedSalePrice: "1500000000",
  residenceInputMode: "direct", residencePeriodMonthsAsset: "0", standardPriceAtTransfer: "900000000",
};

test("MU-E6: 재개발 완공 APT + 조합원입주권 — 막지 않고 계산하고 건별 상세에 근거가 나온다", async ({ page }) => {
  test.setTimeout(150_000);
  const right = { ...REDEV, addressJibun: "강원특별자치도 춘천시 테스트동 3-3", assetKind: "right_to_move_in", redevSubject: "right", redevCompletionDate: "" };
  const forms = [formOf(REDEV, "2026-06-01", "1500000000"), formOf(right, "2026-09-01", "1500000000")];
  await seedMulti(page, forms, "list");
  await expect(page.getByText("양도 2번")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("multi-unsupported-list-notice")).toHaveCount(0);
  await seedMulti(page, forms, "settings");
  const data = await calculate(page);
  await expect(page.getByText(data.determinedTax.toLocaleString("ko-KR")).first()).toBeVisible({ timeout: 15_000 });
  const detail = page.locator('[data-print-id="per-property"]');
  await detail.getByText("양도 1번", { exact: true }).first().click();
  await expect(detail.getByText("재개발/재건축 양도차익 3분할")).toBeVisible();
  await expect(detail.getByText(/인가 전 · 인가 후 · 청산금 분 합산/).first()).toBeVisible();
  await detail.screenshot({ path: "e2e/_artifacts/mu-redev.png" });
  await detail.getByText("양도 1번", { exact: true }).first().click();
  await detail.getByText("양도 2번", { exact: true }).first().click();
  await expect(detail.getByText(/조합원입주권 양도 \(§95②/)).toBeVisible();
  await detail.screenshot({ path: "e2e/_artifacts/mu-right.png" });
});

test("MU-E7: 같은 날 판 주택과 재개발 APT가 둘 다 1주택이면 계산하지 않고 알린다", async ({ page }) => {
  test.setTimeout(150_000);
  const single = { householdHousingCount: "1", isOneHousehold: true, houses: [], presaleRights: [] };
  const forms = [{ ...formOf(house({ acquisitionDate: "2010-01-15", residenceInputMode: "direct", residencePeriodMonthsAsset: "0" }), "2026-06-01", "800000000"), ...single }, { ...formOf(REDEV, "2026-06-01", "1500000000"), ...single }];
  await seedMulti(page, forms, "settings");
  const button = page.getByRole("button", { name: "세액 계산" });
  await expect(button).toBeVisible({ timeout: 30_000 });
  let requests = 0;
  page.on("request", (r) => void (r.url().includes("/api/calc/transfer/multi") && requests++));
  await button.click();
  await expect(page.getByText(/둘 다 1주택일 수 없습니다/).first()).toBeVisible();
  expect(requests).toBe(0);
  await page.screenshot({ path: "e2e/_artifacts/mu-contradiction.png" });
});

test("MU-E8: 겸용주택 + 겸용주택 부담부증여 — 막지 않고 계산하고 주택·상가로 나눠 보인다", async ({ page }) => {
  test.setTimeout(150_000);
  const mixed = {
    ...house({ acquisitionDate: "2014-03-15", isMixedUseHouse: true, residenceInputMode: "direct", residencePeriodMonthsAsset: "0", actualSalePrice: "2000000000", fixedSalePrice: "2000000000" }),
    residentialFloorArea: "200", nonResidentialFloorArea: "100", buildingFootprintArea: "150", mixedUseTotalLandArea: "380", mixedResidentialLandAreaOverride: "220", mixedCommercialLandAreaOverride: "160",
    mixedZoneType: "general_residential", mixedIsMetropolitanArea: true, mixedTransferHousingPrice: "800000000", mixedTransferCommercialBuildingPrice: "100000000", mixedTransferLandPricePerSqm: "2000000",
    mixedTransferHousingBuildingStdPrice: "360000000", mixedBuildingUnit: "dong", mixedCommercialBaseArea: "150", mixedCommercialLocalStdPrice: "100000000", mixedAcqHousingPrice: "400000000", mixedAcqCommercialBuildingPrice: "60000000", mixedAcqLandPricePerSqm: "1000000", mixedAcqHousingBuildingStdPrice: "180000000",
  };
  const gift = {
    ...mixed, addressJibun: "강원특별자치도 춘천시 테스트동 4-4", transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgDoneeSameHousehold: "no", bgValuationMode: "sangjeungbeop_market",
    bgMarketValueAtTransfer: "2000000000", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "500000000", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "800000000",
    bgHousingAppraisalDeclared: "none", bgMortgageAttribution: "unallocated",
  };
  const forms = [formOf(mixed, "2026-06-01", "2000000000"), formOf(gift, "2026-09-01", "2000000000")];
  await seedMulti(page, forms, "list");
  await expect(page.getByText("양도 2번")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("multi-unsupported-list-notice")).toHaveCount(0);
  await seedMulti(page, forms, "settings");
  const data = await calculate(page);
  await expect(page.getByText(data.determinedTax.toLocaleString("ko-KR")).first()).toBeVisible({ timeout: 15_000 });
  // 합산 신고서 10열 — 항목 열이 눌리지 않고(종전 51px) 표가 상자 안에서 가로로 스크롤한다
  const itemHead = page.locator('[data-print-id="form-table"] thead th').first();
  expect((await itemHead.boundingBox())!.width).toBeGreaterThan(150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const first = page.getByTestId("multi-mixed-group-mu-1");
  await expect(first.getByText("겸용주택 · 주택·상가 나눠 계산")).toBeVisible();
  await expect(page.getByText("일반건물 · 토지·건물 나눠 계산")).toHaveCount(0);
  await first.getByText("양도 1번", { exact: true }).first().click();
  // 건별 신고서는 그 부분의 양도가액·취득가액이다(종전에는 물건 전체 2,000,000,000 · 역산 취득가액 1,456,107,880)
  await first.getByText("양도 1번 주택 부수토지", { exact: true }).click();
  const partForm = first.locator('[data-print-section="form-table"]').first();
  await expect(partForm.getByRole("row", { name: /^양도가액/ })).toContainText("721,311,474");
  await expect(partForm.getByRole("row", { name: /^취득가액/ })).toContainText("177,419,354");
  await page.screenshot({ path: "e2e/_artifacts/mu-mixed.png", fullPage: true });
  const second = page.getByTestId("multi-mixed-group-mu-2");
  await second.getByText("양도 2번", { exact: true }).first().click();
  await expect(second.getByTestId("bg-mixed-detail-card")).toBeVisible();
  await expect(second.getByTestId("bg-result-apportion")).toBeVisible();
  await second.screenshot({ path: "e2e/_artifacts/mu-mixed-bg.png" });
});
