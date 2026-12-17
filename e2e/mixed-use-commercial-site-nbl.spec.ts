/**
 * E2E: 겸용주택 상가 부수토지 비사업용 판정 — 건물 전체 바닥면적 입력 칸(「지방세법 시행령」 §101①2호·②)
 *
 *   C1. 판정 경로(주거 < 상가 → 1동 해석)에서 칸이 보이고 → 바닥면적 입력 → 미리보기(상가 몫 · 기준 · 초과) → 계산 body에 `commercialBuildingBaseArea` → 결과 ④에 상가 몫 행
 *   C2. 허가·사용승인 미이행 → 바닥면적 칸이 사라지고 body는 그것만 싣는다 → 결과 ④ «전부 비사업용»
 *   C3. 1구(주거 ≥ 50% · 구분 칸이 보이는 경우)는 상가 판정 칸이 없다
 *   C4. 바닥면적 미입력 → 계산 차단 + 오류 문구
 *   C5. OH-17(1세대1주택 비과세 · 12억 이하 · 주거 150 > 상가 100) · 1동 — 엔진이 바닥면적을 읽어 비과세 한도 초과분과 기준면적 초과분 중 작은 쪽만 비사업용(PR-A3 · 계획서 Q-C ⓐ)
 *
 * ⚠️ 세액 정본은 vitest anchor(`__tests__/tax-engine/transfer/mixed-use-commercial-site-nbl.anchor.test.ts`)다 — 여기는 화면 → body → 엔진 → 결과 화면 배선과 필수 입력 확인이다.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { withMixedHousingStd } from "./_helpers/mixed-housing-std-seed";
import { expandAssetSection } from "./_helpers/expandAssetSection";

function mixedAsset(over: Record<string, unknown> = {}) {
  const seeded = withMixedHousingStd({
    ...makeDefaultAsset(1),
    ...DIRECT_RESIDENCE,
    addressJibun: "서울 테스트동 1-1",
    assetKind: "housing",
    acquisitionCause: "purchase",
    isMixedUseHouse: true,
    mixedAcqPerPartMode: false,
    acquisitionDate: "2021-06-01",
    residencePeriodMonthsAsset: "36",
    residentialFloorArea: "100",
    nonResidentialFloorArea: "150",
    mixedUseTotalLandArea: "400",
    buildingFootprintArea: "100",
    mixedTransferHousingPrice: "500000000",
    mixedTransferLandPricePerSqm: "1000000",
    mixedTransferCommercialBuildingPrice: "100000000",
    mixedAcqHousingPrice: "350000000",
    mixedAcqLandPricePerSqm: "750000",
    mixedAcqCommercialBuildingPrice: "80000000",
    mixedIsMetropolitanArea: true,
    mixedZoneType: "general_residential",
    fixedAcquisitionPrice: "500000000",
    actualSalePrice: "1000000000",
    ...over,
  });
  // 시드 헬퍼가 «판정 무영향» 바닥면적을 채우므로, 이 spec은 입력 전 상태에서 시작하도록 되돌린다(입력 칸이 주제).
  return { ...seeded, mixedCommercialBaseArea: (over.mixedCommercialBaseArea as string | undefined) ?? "" };
}

async function seed(page: Page, over: Record<string, unknown> = {}) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  const formData = {
    ...createDefaultTransferFormData(),
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    assets: [mixedAsset(over)],
    transferDate: "2024-06-01",
    filingDate: "2024-08-31",
    contractTotalPrice: "1000000000",
    householdHousingCount: "1",
    isOneHousehold: true,
    residencePeriodMonths: "36",
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
  };
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), { state: { formData, pendingMigration: false }, version: 0 });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

async function calc(page: Page) {
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  return (await reqP).postDataJSON() as { mixedUse?: { commercialBuildingBaseArea?: number; commercialUnapprovedBuilding?: boolean; commercialBuildingLocalStdPrice?: number } };
}

test.describe("겸용주택 상가 부수토지 비사업용 판정 — 바닥면적 입력", () => {
  test("C1: 1동 해석 — 바닥면적 입력 → 미리보기 · body · 결과 ④ 상가 몫 행", async ({ page }) => {
    test.setTimeout(150_000);
    await seed(page);
    await expandAssetSection(page, 1);
    const card = page.getByTestId("mixed-commercial-site");
    await expect(card).toBeVisible();
    await page.getByTestId("mixed-commercial-base-area").fill("60");
    // 상가 토지 240㎡(= 400 × 150/250) · 상가 몫 바닥면적 36㎡(= 60 × 150/250) · 일반주거 4배 → 인정 144㎡ → 초과 96㎡(40%)
    const preview = page.getByTestId("mixed-commercial-site-preview");
    await expect(preview).toContainText("36.00 ㎡");
    await expect(preview).toContainText("144.00 ㎡");
    await expect(preview).toContainText("96.00");
    await expect(preview).toContainText("40.0");
    // PR-A4b — 상가 부수토지(240㎡) > 상가 몫 바닥면적(36㎡)이라 «상가 부분 건물 시가표준액» 칸이 선다. 1억 원은 상가 부수토지 시가표준액 2.4억 원의 100분의 2(480만 원) 이상 → 배율 그대로
    await page.getByTestId("mixed-commercial-local-std-price").fill("100000000");
    await expect(page.getByTestId("mixed-commercial-std-test")).toContainText("미달 아님");

    const body = await calc(page);
    expect(body.mixedUse?.commercialBuildingBaseArea).toBe(60);
    expect(body.mixedUse?.commercialBuildingLocalStdPrice).toBe(100_000_000);
    expect(body.mixedUse?.commercialUnapprovedBuilding).toBeUndefined();
    await expect(page.getByText("④ 비사업용토지 (부수토지 기준면적 초과)").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  });

  test("C2: 허가·사용승인 미이행 — 바닥면적 칸이 사라지고 그것만 전송 · 결과는 전부 비사업용", async ({ page }) => {
    test.setTimeout(150_000);
    await seed(page, { mixedCommercialBaseArea: "60" });
    await expandAssetSection(page, 1);
    await expect(page.getByTestId("mixed-commercial-base-area")).toBeVisible();
    await page.getByTestId("mixed-commercial-unapproved").click();
    await expect(page.getByTestId("mixed-commercial-base-area")).toHaveCount(0);
    const body = await calc(page);
    expect(body.mixedUse?.commercialUnapprovedBuilding).toBe(true);
    expect(body.mixedUse?.commercialBuildingBaseArea).toBeUndefined();
    await expect(page.getByText("허가·사용승인 미이행").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  });

  test("C3: 1구(주거 ≥ 50%) — 건물 전체를 주택으로 보므로 상가 판정 칸이 없다", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { residentialFloorArea: "150", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "1000", mixedBuildingUnit: "gu" });
    await expandAssetSection(page, 1);
    await expect(page.getByTestId("mixed-unit-gu")).toBeVisible();
    await expect(page.getByTestId("mixed-commercial-site")).toHaveCount(0);
  });

  test("C4: 바닥면적 미입력 → 계산이 막히고 입력 안내가 뜬다(자동 안분·무시 없음)", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page);
    await page.getByRole("button", { name: "가산세", exact: true }).first().click();
    await page.getByRole("button", { name: "세금 계산하기" }).click();
    await expect(page.getByText(/건물 전체의 바닥면적\(㎡\)을 입력하세요/).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  });

  test("C5: OH-17 · 1동 — 바닥면적을 읽어 두 초과 비율 중 작은 쪽(60%)만 비사업용 · 나머지는 일반 과세", async ({ page }) => {
    test.setTimeout(150_000);
    // 토지 1000㎡ · 정착 100㎡ · 주거 150/상가 100 → 상가 토지 400㎡ · 비과세 한도(300㎡)의 상가 몫 120㎡ → 한도 초과 비율 70%
    // 바닥면적 100㎡ → 상가 몫 40㎡ × 4배 = 160㎡ → 기준면적 초과 비율 60% → 비사업용 60%(작은 쪽)
    // 상가 건물 시가표준액 1억 원 ≥ 상가 부수토지 4억 원의 100분의 2(800만 원) — 나목 미달 아님(배율 4배 그대로)
    await seed(page, { residentialFloorArea: "150", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "1000", mixedBuildingUnit: "dong", mixedCommercialBaseArea: "100", mixedCommercialLocalStdPrice: "100000000" });
    await expandAssetSection(page, 1);
    const card = page.getByTestId("mixed-commercial-site");
    await expect(card).toBeVisible();
    await expect(card).toContainText("1동의 건물이면 비과세 한도를 넘는 상가 토지분에 이 판정을 씁니다");

    const resP = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST");
    const body = await calc(page);
    expect(body.mixedUse?.commercialBuildingBaseArea).toBe(100);
    const json = (await (await resP).json()) as {
      data: { result: { commercialPart: { deemedHouseBy154_3Main?: boolean; limitExcessTaxableLandGain?: number }; nonBusinessLandPart?: { commercialSite?: { nonBusinessRatio: number; oh17Dong?: { limitExcessRatio: number; appliedRatio: number } } } } };
    };
    const res = json.data.result;
    expect(res.commercialPart.deemedHouseBy154_3Main).toBe(true); // OH-17 경로
    expect(res.nonBusinessLandPart?.commercialSite?.nonBusinessRatio).toBe(0.6);
    expect(res.nonBusinessLandPart?.commercialSite?.oh17Dong).toEqual({ limitExcessRatio: 0.7, appliedRatio: 0.6 });
    expect(res.commercialPart.limitExcessTaxableLandGain ?? 0).toBeGreaterThan(0);

    const row = page.getByText("비사업용으로 보는 상가 토지분 비율 (두 초과 비율 중 작은 쪽)").filter({ visible: true }).first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/④ 비사업용토지로 옮기고, 나머지 [\d,]+은 1동의 건물이라 상가 토지로 일반 과세/).filter({ visible: true }).first()).toBeVisible();
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/oh17-dong-site-result.png", fullPage: false });
  });

  test("C6: 상가 건물 시가표준액이 상가 부수토지 시가표준액의 100분의 2 미달 — 기준면적이 바닥면적까지(배율 없음) · body · 결과 비교 행", async ({ page }) => {
    test.setTimeout(150_000);
    await seed(page, { mixedCommercialBaseArea: "60" });
    await expandAssetSection(page, 1);
    // 상가 부수토지 240㎡ × 1,000,000 = 240,000,000원 → 100분의 2 = 4,800,000원. 4,799,999원은 미달 → 인정 기준 = 상가 몫 36㎡ × 1 → 초과 204㎡(85%)
    await page.getByTestId("mixed-commercial-local-std-price").fill("4799999");
    const preview = page.getByTestId("mixed-commercial-site-preview");
    await expect(page.getByTestId("mixed-commercial-std-test")).toContainText("미달 (배율 없이 바닥면적까지만 사업용)");
    await expect(preview).toContainText("× 1 (시가표준액 100분의 2 미달)");
    await expect(preview).toContainText("204.00");
    await expect(preview).toContainText("85.0");

    const resP = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST");
    const body = await calc(page);
    expect(body.mixedUse?.commercialBuildingLocalStdPrice).toBe(4_799_999);
    const json = (await (await resP).json()) as { data: { result: { nonBusinessLandPart?: { commercialSite?: { multiplier: number; allowedLandArea: number; stdPriceTest?: { landStdPrice: number; below: boolean } } } } } };
    expect(json.data.result.nonBusinessLandPart?.commercialSite).toMatchObject({ multiplier: 1, allowedLandArea: 36, stdPriceTest: { landStdPrice: 240_000_000, below: true } });

    const row = page.getByText("상가 건물과 토지 시가표준액(100분의 2) 비교").filter({ visible: true }).first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("상가 부수토지 인정 기준면적 (배율 없이 바닥면적까지)").filter({ visible: true }).first()).toBeVisible();
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/commercial-site-2pct-result.png", fullPage: false });
  });
});
