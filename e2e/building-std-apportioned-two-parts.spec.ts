/**
 * 일괄양도 §166⑥ 단서 안분 · 「건물(토지 제외)」 — 판매 블록의 안분 키 = 토지분 + 건물분 (BA-1·BA-2 · BA-3 증여 건물 — building-std-remaining-fixes §4 V-5
 *   · BA-4 이월과세 증여자 신축 건물 — building-std-carryover-c-donor-built-key §6.3 V-10)
 *
 * 계획서: docs/00-pm/building-std-land-only-other-paths.plan.md PR-1 (P1·P2 · Q-2 a)
 * 짝 anchor: __tests__/calc/building-std-apportioned-two-parts.anchor.test.ts · __tests__/components/building-sale-std-parts.anchor.test.tsx
 *
 * 수정 전: 판매 블록의 「공시가격 조회」가 총액 칸에 토지분만 썼다 — 환산이면 ③ 두 칸의 합계를 덮어썼다(P1), 실지취득이면 안분 키가 토지분(P2).
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/building-std-apportioned-two-parts.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { CARRYOVER_DEFAULTS } from "../lib/stores/calc-wizard-asset-carryover";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

function formOf(building: Record<string, unknown>) {
  return {
    ...createDefaultTransferFormData(),
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    bundledSaleMode: "apportioned",
    assets: [
      {
        ...makeDefaultAsset(1), assetId: "ba1", addressJibun: "서울특별시 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "purchase",
        acquisitionDate: "2005-06-01", acquisitionArea: "100", transferArea: "100", ...building,
      },
      {
        ...makeDefaultAsset(2), assetId: "ba2", addressJibun: "서울특별시 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase",
        acquisitionDate: "2010-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
        standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
      },
    ],
    transferDate: "2026-02-16",
    filingDate: "2026-04-30",
    contractTotalPrice: "1000000000",
    householdHousingCount: "0",
    isOneHousehold: false,
  };
}

async function seed(page: Page, formData: Record<string, unknown>) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/calc/transfer-tax");
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    await page.evaluate(
      (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
      seedWithDeclaredRoster({ state: { formData, currentStep: 0, pendingMigration: false }, version: 0 }),
    );
    await page.reload();
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    const id = await page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.assetId);
    if (id === "ba1") break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const storedTransfer = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.standardPriceAtTransfer);

test.describe("일괄양도 안분 — 건물(토지 제외) 안분 키 = 토지분 + 건물분", () => {
  test("BA-1 실지취득 — 판매 블록에서 토지 조회 + 건물분 → 합계 340,000,000 (수정 전: 조회가 총액에 토지분 300,000,000)", async ({ page }) => {
    test.setTimeout(120_000);
    await page.route("**/api/address/standard-price**", (r) => {
      const y = String(new URL(r.request().url()).searchParams.get("year") ?? "");
      return r.fulfill({ json: { pnu: "1168010100100050001", priceType: "land_price", year: y, price: 3_000_000, announcedDate: `${y}-05-31`, message: `${y}년 개별공시지가 (원/㎡)` } });
    });
    await seed(page, formOf({ useEstimatedAcquisition: false, fixedAcquisitionPrice: "200000000" }));
    await expandAssetSection(page, 2);
    const persqm = page.getByTestId("sale-land-std-transfer-persqm");
    await expect(persqm).toBeVisible();
    await persqm.locator("xpath=ancestor::div[.//button[contains(., '공시지가 조회')]][1]").getByRole("button", { name: "공시지가 조회" }).click();
    await expect(persqm).toHaveValue("3,000,000");
    await expect(page.getByTestId("sale-std-total-transfer-value")).toHaveText("—");
    await expect.poll(() => storedTransfer(page)).toBe("");
    await page.getByTestId("split-building-std-transfer").fill("40000000");
    await expect(page.getByTestId("sale-std-total-transfer-value")).toHaveText("340,000,000원");
    await expect.poll(() => storedTransfer(page)).toBe("340000000");
  });

  test("BA-2 환산 — 판매 블록은 합계 읽기 전용 · 입력은 ③ 한 곳뿐 (수정 전: 같은 칸이 두 번 · 판매 블록 조회가 합계를 덮음)", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, formOf({
      useEstimatedAcquisition: true, actualSalePrice: "", standardPricePerSqmAtAcq: "1000000", buildingStandardPriceAtAcq: "50000000", standardPriceAtAcq: "150000000",
      standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000", standardPriceAtTransfer: "340000000",
    }));
    await expandAssetSection(page, 2);
    await expandAssetSection(page, 3);
    await expect(page.getByTestId("sale-std-parts-elsewhere")).toBeVisible();
    await expect(page.getByTestId("sale-std-total-transfer-value")).toHaveText("340,000,000원");
    await expect(page.getByTestId("sale-land-std-transfer-persqm")).toHaveCount(0);
    await expect(page.locator('[data-asset-card-index="0"]').getByTestId("bundled-land-std-transfer-persqm")).toHaveCount(1);
    await expect(page.locator('[data-asset-card-index="0"]').getByTestId("split-building-std-transfer")).toHaveCount(1);
  });

  test("BA-3 증여 건물 — 판매 블록에서 토지 조회 + 건물분 → 합계 340,000,000 · 본문 안분 키 340,000,000 (V-5 · 수정 전: 조회가 총액에 토지분 300,000,000)", async ({ page }) => {
    test.setTimeout(150_000);
    await page.route("**/api/address/standard-price**", (r) => {
      const y = String(new URL(r.request().url()).searchParams.get("year") ?? "");
      return r.fulfill({ json: { pnu: "1168010100100050001", priceType: "land_price", year: y, price: 3_000_000, announcedDate: `${y}-05-31`, message: `${y}년 개별공시지가 (원/㎡)` } });
    });
    await seed(page, formOf({ acquisitionCause: "gift", useEstimatedAcquisition: false, fixedAcquisitionPrice: "200000000" }));
    await expandAssetSection(page, 2);
    const persqm = page.getByTestId("sale-land-std-transfer-persqm");
    await expect(persqm).toBeVisible();
    await persqm.locator("xpath=ancestor::div[.//button[contains(., '공시지가 조회')]][1]").getByRole("button", { name: "공시지가 조회" }).click();
    await expect(persqm).toHaveValue("3,000,000");
    await page.getByTestId("split-building-std-transfer").fill("40000000");
    await expect(page.getByTestId("sale-std-total-transfer-value")).toHaveText("340,000,000원");
    await expect.poll(() => storedTransfer(page)).toBe("340000000");
    await page.getByRole("button", { name: "가산세", exact: true }).first().click();
    const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
    await page.getByRole("button", { name: "세금 계산하기" }).click();
    const body = (await reqP).postDataJSON() as Record<string, unknown>;
    expect(body.standardPriceAtTransferForApportion ?? body.standardPriceAtTransfer).toBe(340_000_000);
  });

  test("BA-4 이월과세 증여자 신축 건물 — ③ 증여자 신축 카드 (나)에서 토지 조회 + 건물분 → 판매 블록 합계 340,000,000 · 본문 안분 키 340,000,000 (V-10 · 수정 전: 두 칸 없음 · 종전 위젯 조회가 총액에 토지분 300,000,000)", async ({ page }) => {
    test.setTimeout(150_000);
    await page.route("**/api/address/standard-price**", (r) => {
      const y = String(new URL(r.request().url()).searchParams.get("year") ?? "");
      return r.fulfill({ json: { pnu: "1168010100100050001", priceType: "land_price", year: y, price: 3_000_000, announcedDate: `${y}-05-31`, message: `${y}년 개별공시지가 (원/㎡)` } });
    });
    await seed(page, formOf({
      acquisitionCause: "carryover_gift", acquisitionDate: "2024-05-01", useEstimatedAcquisition: false,
      carryover: {
        ...CARRYOVER_DEFAULTS, giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2022-01-10", useEstimatedAcquisition: true, estimationMode: "general",
        donorStandardPriceAtAcquisition: "200000000", donorStandardPriceAtTransfer: "340000000", giftDateValuation: "800000000", giftTaxAmount: "0",
        donorRelation: "lineal", donorSameHousehold: "no", donorBuilt: true, donorBuiltType: "new", donorBuiltDate: "2022-01-10",
        // PR-2 Q-4 a — 증여자 취득 당시 토지분 + 건물분 = 2억(⑧이 요구)
        donorBuiltLandPricePerSqm: "1700000", donorBuiltLandArea: "100", donorBuiltBuildingStdAtAcq: "30000000",
      },
    }));
    await expandAssetSection(page, 2);
    await expandAssetSection(page, 3);
    await expect(page.locator('[data-asset-card-index="0"]').getByTestId("donor-built-toggle")).toHaveCount(1);
    // PR-2: 두 칸은 ③ 증여자 신축 카드 (나)에 있고 판매 블록은 읽기 전용 합계 + 안내뿐이다(종전: 판매 블록의 두 칸)
    await expect(page.getByTestId("sale-std-parts-donor-built")).toHaveCount(1);
    await expect(page.getByTestId("sale-land-std-transfer-persqm")).toHaveCount(0);
    const persqm = page.getByTestId("donor-built-housing").getByTestId("split-land-std-transfer-persqm");
    await expect(persqm).toBeVisible();
    await persqm.locator("xpath=ancestor::div[.//button[contains(., '공시지가 조회')]][1]").getByRole("button", { name: "공시지가 조회" }).click();
    await expect(persqm).toHaveValue("3,000,000");
    await page.getByTestId("donor-built-housing").getByTestId("split-building-std-transfer").fill("40000000");
    await expect(page.getByTestId("sale-std-total-transfer-value")).toHaveText("340,000,000원");
    await expect.poll(() => storedTransfer(page)).toBe("340000000");
    await page.getByRole("button", { name: "가산세", exact: true }).first().click();
    const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
    await page.getByRole("button", { name: "세금 계산하기" }).click();
    const body = (await reqP).postDataJSON() as Record<string, unknown>;
    expect(body.standardPriceAtTransferForApportion ?? body.standardPriceAtTransfer).toBe(340_000_000);
  });
});
