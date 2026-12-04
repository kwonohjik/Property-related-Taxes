/**
 * E2E: 보유 중 수평 증축 — 늘어난 부수토지는 증축일부터 1세대1주택 보유요건(계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md`).
 *
 *   T1. 증축 토글 켜기 → 증축 전 정착면적·증축일 입력 → 분리 카드가 «증축으로 늘어난 부수토지»로 열림 → 기준시가 5칸 → body·결과 세액·사유 카드
 *   T2. 증축 후 2년 넘음 → 분리 카드 없음 → 세액 0
 *
 * ⚠️ 세액 수치의 정본은 vitest anchor(`__tests__/calc/house-footprint-extension-land.anchor.test.ts`)다 — 여기는 화면 → 엔진 배선 확인이다.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { expandAssetSection } from "./_helpers/expandAssetSection";

const FIVE = {
  standardPriceAtAcq: "300000000",
  standardPricePerSqmAtAcq: "400000",
  buildingStandardPriceAtAcq: "150000000",
  standardPricePerSqmAtTransfer: "800000",
  buildingStandardPriceAtTransfer: "400000000",
};

function seedForm(assetOver: Record<string, unknown> = {}) {
  return {
    state: {
      formData: {
        assets: [{
          ...makeDefaultAsset(1), ...DIRECT_RESIDENCE,
          assetKind: "housing",
          acquisitionCause: "purchase",
          acquisitionDate: "2012-01-02",
          fixedAcquisitionPrice: "500000000",
          actualSalePrice: "1000000000",
          addressJibun: "서울 테스트동 1",
          residencePeriodMonthsAsset: "120",
          buildingFootprintArea: "100",
          appurtenantLandZone: "metropolitan_residential",
          isUrbanArea: true,
          areaScenario: "same",
          acquisitionArea: "300",
          transferArea: "300",
          ...assetOver,
        }],
        transferDate: "2026-02-16",
        contractTotalPrice: "1000000000",
        isOneHousehold: true,
        householdHousingCount: "1",
        householdNoOtherHousesConfirmed: true,
        householdNoPresaleRightsConfirmed: true,
        residencePeriodMonths: "120",
        isRegulatedArea: false,
        wasRegulatedAtAcquisition: false,
      },
      pendingMigration: false,
    },
    version: 0,
  };
}

async function seed(page: Page, assetOver: Record<string, unknown> = {}) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), seedForm(assetOver));
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
}

async function calc(page: Page) {
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  return (await reqP).postDataJSON() as Record<string, unknown>;
}

test.describe("보유 중 수평 증축 — 늘어난 부수토지 보유요건", () => {
  test("T1: 증축 후 8개월 → 분리 카드 열림 → body·결과 세액·사유 카드", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page);
    await expandAssetSection(page, 1);
    const toggle = page.getByTestId("footprint-extension-toggle");
    await expect(toggle).toBeVisible();
    await expect(page.getByTestId("housing-excess-split-card")).toHaveCount(0);
    await toggle.locator("label").first().click();
    await page.getByTestId("pre-extension-footprint-area").fill("60");
    const extDate = page.getByTestId("footprint-extension-date");
    await extDate.getByLabel("연도").fill("2025");
    await extDate.getByLabel("월").fill("06");
    await extDate.getByLabel("일").fill("01");
    // 늘어난 120㎡가 보유요건 미달 → 같은 날 취득 분리 카드가 증축 문구로 열린다
    await expect(page.getByText("증축으로 늘어난 부수토지 분리 — 토지·건물 기준시가 입력")).toBeVisible();
    await expect(page.getByText(/증축으로 늘어난 부수토지 120\.00㎡는 증축일부터 보유요건/).first()).toBeVisible();

    // 기준시가 5칸은 seed로 넣는다(입력 위젯 자체는 #17 E2E가 확인) — 다시 seed하면 토글 상태도 그대로 실린다
    await seed(page, { ...FIVE, hasFootprintExtension: true, preExtensionFootprintArea: "60", footprintExtensionDate: "2025-06-01" });
    const body = await calc(page);
    expect(body.houseFootprintExtension).toEqual({ extensionDate: "2025-06-01", preExtensionFootprintArea: 60 });
    await expect(page.getByTestId("calc-land-exclusion-exempt-basis")).toContainText("증축으로 늘어난 정착면적만큼", { timeout: 30_000 });
    await expect(page.getByText("641,666").filter({ visible: true }).first()).toBeVisible();
  });

  test("T2: 증축 후 2년 8개월 → 분리 카드 없음 · 세액 0", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, { hasFootprintExtension: true, preExtensionFootprintArea: "60", footprintExtensionDate: "2023-06-01" });
    await expandAssetSection(page, 1);
    await expect(page.getByTestId("footprint-extension-toggle")).toHaveAttribute("data-checked", "true");
    await expect(page.getByTestId("housing-excess-split-card")).toHaveCount(0);
    const body = await calc(page);
    expect(body.houseFootprintExtension).toEqual({ extensionDate: "2023-06-01", preExtensionFootprintArea: 60 });
    await expect(page.getByTestId("calc-land-exclusion-exempt-basis")).toHaveCount(0);
  });
});
