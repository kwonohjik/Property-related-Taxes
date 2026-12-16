/**
 * anchor — 비과세·12억 이하·주거 > 비주거(OH-17) 경로의 «1동의 건물» (계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md` §12 PR-C)
 *
 * 두 축: ① 비과세(영 §154③ 본문·④ 단서·⑦ — 한도 = 건물 **전체** 정착면적 × 배율, 한도 초과분은 비과세 제외 = 과세, 소득세법 §89①3호) ·
 *        ② 비사업용 토지(법 §104의3①5호 → 지방세법 §106②1호 — 1동은 주거용 부분만 주택, 부속토지는 면적비율 안분).
 * 현행(PR-B까지)은 OH-17에서 두 축을 한 값으로 써 한도 초과분 전부(주택 토지분 + 상가 토지분)를 비사업용(+10%p)으로 옮겼다.
 * 1동이면 **상가 토지분 초과 몫은 «주택 부속토지»가 아니라 비사업용이 아니다 — 비과세 한도 밖이라 일반 과세**다(상가 토지 장특).
 *
 * ── 기대값의 출처 ──────────────────────────────────────────────────────────
 * 계획서 §1-3 V-3(정정) 표 — 엔진과 별개로 `buildTotalTax`에 «상가 토지분 이동 몫 = 일반 과세 소득 · 주택 토지분 몫 = 비사업용 소득»을 넣어 구한 세액(하네스가 현행 엔진을 5/5 원 단위로 재현).
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../_helpers/mixed-use-identity-std";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { makeMockRates } from "../_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const rates = makeMockRates();
const TD = new Date("2024-06-01");
const asset = (over: Partial<MixedUseAssetInput>): MixedUseAssetInput => ({
  isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 500,
  landAcquisitionDate: new Date("2021-06-01"), buildingAcquisitionDate: new Date("2021-06-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
  acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
  residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: true, ...over,
});
const run = (price: number, land: number, unit: "dong" | "gu") => calc(price, TD, asset({ totalLandArea: land, buildingUnit: unit }), rates);

/** [양도가액, 토지, 상가 토지분 한도 초과 몫, 현행(=1구) 산출세액, 1동 산출세액] — 계획서 §1-3 */
const TABLE = [
  [1_000_000_000, 500, 23_200_000, 11_926_800, 8_304_200],
  [1_000_000_000, 1000, 63_699_999, 51_686_050, 36_769_150],
  [1_000_000_000, 2000, 106_128_572, 63_809_680, 46_361_831],
  [1_150_000_000, 1000, 74_200_000, 63_505_120, 46_120_720],
  [1_150_000_000, 2000, 124_342_856, 78_191_680, 57_747_580],
] as const;

describe("OH-17 · 1동 — 상가 토지분 한도 초과 몫은 비사업용이 아니라 일반 과세", () => {
  it.each(TABLE)("양도 %i · 토지 %i㎡ · 한도 초과 상가 몫 %i", (price, land, excess, _gu, dongTax) => {
    const r = run(price, land, "dong");
    expect(r.total.transferTax).toBe(dongTax);
    // 비사업용 파트 = 주택 토지분 몫만(상가 몫은 들어오지 않는다)
    expect(r.nonBusinessLandPart?.transferGain).toBe(r.housingPart.nonBusinessTransferredGain);
    expect(r.nonBusinessLandPart?.commercialLandTransferredGain).toBeUndefined();
    expect(r.nonBusinessLandPart?.excessBasis?.basis).toBe("unit_dong_106_2");
    // 상가 파트: 건물분 비과세 · 한도 초과 토지분만 과세(장특 = 상가 토지 종전 공제율 6%)
    expect(r.commercialPart.deemedHouseBy154_3Main).toBe(true);
    expect(r.commercialPart.limitExcessTaxableLandGain).toBe(excess);
    expect(r.commercialPart.buildingIncomeAmount).toBe(0);
    expect(r.commercialPart.landIncomeAmount).toBe(excess - Math.floor(excess * 0.06));
    expect(r.commercialPart.incomeAmount).toBe(r.commercialPart.landIncomeAmount);
  });

  it.each(TABLE)("1구는 현행 그대로 — 양도 %i · 토지 %i㎡ · 상가 몫 %i", (price, land, _ex, guTax) => {
    const r = run(price, land, "gu");
    expect(r.total.transferTax).toBe(guTax);
    expect(r.nonBusinessLandPart?.excessBasis?.wholeBuildingDeemedHouse).toBe(true);
    expect(r.commercialPart.limitExcessTaxableLandGain).toBeUndefined();
  });

  it("보존 법칙 — 1동 ↔ 1구 합산 소득금액이 같다(비사업용 ↔ 상가 과세로 옮길 뿐 · 장특률 같음). 장특을 «합계에 곱한 뒤 절사»(1구: 비사업용 파트 하나)와 «파트별로 곱한 뒤 절사»(1동: 비사업용 + 상가 토지)의 절사 지점이 달라 최대 1원 차이", () => {
    for (const [price, land] of TABLE) {
      const d = run(price, land, "dong").total.aggregateIncome;
      const g = run(price, land, "gu").total.aggregateIncome;
      expect(Math.abs(d - g)).toBeLessThanOrEqual(1);
    }
  });

  it("초과가 없으면(토지 200 ≤ 한도) 1동·1구 모두 같고 새 echo가 없다", () => {
    const dong = run(1_000_000_000, 200, "dong");
    const gu = run(1_000_000_000, 200, "gu");
    expect(dong.total.transferTax).toBe(gu.total.transferTax);
    expect(dong.commercialPart.limitExcessTaxableLandGain).toBeUndefined();
    expect(dong.nonBusinessLandPart).toBeNull();
  });
});

