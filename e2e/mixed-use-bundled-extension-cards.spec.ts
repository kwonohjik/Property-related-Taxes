/**
 * E2E: 겸용주택(주 자산) + 토지 함께 양도 × 주택 부분 증축 — 파트 카드가 증축 몫을 싣는다(PR #4386).
 *
 *   B1. 증축 켬 → 요청 body `mixedUse.houseExtension` · 응답에 «상가 부수토지(증축 증가분)» 카드 · 주택 부수토지 카드가 증축 몫만 과세 · 결과 화면에 새 카드가 보인다
 *   B2. 증축 끔(짝) → 증축 카드가 없고 주택·상가 카드 소득 0(전액 비과세)
 *
 * ⚠️ 정본은 vitest anchor(`__tests__/tax-engine/transfer/mixed-use-part-cards-extension.anchor.test.ts` — 카드 합 = 단건 격자)다.
 *   여기는 화면 → body → 카드 빌더 → 결과 화면 배선과, 응답 숫자가 독립 손계산과 맞는지만 본다.
 *
 * 손계산(시료: 양도 10억 · 겸용 주거 100㎡/상가 60㎡ · 토지 200㎡ · 정착 100㎡ · 수도권 · 2012-01-02 취득 → 2026-02-16 양도 · 거주 10년 · 증축 전 주거 50㎡/정착 100㎡):
 *   · 한도 내 토지 = min(200, 100 × 3) = 200㎡. 증축 전 한도 내 = min(200 × 50 ÷ 160 = 62.5, (100 × 50 ÷ 110) × 3) = 62.5㎡ → 늘어난 면적 137.5㎡ = 11/16.
 *   · 주택 토지분 증축 몫 = floor(주택 토지 양도차익 × 11/16) · 장특 = 보유 14년 40%(상한) + 거주 10년 40% = 80%.
 *   · 상가 토지 증축분 장특 = 상가 토지 종전 공제율 14년 × 2% = 28%. 카드 양도가액은 상가 토지 양도가액(증축 끔)의 11/16.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { withMixedHousingStd } from "./_helpers/mixed-housing-std-seed";

const mixed = (extension: boolean) =>
  withMixedHousingStd({
    ...makeDefaultAsset(1), ...DIRECT_RESIDENCE, addressJibun: "서울 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase",
    isMixedUseHouse: true, mixedAcqPerPartMode: false, acquisitionDate: "2012-01-02", residencePeriodMonthsAsset: "120",
    residentialFloorArea: "100", nonResidentialFloorArea: "60", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
    mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
    mixedAcqHousingPrice: "300000000", mixedAcqLandPricePerSqm: "2500000", mixedAcqCommercialBuildingPrice: "50000000",
    mixedIsMetropolitanArea: true, fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000",
    standardPriceAtTransfer: "1000000000", standardPriceAtAcq: "500000000",
    hasFootprintExtension: extension, preExtensionResidentialFloorArea: "50", preExtensionFootprintArea: "100", footprintExtensionDate: "2025-06-01",
  });
const LAND = {
  ...makeDefaultAsset(2), assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2015-03-01", useEstimatedAcquisition: false, addressJibun: "서울 테스트동 2",
  fixedAcquisitionPrice: "100000000", actualSalePrice: "200000000", standardPriceAtTransfer: "200000000", standardPriceAtAcq: "100000000", landArea: "300", landNature: "standalone",
};

type Card = { propertyId: string; propertyLabel: string; transferPrice: number; transferGain: number; longTermHoldingDeduction: number; income: number };
type Body = { mixedUse?: { houseExtension?: unknown } };

async function calc(page: Page, extension: boolean): Promise<{ cards: Card[]; body: Body }> {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  const formData = {
    ...createDefaultTransferFormData(), householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [mixed(extension), LAND],
    transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: "1200000000", householdHousingCount: "1", isOneHousehold: true,
    residencePeriodMonths: "120", isRegulatedArea: false, wasRegulatedAtAcquisition: false,
  };
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), { state: { formData, pendingMigration: false }, version: 0 });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
  const resP = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const body = (await reqP).postDataJSON() as Body;
  const res = await resP;
  expect(res.ok(), `계산 API 비정상 응답 ${res.status()}`).toBe(true);
  const json = (await res.json()) as { data: { aggregated: { properties: Card[] } } };
  return { cards: json.data.aggregated.properties.filter((p) => p.propertyId.startsWith("mu-")), body };
}
const byId = (cards: Card[], id: string) => cards.find((c) => c.propertyId === `${id}#primary`);

test.describe("겸용 + 토지 함께 양도 × 증축 — 파트 카드", () => {
  test("B1: 증축 켬 → 상가 증축분 카드 · 주택 토지 카드 증축 몫 과세 · 화면 노출 · 손계산 일치", async ({ page }) => {
    test.setTimeout(150_000);
    const off = await calc(page, false); // 짝(증축 끔)의 상가 토지 양도가액 — 보존 확인용
    const offCommLand = byId(off.cards, "mu-comm-land")!;
    const on = await calc(page, true);

    expect(on.body.mixedUse?.houseExtension).toBeTruthy();
    const ext = byId(on.cards, "mu-comm-land-ext");
    const commLand = byId(on.cards, "mu-comm-land")!;
    const houseLand = byId(on.cards, "mu-house-land")!;
    expect(ext, "상가 부수토지(증축 증가분) 카드").toBeDefined();
    expect(ext!.propertyLabel).toContain("상가 부수토지(증축 증가분)");

    // 상가 토지 양도가액 보존 — 증축분 + 남은 상가 토지 = 증축 끔의 상가 토지 양도가액, 증축분은 그 11/16(늘어난 면적 137.5 ÷ 한도 내 200)
    expect(ext!.transferPrice + commLand.transferPrice).toBe(offCommLand.transferPrice);
    // 취득가액·경비는 11/16로 절사하고 양도가액이 잔액(양도차익 일치분)을 흡수하므로 비율 곱과 몇 원 어긋난다(허용 5원 — 절사 두 곳 + 잔액).
    expect(Math.abs(ext!.transferPrice - (offCommLand.transferPrice * 11) / 16)).toBeLessThanOrEqual(5);
    // 상가 증축분: 일반 토지 — 장특 28%(14년 × 2%)
    expect(ext!.transferGain).toBeGreaterThan(0);
    expect(ext!.longTermHoldingDeduction).toBe(Math.floor(ext!.transferGain * 0.28));
    expect(ext!.income).toBe(ext!.transferGain - Math.floor(ext!.transferGain * 0.28));
    // 주택 토지 카드: 증축 몫 = floor(토지 양도차익 × 11/16)만 과세, 장특 80%
    const share = Math.floor((houseLand.transferGain * 11) / 16);
    expect(houseLand.longTermHoldingDeduction).toBe(Math.floor(share * 0.8));
    expect(houseLand.income).toBe(share - Math.floor(share * 0.8));
    expect(houseLand.income).toBeGreaterThan(0);
    // 남은 상가 토지·주택·상가 건물은 전액 비과세 — 소득 0
    expect(commLand.income).toBe(0);
    expect(byId(on.cards, "mu-house-bld")!.income).toBe(0);
    expect(byId(on.cards, "mu-comm-bld")!.income).toBe(0);

    // 결과 화면 — 새 카드가 신고서 양식 열과 «자산별 계산 결과» 둘 다에 보인다
    await expect(page.getByText("상가 부수토지(증축 증가분)").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
    expect(await page.getByText("주 자산 상가 부수토지(증축 증가분)").filter({ visible: true }).count()).toBeGreaterThanOrEqual(2);
  });

  test("B2: 증축 끔(짝) → 증축 카드 없음 · 주택 토지 카드 소득 0", async ({ page }) => {
    test.setTimeout(90_000);
    const off = await calc(page, false);
    expect(off.body.mixedUse?.houseExtension ?? null).toBeNull();
    expect(byId(off.cards, "mu-comm-land-ext")).toBeUndefined();
    expect(byId(off.cards, "mu-house-land")!.income).toBe(0);
    await expect(page.getByText("상가 부수토지(증축 증가분)")).toHaveCount(0);
  });
});
