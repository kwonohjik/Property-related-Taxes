/**
 * E2E: 겸용주택 주택 부분 증축 — 늘어난 주택부수토지는 증축일부터 1세대1주택 보유요건(계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md` §11).
 *
 *   M1. 겸용 토글 제목 → 켜기 → 증축 전 주택 연면적·정착면적·증축일 입력 → body `mixedUse.houseExtension` → 결과 주택분·상가분 행이 증축분 과세
 *   M2. 증축 후 2년 넘음 → body는 싣지만 결과는 전액 비과세(짝)
 *
 * ⚠️ 세액 수치의 정본은 vitest anchor(`__tests__/calc/mixed-use-house-extension-land.anchor.test.ts`)다 — 여기는 화면 → 엔진 배선 확인이다.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { withMixedHousingStd } from "./_helpers/mixed-housing-std-seed";
import { expandAssetSection } from "./_helpers/expandAssetSection";

function mixedAsset(over: Record<string, unknown> = {}) {
  return withMixedHousingStd({
    ...makeDefaultAsset(1),
    ...DIRECT_RESIDENCE,
    addressJibun: "서울 테스트동 1-1",
    assetKind: "housing",
    acquisitionCause: "purchase",
    isMixedUseHouse: true,
    mixedAcqPerPartMode: false,
    acquisitionDate: "2012-01-02",
    residencePeriodMonthsAsset: "120",
    residentialFloorArea: "100",
    nonResidentialFloorArea: "60",
    mixedUseTotalLandArea: "200",
    buildingFootprintArea: "100",
    mixedTransferHousingPrice: "600000000",
    mixedTransferLandPricePerSqm: "5000000",
    mixedTransferCommercialBuildingPrice: "100000000",
    mixedAcqHousingPrice: "300000000",
    mixedAcqLandPricePerSqm: "2500000",
    mixedAcqCommercialBuildingPrice: "50000000",
    mixedIsMetropolitanArea: true,
    fixedAcquisitionPrice: "500000000",
    actualSalePrice: "1000000000",
    ...over,
  });
}

async function seed(page: Page, over: Record<string, unknown> = {}) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  const formData = {
    ...createDefaultTransferFormData(),
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    assets: [mixedAsset(over)],
    transferDate: "2026-02-16",
    filingDate: "2026-04-30",
    contractTotalPrice: "1000000000",
    householdHousingCount: "1",
    isOneHousehold: true,
    residencePeriodMonths: "120",
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
  };
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), { state: { formData, pendingMigration: false }, version: 0 });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

async function calc(page: Page) {
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  return (await reqP).postDataJSON() as { mixedUse?: { houseExtension?: unknown } };
}

test.describe("겸용주택 주택 부분 증축 — 늘어난 주택부수토지 보유요건", () => {
  test("M1: 증축 후 8개월 → body·주택분·상가분 행이 증축분 과세", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page);
    await expandAssetSection(page, 1);
    const toggle = page.getByTestId("footprint-extension-toggle");
    await expect(toggle).toContainText("보유 중 주택 부분을 증축했습니다");
    await toggle.locator("label").first().click();
    await page.getByTestId("pre-extension-residential-floor-area").fill("50");
    await page.getByTestId("pre-extension-footprint-area").fill("100");
    const extDate = page.getByTestId("footprint-extension-date");
    await extDate.getByLabel("연도").fill("2025");
    await extDate.getByLabel("월").fill("06");
    await extDate.getByLabel("일").fill("01");

    const body = await calc(page);
    expect(body.mixedUse?.houseExtension).toEqual({ extensionDate: "2025-06-01", preExtensionResidentialFloorArea: 50, preExtensionFootprintArea: 100 });
    await expect(page.getByText("12억 이하 → 비과세 · 증축으로 늘어난 주택부수토지분 과세").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("주택으로 봄 → 비과세 · 증축으로 늘어난 주택부수토지분 과세").filter({ visible: true }).first()).toBeVisible();
  });

  test("M2: 증축 후 2년 8개월 → 전액 비과세(짝)", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, { hasFootprintExtension: true, preExtensionResidentialFloorArea: "50", preExtensionFootprintArea: "100", footprintExtensionDate: "2023-06-01" });
    const body = await calc(page);
    expect(body.mixedUse?.houseExtension).toEqual({ extensionDate: "2023-06-01", preExtensionResidentialFloorArea: 50, preExtensionFootprintArea: 100 });
    await expect(page.getByText("12억 이하 → 전액 비과세").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("증축으로 늘어난 주택부수토지분 과세")).toHaveCount(0);
  });
});
