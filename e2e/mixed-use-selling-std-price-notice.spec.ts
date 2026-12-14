/**
 * 겸용주택 × 다주택 중과 — 양도 주택 «기준시가» 판정 범위 고지 E2E (집행기준 104-167의10-6 · 소령 §154③).
 *
 * 엔진 anchor(`__tests__/tax-engine/transfer/mixed-use-selling-std-price-154-3.anchor.test.ts`)가 계산을 커버한다.
 * 여기서는 **배관과 표시**를 본다 — 겸용 결과 화면은 중과 판정 echo의 `warnings`·`exclusionReasons`를 그리지 않고
 * `breakdown.warnings`(CalculationWarningsCard)만 그린다. 고지가 그 경로로 실려야 사용자가 볼 수 있다.
 *
 * 정비구역 소재(9호 단서) 질문은 「보유 상황」 탭에 뜬다 — 건물 전체(주택>상가) 또는 주택분(주택≤상가) 기준시가가 1억 이하일 때만 열리고(anchor
 * `__tests__/calc/mixed-use-selling-redev-zone-question.anchor.test.ts`), 미답이면 ⑧이 막는다. 「예」=배제 없음 · 「아니오」=9호 배제 · 「모름」=배제 없음 + 확인 필요.
 *
 * 시드: 토지 380㎡(주택부수 220 · 상가부수 160 — 면적 비례), 개별공시지가 100,000원/㎡.
 * worktree 실행: E2E_PORT=3xxx npx playwright test e2e/mixed-use-selling-std-price-notice.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { withMixedHousingStd } from "./_helpers/mixed-housing-std-seed";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";

function mixedAsset(over: Record<string, unknown>) {
  return withMixedHousingStd({
    ...makeDefaultAsset(1), ...DIRECT_RESIDENCE, addressJibun: "서울 강남구 테스트동 1-1",
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2014-03-15", // 2009-03-16~2012-12-31 밖 — 위기취득 세율 배제 구간이 아니다
    fixedAcquisitionPrice: "700000000",
    isOneHousehold: false,
    isMixedUseHouse: true,
    buildingFootprintArea: "150", // 380㎡ ≤ 정착면적 × 3배(수도권 주거지역) — 배율 초과 시 용도지역 선택을 요구한다
    mixedUseTotalLandArea: "380",
    mixedTransferLandPricePerSqm: "100000",
    mixedAcqHousingPrice: "300000000",
    mixedAcqLandPricePerSqm: "2500000",
    mixedAcqCommercialBuildingPrice: "50000000",
    mixedIsMetropolitanArea: true,
    ...over,
  });
}

function seedForm(asset: Record<string, unknown>, se?: Record<string, unknown>) {
  return {
    state: {
      formData: {
        householdNoPresaleRightsConfirmed: true,
        assets: [asset],
        transferDate: "2026-06-01", // 중과 한시배제(~2026-05-09) 종료 뒤
        filingDate: "2026-08-31",
        contractTotalPrice: "4000000000",
        householdHousingCount: "2",
        isOneHousehold: true,
        isRegulatedArea: true,
        wasRegulatedAtAcquisition: false,
        isRegulatedAreaTouched: true,
        wasRegulatedAtAcquisitionTouched: true,
        isUnregistered: false,
        houses: [
          {
            id: "h2", region: "capital", acquisitionOrigin: "general", acquisitionDate: "2015-03-01",
            officialPrice: "800000000", isInherited: false, isLongTermRental: false,
            isApartment: true, isOfficetel: false, isUnsoldHousing: false,
          },
        ],
        presaleRights: [],
        ...(se ? { sellingHouseExclusion: se } : {}),
      },
      pendingMigration: false,
    },
    version: 0,
  };
}

async function seed(page: Page, asset: Record<string, unknown>, se?: Record<string, unknown>) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((seedValue) => {
    sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(seedValue));
  }, seedForm(asset, se));
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
}

async function seedAndCalc(page: Page, asset: Record<string, unknown>, se?: Record<string, unknown>) {
  await seed(page, asset, se);
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  await page.getByText("주택부분 양도소득금액").first().waitFor({ timeout: 20000 });
}

test.describe("겸용주택 중과 — 양도 주택 기준시가 판정 범위 (집행기준 104-167의10-6)", () => {
  test("주택 > 상가 · 주택분만 보면 1억 이하이나 건물 전체는 초과 → 중과 유지 + 고지가 화면에 보인다", async ({ page }) => {
    test.setTimeout(90_000);
    // 주택 201 > 상가 146 · 주택분 89,000,000 · 상가 = 토지 ≈16,000,000 + 건물 30,000,000 → 전체 ≈135백만(집행기준 사례 모양)
    await seedAndCalc(page, mixedAsset({
      residentialFloorArea: "201", nonResidentialFloorArea: "146",
      mixedTransferHousingPrice: "89000000", mixedTransferCommercialBuildingPrice: "30000000",
    }));

    const notice = page.getByText(/소형주택 중과배제를 적용하지 않았습니다/).first();
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("89,000,000원");
    await expect(notice).toContainText("건물 전체(주택분 + 상가분) 기준시가");
    await expect(notice).toContainText("집행기준 104-167의10-6");
    // 중과가 유지돼 주택분 장특이 배제된다(상가분 장특은 별도로 남는다).
    await expect(page.getByText("장기보유공제 (배제)").first()).toBeVisible();
  });

  // 주택 201 > 상가 146 · 주택분 55,000,000 + 상가 토지 ≈16,000,000 + 건물 20,000,000 ≈ 91백만 → 건물 전체가 1억 이하(질문이 열리는 구간)
  const WHOLE_UNDER = { residentialFloorArea: "201", nonResidentialFloorArea: "146", mixedTransferHousingPrice: "55000000", mixedTransferCommercialBuildingPrice: "20000000" };
  // 주택 146 ≤ 상가 201 → 주택분만(89,000,000)으로 판정 — 상가가 커도 1억 이하
  const HOUSING_ONLY = { residentialFloorArea: "146", nonResidentialFloorArea: "201", mixedTransferHousingPrice: "89000000", mixedTransferCommercialBuildingPrice: "30000000" };
  const ZONE_UNKNOWN = /정비구역·사업시행구역에 소재하는지 확인되지 않아/;

  test("건물 전체 1억 이하 · 정비구역 «아니오» → 9호 중과배제가 적용돼 장특이 살아 있다", async ({ page }) => {
    test.setTimeout(90_000);
    await seedAndCalc(page, mixedAsset(WHOLE_UNDER), { redevelopmentZoneAnswer: "no" });

    await expect(page.getByText(/^다주택 중과 배제 — 양도 당시 기준시가/).first()).toBeVisible();
    await expect(page.getByText(ZONE_UNKNOWN)).toHaveCount(0);
    await expect(page.getByText("장기보유공제 (배제)")).toHaveCount(0);
  });

  test("건물 전체 1억 이하 · 정비구역 «모름» → 배제 없이 중과 유지 + «확인 필요»가 화면에 보인다", async ({ page }) => {
    test.setTimeout(90_000);
    await seedAndCalc(page, mixedAsset(WHOLE_UNDER), { redevelopmentZoneAnswer: "unknown" });

    const notice = page.getByText(ZONE_UNKNOWN).first();
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("1억원 이하 중과배제");
    await expect(notice).toContainText("확인 필요");
    await expect(page.getByText("장기보유공제 (배제)").first()).toBeVisible();
    await expect(page.getByText(/^다주택 중과 배제 — 양도 당시 기준시가/)).toHaveCount(0);
  });

  test("주소를 검색하지 않았을 때의 조정대상지역 고지가 사용자 말로 보인다 — 필드명(regionCode·isRegulatedArea) 노출 금지", async ({ page }) => {
    test.setTimeout(90_000);
    await seedAndCalc(page, mixedAsset(WHOLE_UNDER), { redevelopmentZoneAnswer: "unknown" });

    await expect(page.getByText(/주소\(법정동코드\)가 입력되지 않아 조정대상지역 여부를 입력값으로 판정했습니다/).first()).toBeVisible();
    await expect(page.getByText(/regionCode|isRegulatedArea/)).toHaveCount(0);
  });

  test("건물 전체 1억 이하 · 정비구역 «예» → 중과 유지(고지 없음)", async ({ page }) => {
    test.setTimeout(90_000);
    await seedAndCalc(page, mixedAsset(WHOLE_UNDER), { redevelopmentZoneAnswer: "yes" });

    await expect(page.getByText("장기보유공제 (배제)").first()).toBeVisible();
    await expect(page.getByText(ZONE_UNKNOWN)).toHaveCount(0);
    await expect(page.getByText(/^다주택 중과 배제 — 양도 당시 기준시가/)).toHaveCount(0);
  });

  test("주택 ≤ 상가(§154③ 단서) · 주택분만 보고 «아니오» → 같은 9호 배제", async ({ page }) => {
    test.setTimeout(90_000);
    await seedAndCalc(page, mixedAsset(HOUSING_ONLY), { redevelopmentZoneAnswer: "no" });

    await expect(page.getByText(/^다주택 중과 배제 — 양도 당시 기준시가/).first()).toBeVisible();
    await expect(page.getByText("장기보유공제 (배제)")).toHaveCount(0);
  });

  test("질문이 «보유 상황» 탭에 뜨고 · 미답이면 계산이 막히며 · 화면에서 답하면 풀린다", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, mixedAsset(WHOLE_UNDER));
    await page.getByRole("button", { name: "보유 상황", exact: true }).first().click();
    await expect(page.getByText("정비구역·사업시행구역에 있나요")).toBeVisible();

    await page.getByRole("button", { name: "가산세", exact: true }).first().click();
    await page.getByRole("button", { name: "세금 계산하기" }).click();
    await expect(page.getByText(/정비구역·사업시행구역에 소재하는지 답하세요/).first()).toBeVisible();
    await expect(page.getByText("주택부분 양도소득금액")).toHaveCount(0);

    await page.getByRole("button", { name: "보유 상황", exact: true }).first().click();
    await page.getByTestId("selling-redev-zone-no").click();
    await page.getByRole("button", { name: "가산세", exact: true }).first().click();
    await page.getByRole("button", { name: "세금 계산하기" }).click();
    await page.getByText("주택부분 양도소득금액").first().waitFor({ timeout: 20000 });
    await expect(page.getByText(/^다주택 중과 배제 — 양도 당시 기준시가/).first()).toBeVisible();
  });

  test("건물 전체가 1억 초과면 질문이 뜨지 않는다(범위 밖 — 배제 대상이 아니다)", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, mixedAsset({ ...WHOLE_UNDER, mixedTransferCommercialBuildingPrice: "40000000" })); // 55M + 16M + 40M = 111M
    await page.getByRole("button", { name: "보유 상황", exact: true }).first().click();
    await expect(page.getByText("정비구역·사업시행구역에 있나요")).toHaveCount(0);
  });
});