// ─── 함께 양도 파트 카드 — 단건 겸용과 같은 결론 (PR-C2: 새 «상가 부수토지(비과세 한도 초과분)» 카드) ───
function companion(price: number): TransferTaxItemInput {
  return {
    propertyId: "c1", propertyLabel: "자산 2", propertyType: "housing", transferPrice: price, acquisitionPrice: 0, expenses: 0,
    transferDate: TD, acquisitionDate: new Date("2021-06-01"), isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 36,
    isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, useEstimatedAcquisition: false, isNonBusinessLand: false, reductions: [],
  } as TransferTaxItemInput;
}
const cardsAgg = (price: number, land: number, unit: "dong" | "gu") => {
  const a = asset({ totalLandArea: land, buildingUnit: unit });
  const cards = buildMixedUsePartCards(companion(price), withIdentityHousingBuildingStd(a), price, TD, rates, "c1", "자산 2");
  return { cards, agg: calculateTransferTaxAggregate({ taxYear: 2024, properties: cards, annualBasicDeductionUsed: 0 }, rates) };
};

describe("함께 양도 파트 카드 — OH-17 · 1동", () => {
  it.each(TABLE)("양도 %i · 토지 %i㎡ — 카드 합 과세표준 = 단건 · 한도 초과분 카드는 비사업용이 아닌 상가 토지 카드", (price, land, excess) => {
    const single = run(price, land, "dong");
    const { cards, agg } = cardsAgg(price, land, "dong");
    const ex = cards.find((c) => c.propertyId.startsWith("mu-comm-land-excess#"));
    expect(ex).toBeDefined();
    expect(ex!.propertyType).toBe("land");
    expect(ex!.isNonBusinessLand).toBe(false);
    // 비사업용 카드에는 상가 몫이 들어가지 않는다 — 주택 토지분 몫만(엔진 비사업용 파트 양도차익)
    const nblCard = cards.find((c) => c.propertyId.startsWith("mu-nbl#"))!;
    expect(nblCard.transferPrice - nblCard.acquisitionPrice - nblCard.expenses).toBe(single.nonBusinessLandPart!.transferGain);
    expect(ex!.transferPrice - ex!.acquisitionPrice - ex!.expenses).toBe(excess);
    expect(Math.abs(agg.taxBase - single.total.taxBase)).toBeLessThanOrEqual(1);
  });
  it("1구는 새 카드를 만들지 않고(종전) 카드 합 = 단건", () => {
    const single = run(1_000_000_000, 1000, "gu");
    const { cards, agg } = cardsAgg(1_000_000_000, 1000, "gu");
    expect(cards.some((c) => c.propertyId.startsWith("mu-comm-land-excess#"))).toBe(false);
    expect(Math.abs(agg.taxBase - single.total.taxBase)).toBeLessThanOrEqual(1);
  });
});
