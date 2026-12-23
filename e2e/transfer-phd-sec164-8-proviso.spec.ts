/**
 * 일반 주택 3-시점 환산 — §164⑦ 산식 괄호 단서(§164⑧ 준용) 계산 버튼 (2단계)
 * 계획서: docs/00-pm/sec164-7-proviso-164-8-calc.plan.md · 짝 anchor: __tests__/calc/phd-sec164-8-proviso-calc*.anchor.test.ts(x)
 *
 *   N-1 일반 주택: 오류 → 버튼 → 전기 공시지가 조회 → 적용 → 결과에 준용 산식
 *   N-2 이월과세: 증여자 취득일로 같은 버튼 → 결과까지
 *   N-3 취득일을 고쳐 치는 도중에도 화면이 살아 있다
 *
 * worktree 실행: E2E_PORT=3306 npx playwright test e2e/transfer-phd-sec164-8-proviso.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

/** 두 시점 합계가 같은 2005년 취득 — 합계 122,987,200 = 1,400,000 × 83.2 + 6,507,200 */
const SAME_SUM = {
  phdHousingType: "individual", phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "86000000",
  phdLandPricePerSqmAtAcq: "1400000", phdBuildingStdPriceAtAcq: "6507200", phdLandPricePerSqmAtFirst: "1400000", phdBuildingStdPriceAtFirst: "6507200",
  phdLandPricePerSqmAtTransfer: "4000000", phdBuildingStdPriceAtTransfer: "5000000", phdTransferHousingPrice: "400000000",
  acquisitionArea: "83.2", transferArea: "83.2",
};
const CARRYOVER = {
  giftRegistryDate: "2021-06-01", donorAcquisitionDate: "2005-04-09", donorAcquisitionCause: "purchase", useEstimatedAcquisition: true, estimationMode: "phd",
  donorStandardPriceAtAcquisition: "", donorStandardPriceAtTransfer: "", donorAcquisitionPrice: "", partEstimated: false,
  giftTaxAmount: "0", giftTaxCalculated: "", giftTaxBase: "", donorCapitalExpenditure: "", giftDateValuation: "900000000",
  donorRelation: "spouse", donorDeceased: false, spouseGiftOneHouseAtGiftDate: false, donorSameHousehold: "no",
  donorHouseholdHoldingStartDate: "", donorPriorHouseholdResidenceMonths: "",
  donorBuilt: false, donorBuiltType: "", donorBuiltDate: "", donorBuiltExtensionArea: "", donorBuiltExtensionStdPrice: "",
  donorBuiltLandPricePerSqm: "", donorBuiltLandArea: "", donorBuiltBuildingStdAtAcq: "",
  exclusionDeclared: { expropriationWithin2Years: false, legacyOneHouseExemptionDeclared: false, isFamilyBusinessInheritedAsset: false },
};

async function open(page: Page, over: Record<string, unknown>) {
  // 보광동 실제 응답(2026-12-23 실호출)의 가격·공시일 — 취득 2005-04-09의 전기는 2003년분이다
  const NOTICE: Record<string, { price: number; announcedDate: string }> = {
    "2003": { price: 945000, announcedDate: "2003-06-30" },
    "2004": { price: 1360000, announcedDate: "2004-06-30" },
    "2005": { price: 2120000, announcedDate: "2005-05-31" },
  };
  await page.route("**/api/address/standard-price**", (route) => {
    const year = new URL(route.request().url()).searchParams.get("year") ?? "";
    const hit = NOTICE[year];
    return route.fulfill({ status: hit ? 200 : 404, json: hit ? { ...hit, year, priceType: "land_price" } : { error: { message: "없음" } } });
  });
  const formData = {
    ...createDefaultTransferFormData(),
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: [{
      ...makeDefaultAsset(1), assetId: "ph1", addressJibun: "경기도 수원시 영통구 영통동 957-6", assetKind: "housing", acquisitionCause: "purchase",
      acquisitionDate: "2005-04-09", actualSalePrice: "1000000000", useEstimatedAcquisition: true, usePreHousingDisclosure: true, ...SAME_SUM, ...over,
    }],
    transferDate: "2026-03-01", filingDate: "2026-05-31", contractTotalPrice: "1000000000", householdHousingCount: "2",
    isOneHousehold: false, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
  };
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate(
    (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
    seedWithDeclaredRoster({ state: { formData, currentStep: 0, pendingMigration: false }, version: 0 }),
  );
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

/** 오류 → 버튼 → 조회·입력 → 적용. 전기 합계 85,131,200 · 분모 126,141,866 · 83,849,236 */
async function applyPrior(page: Page) {
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await page.getByRole("button", { name: /§164⑧을 준용해야/ }).click();
  const launcher = page.getByRole("button", { name: "§164⑧ 준용 가액 계산", exact: true });
  await expect(launcher).toBeFocused();
  await launcher.click();
  const modal = page.getByRole("dialog").filter({ has: page.getByTestId("sec164-7-proviso-form") });
  await modal.getByRole("button", { name: "전기 공시지가 조회" }).click();
  await expect(modal.getByTestId("sec164-7-prior-land")).toHaveValue("945,000");
  await expect(modal.getByTestId("sec164-7-adjust-months")).toHaveValue("12");
  const building = modal.getByTestId("sec164-7-prior-building");
  await building.click();
  await building.press("ControlOrMeta+a");
  await building.pressSequentially("6507200");
  await expect(modal.getByTestId("sec164-7-proviso-price")).toHaveText("83,849,236");
  await modal.getByRole("button", { name: "적용", exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(page.getByTestId("phd-proviso-applied")).toContainText("85,131,200");
}

async function calcAndCheck(page: Page) {
  for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step, exact: true }).first().click();
  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const r = await resp;
  expect(r.status()).toBe(200);
  expect(r.request().postDataJSON().preHousingDisclosure).toMatchObject({ priorLandPricePerSqm: 945_000, priorBuildingStdPrice: 6_507_200, stdPriceAdjustMonths: 12 });
  const section = page.locator('[data-print-section="phd"]');
  await expect(section).toContainText("83,849,236");
  await expect(page.getByTestId("phd-sec164-8-proviso-detail").first()).toContainText("126,141,866");
}

test.describe("일반 주택 §164⑦ 괄호 단서(§164⑧ 준용)", () => {
  test("N-1 일반 주택 — 오류에서 버튼으로, 적용하면 결과까지", async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, {});
    await applyPrior(page);
    await calcAndCheck(page);
  });

  test("N-2 이월과세 — 증여자 취득일 기준으로 같은 버튼", async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, { acquisitionCause: "carryover_gift", acquisitionDate: "2021-06-01", useEstimatedAcquisition: false, usePreHousingDisclosure: false, carryover: CARRYOVER });
    await applyPrior(page);
    await calcAndCheck(page);
  });

  test("N-3 최초 고시일을 고쳐 치는 도중에도 화면이 살아 있다", async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, {});
    await page.getByRole("button", { name: /취득정보/ }).first().click();
    await expect(page.getByTestId("phd-same-sum-notice")).toBeVisible();
    const month = page.locator('[data-field="phdFirstDisclosureDate"] input').nth(1);
    await month.click();
    await month.press("ControlOrMeta+a");
    await month.pressSequentially("0");
    await expect(page.getByRole("heading", { name: "양도소득세 계산기" })).toBeVisible();
    await month.press("ControlOrMeta+a");
    await month.pressSequentially("04");
    await expect(page.getByTestId("phd-same-sum-notice")).toBeVisible();
  });
});
