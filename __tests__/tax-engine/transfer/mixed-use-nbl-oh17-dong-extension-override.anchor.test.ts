/**
 * anchor — OH-17 · 1동 × (V-12) 증축 · 나중 취득 토지 합성, (V-13) 주택 부수토지 직접 지정(override) 비율 불일치
 * (계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md` §12 · V-12 · V-13 · Q-8).
 *
 * ── 시료 ── mixed-use-nbl-oh17-dong.anchor.test.ts(계획서 §1-3 표)와 같다: 양도 10억 · 토지 1,000㎡ · 정착 100㎡ · 수도권 주거(3배 → 한도 300㎡) ·
 *   주택 150㎡ > 상가 100㎡ · 비과세 · 12억 이하(OH-17). 상가 토지 양도차익 L = 91,000,000(표의 «한도 초과 상가 몫 63,699,999 = floor(L × 0.7)» 에서 역산 — 0.7 = (1,000−300)÷1,000).
 *
 * ── 기대값의 출처 ── 전부 손계산이다(엔진 호출 결과를 기대값으로 옮기지 않는다). 산식은 각 테스트 주석.
 *   · 장기보유특별공제율 6%(상가 토지·비사업용 토지 보유 3년 × 2%) · 주택 24%(보유 12% + 거주 12%).
 *   · 세율: 6/15/24/35/38% 누진(소득세법 §55①) — 과세표준 = 합산 소득금액 − 기본공제 250만원.
 *   · 중과 비교(§104⑤): 1호 = 합산 과세표준에 §55① 세율, 2호 = 비사업용 토지 소득은 +10%p 따로. 큰 쪽.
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
const PRICE = 1_000_000_000;
const asset = (over: Partial<MixedUseAssetInput>): MixedUseAssetInput => ({
  isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000,
  landAcquisitionDate: new Date("2021-06-01"), buildingAcquisitionDate: new Date("2021-06-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
  acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
  residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: true, ...over,
});
const run = (over: Partial<MixedUseAssetInput>) => calc(PRICE, TD, asset(over), rates);
const cut = (n: number, rate: number) => n - Math.floor(n * rate); // 장기보유특별공제 차감 후 소득금액(절사)

// ─── V-12 ① 증축 ───────────────────────────────────────────────────────────
// 증축일 2024-01-01(양도일까지 5개월 — 보유요건 2년 미만) · 증축 전 주택 120㎡(> 상가 100㎡) · 증축 전 정착 80㎡ → 증축 전 한도 80×3 = 240㎡, 지금 한도 300㎡.
//   늘어난 한도 내 토지 = 300 − 240 = 60㎡ = 한도 내 토지(300㎡)의 1/5.
const EXT = { houseExtension: { extensionDate: new Date("2024-01-01"), preExtensionResidentialFloorArea: 120, preExtensionFootprintArea: 80 } };

describe("V-12 · OH-17 1동 × 증축 — 한도 초과 몫(E)과 증축 몫(X)이 겹치지 않는다", () => {
  // 상가 토지 L = 91,000,000.
  //   E(한도 초과, 상가 토지분 일반 과세) = floor(91,000,000 × 0.7) = 63,699,999  (0.7의 부동소수 표현 때문에 …,999 — 계획서 §1-3 표와 같은 값)
  //   한도 내 = L − E = 27,300,001
  //   X(증축 몫) = floor((L − E) × 60 ÷ 300) = floor(27,300,001 ÷ 5) = 5,460,000   ← 분모·분자는 «한도 내» 기준. L(91,000,000) 기준이면 18,200,000이 되어 E와 겹친다.
  //   비과세로 남는 몫 = L − E − X = 21,840,001
  //   상가 토지 소득금액 = (E − floor(E × 0.06)) + (X − floor(X × 0.06)) = (63,699,999 − 3,821,999) + (5,460,000 − 327,600) = 59,878,000 + 5,132,400 = 65,010,400
  const L = 91_000_000;
  const E = 63_699_999;
  const X = 5_460_000;

  it("1동: 상가 토지 E · X 몫, 소득금액 65,010,400", () => {
    const r = run({ ...EXT, buildingUnit: "dong" });
    const cp = r.commercialPart;
    expect(cp.landTransferGain).toBe(L);
    expect(cp.limitExcessTaxableLandGain).toBe(E);
    expect(cp.extensionLandGain).toBe(X);
    expect(cp.extensionLandGain).not.toBe(Math.floor(L / 5)); // 18,200,000 — L 기준이면 E와 겹친다
    expect(E + X).toBeLessThanOrEqual(L);
    expect(L - E - X).toBe(21_840_001); // 비과세로 남는 한도 내 토지분
    expect(cp.longTermDeductionAmount).toBe(Math.floor(E * 0.06) + Math.floor(X * 0.06)); // 3,821,999 + 327,600
    expect(cp.landIncomeAmount).toBe(cut(E, 0.06) + cut(X, 0.06)); // 65,010,400
    expect(cp.buildingIncomeAmount).toBe(0);
    expect(cp.incomeAmount).toBe(65_010_400);
    expect(cp.deemedHouseBy154_3Main).toBe(true);
  });

  it("주택 토지분: 비사업용 + 증축 몫 — 주택 토지 H = 139,500,001, 비사업용 = floor(H × 0.7) = 97,650,000, 증축 몫 = (H − 97,650,000) ÷ 5 = 8,370,000(장특 24% → 6,361,200)", () => {
    const r = run({ ...EXT, buildingUnit: "dong" });
    expect(r.housingPart.landTransferGain).toBe(139_500_001);
    expect(r.housingPart.nonBusinessTransferredGain).toBe(97_650_000);
    expect(r.housingPart.extensionLandPart).toEqual({ addedArea: 60, withinLimitArea: 300, gain: 8_370_000 });
    expect(r.housingPart.incomeAmount).toBe(6_361_200); // 8,370,000 × (1 − 0.24)
    // 비사업용 파트 = 주택 토지분 몫만 — 상가 몫 E는 들어오지 않는다. 장특 6%: 97,650,000 → 5,859,000 → 소득 91,791,000
    expect(r.nonBusinessLandPart?.transferGain).toBe(97_650_000);
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(91_791_000);
  });

  it("1동 합계: 소득금액 6,361,200 + 91,791,000 + 65,010,400 = 163,162,600 · 산출세액 = 1호(합산 누진) 41,111,788", () => {
    const r = run({ ...EXT, buildingUnit: "dong" });
    expect(r.total.aggregateIncome).toBe(6_361_200 + 91_791_000 + 65_010_400);
    expect(r.total.aggregateIncome).toBe(163_162_600);
    // 1호: (163,162,600 − 2,500,000) = 160,662,600 × 38% − 19,940,000 = 61,051,788 − 19,940,000 = 41,111,788
    //   2호(별개 자산 합)는 더 작다 — 비사업용 이외 71,371,600(24% → 11,369,184) + 비사업용 (91,791,000 − 2,500,000 = 89,291,000 → 35% → 15,811,850 + 10%p 8,929,100) = 36,110,134 < 41,111,788
    expect(r.total.transferTax).toBe(41_111_788);
  });

  it("1구는 종전 — 같은 증축 몫 X, 한도 초과 E는 비사업용으로(합산 소득금액은 1동과 같다) · 산출세액 52,375,666(2호)", () => {
    const r = run({ ...EXT, buildingUnit: "gu" });
    expect(r.commercialPart.limitExcessTaxableLandGain).toBeUndefined();
    expect(r.commercialPart.extensionLandGain).toBe(X); // 같은 X — 증축 몫의 분모·분자가 E를 뺀 토지분이라는 점이 1동과 1구에서 같다
    expect(r.nonBusinessLandPart?.transferGain).toBe(97_650_000 + E); // 161,349,999
    // 소득금액: 비사업용 161,349,999 − floor(× 0.06 = 9,680,999.94) = 151,669,000 · 상가 토지 X − 327,600 = 5,132,400 · 주택 6,361,200
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(151_669_000);
    expect(r.commercialPart.landIncomeAmount).toBe(5_132_400);
    expect(r.total.aggregateIncome).toBe(163_162_600);
    // 2호: 비사업용 (151,669,000 − 2,500,000 = 149,169,000) 누진 35% → 36,769,150 + 10%p 14,916,900 · 그 밖 (6,361,200 + 5,132,400 = 11,493,600) × 6% = 689,616 → 합 52,375,666
    //   1호(합산 누진 41,111,788)보다 크다 → 2호.
    expect(r.total.transferTax).toBe(689_616 + 36_769_150 + 14_916_900);
    expect(r.total.transferTax).toBe(52_375_666);
  });

  it("보존 — 1동 ↔ 1구 합산 소득금액이 같다(E를 비사업용 ↔ 상가 과세로 옮길 뿐)", () => {
    const d = run({ ...EXT, buildingUnit: "dong" }).total.aggregateIncome;
    const g = run({ ...EXT, buildingUnit: "gu" }).total.aggregateIncome;
    expect(d).toBe(g);
  });
});

// ─── V-12 ② 나중 취득 토지 ───────────────────────────────────────────────────
// 토지 취득일 2022-12-01(양도일까지 1년 6개월 — 보유요건 2년 미만) · 건물 2021-06-01 → 주택으로 본 상가 부분의 토지분도 비과세 대상이 아니다(`laterLandExemptExcluded`).
describe("V-12 · OH-17 1동 × 나중 취득 토지 — 한도 초과 E와 «나머지 토지분» 합이 L 전부 (이중 계산·누락 없음)", () => {
  const later = (unit: "dong" | "gu", withExt = false) =>
    run({
      ...(withExt ? EXT : {}),
      landAcquisitionDate: new Date("2022-12-01"),
      acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000, landPricePerSqmAtBuildingAcq: 700_000 },
      buildingUnit: unit,
    });

  it("1동: 상가 토지 L = 91,000,000 전부 과세(E 63,699,999 + 나머지 27,300,001) — 장특 0(토지 보유 1년 6개월)", () => {
    const r = later("dong");
    expect(r.commercialPart.landTransferGain).toBe(91_000_000);
    expect(r.commercialPart.limitExcessTaxableLandGain).toBe(63_699_999);
    expect(r.commercialPart.longTermDeductionAmount).toBe(0);
    expect(r.commercialPart.landIncomeAmount).toBe(63_699_999 + (91_000_000 - 63_699_999)); // = L
    expect(r.commercialPart.landIncomeAmount).toBe(91_000_000);
    // 주택 토지분 비사업용 몫만 비사업용 파트 — H × 0.7 = 79,625,001(장특 0)
    expect(r.nonBusinessLandPart?.transferGain).toBe(79_625_001);
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(79_625_001);
  });

  it("1구(종전)와 합산 소득금액이 같다 — 1구: E는 비사업용 파트로(143,325,000 = 79,625,001 + 63,699,999), 상가 토지는 나머지 27,300,001", () => {
    const g = later("gu");
    const d = later("dong");
    expect(g.nonBusinessLandPart?.transferGain).toBe(79_625_001 + 63_699_999);
    expect(g.commercialPart.landIncomeAmount).toBe(27_300_001);
    expect(d.total.aggregateIncome).toBe(g.total.aggregateIncome);
    expect(d.total.aggregateIncome).toBe(204_750_002);
  });

  it("나중 취득 토지면 증축 몫은 따로 떼지 않는다 — 증축 입력을 더해도 결과 같음", () => {
    const base = later("dong");
    const withExt = later("dong", true);
    expect(withExt.commercialPart.extensionLandGain).toBeUndefined();
    expect(withExt.commercialPart.landIncomeAmount).toBe(base.commercialPart.landIncomeAmount);
    expect(withExt.total.aggregateIncome).toBe(base.total.aggregateIncome);
  });
});

// ─── V-13 override — 주택 토지·정착면적 직접 지정으로 비과세 한도 비율 ≠ §106②1호 안분 비율 ───────────────────
// 비과세 한도 비율 = (토지 1,000 − 한도 300) ÷ 1,000 = 0.7 (건물 전체 기준). 1호 안분 비율 = (주택 토지 − 주택 정착면적 × 3) ÷ 주택 토지.
//   자동: 주택 토지 600 · 주택 정착 60 → (600 − 180) ÷ 600 = 0.7 — 같다(불일치 없음).
//   직접 500: (500 − 180) ÷ 500 = 0.64 ≠ 0.7 → 불일치. 주택분·상가 몫 모두 비과세 한도 비율 0.7로 계산하고 «확인 필요» 고지(Q-8).
//   직접 150: 150 ≤ 180 → 안분 초과 0 ≠ 0.7 → 불일치.
const MISMATCH_NOTICE = "비과세 한도 비율과 「지방세법」 §106②1호 안분 비율이 다릅니다";
const noticeOf = (r: ReturnType<typeof run>) => r.warnings.filter((w) => w.includes(MISMATCH_NOTICE));

describe("V-13 · OH-17 1동 × 주택 부수토지 직접 지정 — 비율 불일치", () => {
  it("직접 지정 500㎡: 주택 토지 H = 125,863,638 → 비사업용 floor(H × 0.7) = 88,104,546(안분 0.64였다면 80,552,728), 상가 L = 102,386,364 → E = floor(L × 0.7) = 71,670,454", () => {
    const r = run({ buildingUnit: "dong", residentialLandAreaOverride: 500 });
    expect(r.housingPart.landTransferGain).toBe(125_863_638);
    expect(r.housingPart.nonBusinessTransferRatio).toBe(0.7);
    expect(r.housingPart.nonBusinessTransferredGain).toBe(88_104_546);
    expect(r.housingPart.nonBusinessTransferredGain).not.toBe(Math.floor(125_863_638 * 0.64)); // 안분 비율을 쓰지 않는다
    expect(r.commercialPart.landTransferGain).toBe(102_386_364);
    expect(r.commercialPart.limitExcessTaxableLandGain).toBe(71_670_454);
    // 비사업용 파트: 한도 비교 면적은 건물 전체 기준(토지 1,000 · 정착 100 · 전부 주택) — 안분 면적(500 · 50)이 아니다
    expect(r.nonBusinessLandPart?.transferGain).toBe(88_104_546);
    expect(r.nonBusinessLandPart?.excessBasis?.wholeBuildingDeemedHouse).toBe(true);
    expect(r.nonBusinessLandPart?.excessBasis?.landArea).toBe(1000);
    expect(r.nonBusinessLandPart?.excessBasis?.footprintArea).toBe(100);
  });

  it("직접 지정 500㎡ 세액: 비사업용 88,104,546 − 5,286,272 = 82,818,274 · 상가 71,670,454 − 4,300,227 = 67,370,227 → 합 150,188,501 · 산출세액 36,250,975(1호)", () => {
    const r = run({ buildingUnit: "dong", residentialLandAreaOverride: 500 });
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(cut(88_104_546, 0.06));
    expect(r.commercialPart.landIncomeAmount).toBe(cut(71_670_454, 0.06));
    expect(r.total.aggregateIncome).toBe(82_818_274 + 67_370_227);
    expect(r.total.aggregateIncome).toBe(150_188_501);
    // (150,188,501 − 2,500,000) = 147,688,501 × 35% − 15,440,000 = 51,690,975.35 − 15,440,000 → 36,250,975. 2호 합 31.96M(= 67,370,227 → 10,408,854 + 비사업용 80,318,274 → 13,516,386 + 8,031,827)는 더 작다.
    expect(r.total.transferTax).toBe(36_250_975);
  });

  it("직접 지정 500㎡ — «확인 필요» 고지 1건", () => {
    expect(noticeOf(run({ buildingUnit: "dong", residentialLandAreaOverride: 500 }))).toHaveLength(1);
    expect(noticeOf(run({ buildingUnit: "dong", residentialLandAreaOverride: 500 }))[0]).toContain("확인 필요");
  });

  it("직접 지정 150㎡(≤ 주택 한도 180㎡): 안분으로는 초과 0이지만 비과세 한도 기준으로 주택 토지 22,487,069 × 0.7 → 15,740,948, 상가 127,426,724 × 0.7 → 89,198,706 · 고지 1건", () => {
    const r = run({ buildingUnit: "dong", residentialLandAreaOverride: 150 });
    expect(r.housingPart.landTransferGain).toBe(22_487_069);
    expect(r.housingPart.nonBusinessTransferredGain).toBe(15_740_948);
    expect(r.commercialPart.landTransferGain).toBe(127_426_724);
    expect(r.commercialPart.limitExcessTaxableLandGain).toBe(89_198_706);
    expect(r.nonBusinessLandPart?.excessBasis?.wholeBuildingDeemedHouse).toBe(true);
    expect(noticeOf(r)).toHaveLength(1);
  });

  it("직접 지정이 자동값과 같으면(600㎡) 불일치 없음 — 고지 없음 · 자동(미지정)과 같은 세액 36,769,150 · 1동 안분 근거", () => {
    const manual = run({ buildingUnit: "dong", residentialLandAreaOverride: 600 });
    const auto = run({ buildingUnit: "dong" });
    expect(noticeOf(manual)).toHaveLength(0);
    expect(noticeOf(auto)).toHaveLength(0);
    expect(manual.total.transferTax).toBe(36_769_150);
    expect(auto.total.transferTax).toBe(36_769_150);
    expect(manual.nonBusinessLandPart?.excessBasis?.basis).toBe("unit_dong_106_2");
  });

  it("1구는 직접 지정해도 불일치 고지가 없다(1동 전용 고지)", () => {
    expect(noticeOf(run({ buildingUnit: "gu", residentialLandAreaOverride: 500 }))).toHaveLength(0);
  });
});

// ─── 함께 양도 파트 카드 — 단건과 같은 결론 ───────────────────────────────────
function companion(): TransferTaxItemInput {
  return {
    propertyId: "c1", propertyLabel: "자산 2", propertyType: "housing", transferPrice: PRICE, acquisitionPrice: 0, expenses: 0,
    transferDate: TD, acquisitionDate: new Date("2021-06-01"), isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 36,
    isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, useEstimatedAcquisition: false, isNonBusinessLand: false, reductions: [],
  } as TransferTaxItemInput;
}
const cardsAgg = (over: Partial<MixedUseAssetInput>) => {
  const a = asset(over);
  const cards = buildMixedUsePartCards(companion(), withIdentityHousingBuildingStd(a), PRICE, TD, rates, "c1", "자산 2");
  return { cards, agg: calculateTransferTaxAggregate({ taxYear: 2024, properties: cards, annualBasicDeductionUsed: 0 }, rates) };
};

describe("함께 양도 파트 카드 — override 합성", () => {
  it("직접 지정 500㎡ — 카드 합 과세표준 = 단건(±1원) · 한도 초과분 카드가 상가 토지 카드로 생긴다", () => {
    const over = { buildingUnit: "dong" as const, residentialLandAreaOverride: 500 };
    const single = run(over);
    const { cards, agg } = cardsAgg(over);
    const ex = cards.find((c) => c.propertyId.startsWith("mu-comm-land-excess#"));
    expect(ex).toBeDefined();
    expect(ex!.transferPrice - ex!.acquisitionPrice - ex!.expenses).toBe(71_670_454);
    expect(Math.abs(agg.taxBase - single.total.taxBase)).toBeLessThanOrEqual(1);
  });

  // 증축(`houseExtension`) — 카드 빌더가 증축 몫을 싣는다: 주택 부수토지 카드는 `houseExtensionLandShare`(8,370,000)로 비과세에서 떼고,
  //   상가 증축분(5,460,000)은 상가 토지 카드에서 «상가 부수토지(증축 증가분)» 카드로 떼어 일반 과세한다(장특 6%). 종전엔 둘 다 카드 합에서 빠져 과세표준이 11,493,600 작았다.
  it.each([
    ["1동", "dong" as const],
    ["1구", "gu" as const],
  ])("증축 · %s — 카드 합 과세표준 = 단건 160,662,600", (_n, unit) => {
    const over = { ...EXT, buildingUnit: unit };
    const single = run(over);
    const { cards, agg } = cardsAgg(over);
    expect(single.total.taxBase).toBe(160_662_600);
    const ext = cards.find((c) => c.propertyId.startsWith("mu-comm-land-ext#"));
    expect(ext).toBeDefined();
    expect(ext!.propertyType).toBe("land");
    expect(ext!.isNonBusinessLand).toBe(false);
    expect(ext!.transferPrice - ext!.acquisitionPrice - ext!.expenses).toBe(5_460_000); // 엔진 extensionLandGain
    const hl = cards.find((c) => c.propertyId.startsWith("mu-house-land#"))!;
    expect(hl.houseExtensionLandShare).toBe(8_370_000); // 엔진 extensionLandPart.gain
    expect(Math.abs(agg.taxBase - single.total.taxBase)).toBeLessThanOrEqual(1);
  });

  it("증축 · 1동 — 카드 합 산출세액 = 단건 41,111,788(±1원)", () => {
    const over = { ...EXT, buildingUnit: "dong" as const };
    const single = run(over);
    const { agg } = cardsAgg(over);
    expect(Math.abs(agg.determinedTax - single.total.transferTax)).toBeLessThanOrEqual(1);
  });

  it("증축이 없으면 새 카드·필드가 없다(종전 그대로)", () => {
    const { cards } = cardsAgg({ buildingUnit: "dong" });
    expect(cards.some((c) => c.propertyId.startsWith("mu-comm-land-ext#"))).toBe(false);
    expect(cards.every((c) => c.houseExtensionLandShare === undefined)).toBe(true);
  });
});
