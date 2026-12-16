/**
 * anchor — 겸용주택 「1동/1구」 × 다주택 중과(§104⑦) × 비사업용 토지(§104①8호) (계획서 `docs/02-design/features/mixed-use-commercial-land-nbl-and-surcharge.plan.md` §5 · PR-M0)
 *
 * 엔진을 바꾸지 않는다 — 지금 값을 손계산으로 **고정**하고, 알려진 불일치(G-1)는 `it.fails`로 표시한다.
 * 선행 anchor(`mixed-use-104-7-surcharge` · `mixed-use-nbl-oh17-dong` · `mixed-use-nbl-building-unit-106-2`)는 «중과 × 1동/1구» 조합을 한 건도 고정하지 않았다(`buildingUnit`·`multiHouse` 동시 사용 파일 0).
 *
 * ── 기대값의 출처 ──────────────────────────────────────────────────────────
 *  · **세액 계층(§104⑤ 1호/2호)은 이 파일의 `handTax`가 독립 계산한다**(2026 누진표 + 중과 가산 + 기본공제 귀속). 엔진 호출 결과를 기대값으로 옮기지 않는다 —
 *    기대 세액은 리터럴이고, 같은 값을 `handTax(파트 소득금액 리터럴)`이 재현해야 한다(둘 다 단언).
 *  · **파트 소득금액**은 계획서 §1-3의 검증된 시료(양도 10억 · 정착 100㎡ · 주거 150/상가 100 · 수도권 3배 · 2021-06-01 취득)에서 나온 리터럴이다.
 *    1동↔1구 비사업용 몫 차이가 §1-3 표의 «상가 몫»(500㎡ 23,200,000 · 1000㎡ 63,699,999 · 2000㎡ 106,128,572)과 원 단위로 일치한다.
 *  · 기본공제 귀속 규칙은 **현행 단건 겸용 규칙**(`transfer-tax-mixed-use-totals.ts:258-260` — 중과 파트 TOP+가산율, 그 밖 TOP, 큰 쪽부터 전액)을 그대로 고정한다.
 *    합산 엔진(카드)은 «신고 전체 세액이 가장 작은 순서»라 갈린다 → G-1(아래 `it.fails`).
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../_helpers/mixed-use-identity-std";
import { makeMockRatesWithHouseEngine, makeHouseInfo } from "../_helpers/mock-rates";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
const PRICE = 1_000_000_000;
const AFTER = D("2026-06-01"); // 중과 한시 유예(2026-05-09까지) 밖 · 보유 5년(표1 10%)
const rates = makeMockRatesWithHouseEngine(); // ⚠️ makeMockRates()에는 house_count_exclusion이 없어 중과 판정이 통째로 스킵된다(R-9)

/** 한시 유예를 되살린 rates — `makeMockRatesWithHouseEngine`은 유예를 의도적으로 끈다. */
function ratesWithSuspension() {
  const m = makeMockRatesWithHouseEngine();
  const rec = m.get("transfer:surcharge:_default") as unknown as Record<string, unknown>;
  m.set("transfer:surcharge:_default", {
    ...rec,
    specialRules: { surcharge_suspended: true, suspended_types: ["multi_house_2", "multi_house_3plus"], suspended_until: "2026-05-09" },
  } as never);
  return m;
}

const multiHouse = (extra: number, acq = "2021-06-01") =>
  ({
    houses: [makeHouseInfo("selling", { acquisitionDate: D(acq) }), ...Array.from({ length: extra }, (_, i) => makeHouseInfo(`h${i + 2}`, { acquisitionDate: D("2015-03-01") }))],
    sellingHouseId: "selling",
    presaleRights: [],
    isOneHousehold: true,
    isRegulatedArea: true,
  }) as NonNullable<MixedUseAssetInput["multiHouse"]>;

const asset = (over: Partial<MixedUseAssetInput>): MixedUseAssetInput => ({
  isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000,
  landAcquisitionDate: D("2021-06-01"), buildingAcquisitionDate: D("2021-06-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
  acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
  residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: false, ...over,
});
const run = (over: Partial<MixedUseAssetInput>, td = AFTER, r = rates) => calc(PRICE, td, asset(over), r);

// ─── 독립 손계산: §104⑤ 1호 · 2호 ─────────────────────────────────────────────
/** 2026 §55① 기본세율 — [상한, 세율, 누진공제] */
const BRACKETS: [number, number, number][] = [
  [14e6, 0.06, 0], [50e6, 0.15, 1_260_000], [88e6, 0.24, 5_760_000], [150e6, 0.35, 15_440_000],
  [300e6, 0.38, 19_940_000], [500e6, 0.4, 25_940_000], [1000e6, 0.42, 35_940_000], [Infinity, 0.45, 65_940_000],
];
const prog = (x: number) => {
  if (x <= 0) return 0;
  const [, r, d] = BRACKETS.find(([lim]) => x <= lim)!;
  return Math.floor(x * r - d);
};
type Part = { income: number; addon: number };
/**
 * 1호 = 합산 과세표준 누진. 2호 = 누진 파트(가산 0)는 합산 1회 · 중과(§104⑦)·비사업용(①8호) 파트는 단독 + 가산율. 기본공제는 («TOP 45% + 가산율» 큰 파트부터) 전액 귀속.
 * 결과 = max(1호, 2호). 보유 2년 미만(단기세율)은 이 격자에 없다.
 */
function handTax(parts: Part[]): { clause1: number; clause2: number; tax: number } {
  const total = parts.reduce((s, p) => s + p.income, 0);
  const clause1 = prog(total - 2_500_000);
  const plain = parts.filter((p) => p.addon === 0).reduce((s, p) => s + p.income, 0);
  const groups: Part[] = [...(plain > 0 ? [{ income: plain, addon: 0 }] : []), ...parts.filter((p) => p.addon > 0)];
  const order = [...groups].sort((a, b) => b.addon - a.addon); // 가산 있는 파트(TOP+가산)가 먼저, 가산 큰 순
  let remaining = 2_500_000;
  let clause2 = 0;
  for (const g of order) {
    const used = Math.min(remaining, g.income);
    remaining -= used;
    const base = g.income - used;
    clause2 += prog(base) + Math.floor(base * g.addon);
  }
  return { clause1, clause2, tax: Math.max(clause1, clause2) };
}

const ADDON = { 0: 0, 1: 0.2, 2: 0.3 } as const; // 보유 주택 수 추가분 → §104⑦ 가산율(2주택 +20%p · 3주택 이상 +30%p)

// 격자: [추가 주택 수, 토지㎡, 구분, 주택 소득, 상가 토지·건물 소득, 비사업용 소득, 산출세액]
// 주택 소득: 중과 대상이면 장특 배제 → 양도차익 그대로(500㎡ 142,200,000 · 1000㎡ 41,850,001 · 2000㎡ 14,496,429), 비중과면 표1 10% 공제 후.
const GRID = [
  [0, 500, "dong", 127_980_000, 72_540_000, 31_320_000, 67_209_200],
  [0, 500, "gu", 127_980_000, 51_660_000, 52_200_000, 67_209_200],
  [0, 1000, "dong", 37_665_001, 97_740_000, 87_885_000, 63_960_200],
  [0, 1000, "gu", 37_665_001, 40_410_001, 145_215_000, 63_960_200],
  [0, 2000, "dong", 13_046_787, 123_068_573, 73_931_787, 58_927_915],
  [0, 2000, "gu", 13_046_787, 27_552_858, 169_447_502, 65_024_746],
  [1, 500, "dong", 142_200_000, 72_540_000, 31_320_000, 79_614_600],
  [1, 500, "gu", 142_200_000, 51_660_000, 52_200_000, 80_021_400],
  [1, 1000, "dong", 41_850_001, 97_740_000, 87_885_000, 65_550_500],
  [1, 1000, "gu", 41_850_001, 40_410_001, 145_215_000, 67_220_750],
  [1, 2000, "dong", 14_496_429, 123_068_573, 73_931_787, 59_478_779],
  [1, 2000, "gu", 14_496_429, 27_552_858, 169_447_502, 67_386_798],
  [2, 500, "dong", 142_200_000, 72_540_000, 31_320_000, 93_584_600],
  [2, 500, "gu", 142_200_000, 51_660_000, 52_200_000, 93_991_400],
  [2, 1000, "dong", 41_850_001, 97_740_000, 87_885_000, 65_550_500],
  [2, 1000, "gu", 41_850_001, 40_410_001, 145_215_000, 71_155_750],
  [2, 2000, "dong", 14_496_429, 123_068_573, 73_931_787, 59_478_779],
  [2, 2000, "gu", 14_496_429, 27_552_858, 169_447_502, 68_586_441],
] as const;

describe("중과 × 1동/1구 — 격자 18칸(비중과·2주택·3주택 × 토지 500·1000·2000㎡ × 1동/1구)", () => {
  it.each(GRID)("추가 주택 %i · 토지 %i㎡ · %s", (extra, land, unit, housing, commercial, nbl, expected) => {
    const r = run({ totalLandArea: land, buildingUnit: unit, ...(extra > 0 ? { multiHouse: multiHouse(extra) } : {}) });
    // 입력(파트 소득금액)이 계획서 §1-3 시료와 같은지 먼저 고정
    expect(r.housingPart.incomeAmount).toBe(housing);
    expect(r.commercialPart.incomeAmount).toBe(commercial);
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(nbl);
    // 세액 = 독립 손계산 = 리터럴
    const hand = handTax([
      { income: housing, addon: ADDON[extra] },
      { income: commercial, addon: 0 },
      { income: nbl, addon: 0.1 },
    ]);
    expect(hand.tax).toBe(expected);
    expect(r.total.transferTax).toBe(expected);
    // 중과 판정이 실제로 선 격자인지(침묵 GREEN 방어)
    expect(r.multiHouseSurcharge?.surchargeType).toBe(extra === 0 ? undefined : extra === 1 ? "multi_house_2" : "multi_house_3plus");
  });

  it("비사업용 파트는 중과 주택이 아니라 §104①8호 +10%p · 장특 표1 유지 — 2주택·3주택 모두 같은 소득금액(1000㎡ · 1동: 97,650,000 → 87,885,000)", () => {
    for (const extra of [1, 2]) {
      const r = run({ buildingUnit: "dong", multiHouse: multiHouse(extra) });
      expect(r.nonBusinessLandPart?.additionalRate).toBe(0.1);
      expect(r.nonBusinessLandPart?.transferGain).toBe(97_650_000);
      expect(r.nonBusinessLandPart?.longTermDeductionAmount).toBe(9_765_000); // 10%(보유 5년 × 2%) — §95② 괄호는 §104⑦ 자산만 배제
      expect(r.nonBusinessLandPart?.incomeAmount).toBe(87_885_000);
    }
  });

  it("중과 주택 파트는 장특이 배제된다(§95②) — 1000㎡ 2주택: 양도차익 그대로 41,850,001", () => {
    const r = run({ buildingUnit: "dong", multiHouse: multiHouse(1) });
    expect(r.housingPart.longTermDeductionAmount).toBe(0);
    expect(r.housingPart.incomeAmount).toBe(41_850_001);
  });

  it("비중과에서 1동↔1구가 같은 칸(합산 누진 1호 흡수)이 중과에서는 같지 않다 — 500㎡ +406,800 · 1000㎡ 3주택 +5,605,250", () => {
    expect(80_021_400 - 79_614_600).toBe(406_800);
    expect(run({ totalLandArea: 500, buildingUnit: "gu", multiHouse: multiHouse(1) }).total.transferTax - run({ totalLandArea: 500, buildingUnit: "dong", multiHouse: multiHouse(1) }).total.transferTax).toBe(406_800);
    expect(run({ buildingUnit: "gu", multiHouse: multiHouse(2) }).total.transferTax - run({ buildingUnit: "dong", multiHouse: multiHouse(2) }).total.transferTax).toBe(5_605_250);
    // 같은 칸이 비중과에서는 0
    expect(run({ totalLandArea: 500, buildingUnit: "gu" }).total.transferTax).toBe(run({ totalLandArea: 500, buildingUnit: "dong" }).total.transferTax);
  });

  it("1000㎡ · 1동은 2주택 = 3주택(합산 누진 1호가 이긴다 — 법대로) — 1호 65,550,500 > 2호", () => {
    const hand2 = handTax([{ income: 41_850_001, addon: 0.2 }, { income: 97_740_000, addon: 0 }, { income: 87_885_000, addon: 0.1 }]);
    const hand3 = handTax([{ income: 41_850_001, addon: 0.3 }, { income: 97_740_000, addon: 0 }, { income: 87_885_000, addon: 0.1 }]);
    expect(hand2.clause1).toBe(65_550_500);
    expect(hand2.clause2).toBeLessThan(hand2.clause1);
    expect(hand3.clause2).toBeLessThan(hand3.clause1);
    expect(run({ buildingUnit: "dong", multiHouse: multiHouse(1) }).total.transferTax).toBe(run({ buildingUnit: "dong", multiHouse: multiHouse(2) }).total.transferTax);
  });
});

describe("중과 한시 유예 경계(영 §167의3①12의2 · 2026-05-09까지) × 1동/1구 — 1000㎡ 2주택", () => {
  const sr = ratesWithSuspension();
  it("유예 안(2026-05-09): 중과 비적용 · 주택 장특 3,348,000 부활 · 비사업용 +10%p·장특은 그대로 — 1동 = 1구 65,845,760", () => {
    for (const unit of ["dong", "gu"] as const) {
      const r = run({ buildingUnit: unit, multiHouse: multiHouse(1) }, D("2026-05-09"), sr);
      expect(r.multiHouseSurcharge?.isSurchargeSuspended).toBe(true);
      expect(r.multiHouseSurcharge?.surchargeApplicable).toBe(false);
      expect(r.housingPart.longTermDeductionAmount).toBe(3_348_000);
      expect(r.total.transferTax).toBe(65_845_760);
    }
    // 독립 손계산(가산 없음 → 1호 = 2호의 누진 합산 + 비사업용 단독)
    expect(handTax([{ income: 38_502_001, addon: 0 }, { income: 99_912_000, addon: 0 }, { income: 89_838_000, addon: 0.1 }]).tax).toBe(65_845_760);
  });
  it("유예 밖(2026-05-10): 중과 적용 — 1동 67,118,000 · 1구 68,807,600 (하루 차이로 1동↔1구 차이가 0 → 1,689,600)", () => {
    const dong = run({ buildingUnit: "dong", multiHouse: multiHouse(1) }, D("2026-05-10"), sr);
    const gu = run({ buildingUnit: "gu", multiHouse: multiHouse(1) }, D("2026-05-10"), sr);
    expect(dong.multiHouseSurcharge?.surchargeApplicable).toBe(true);
    expect(dong.total.transferTax).toBe(67_118_000);
    expect(gu.total.transferTax).toBe(68_807_600);
    expect(handTax([{ income: 41_850_001, addon: 0.2 }, { income: 99_912_000, addon: 0 }, { income: 89_838_000, addon: 0.1 }]).tax).toBe(67_118_000);
    expect(handTax([{ income: 41_850_001, addon: 0.2 }, { income: 41_308_001, addon: 0 }, { income: 148_442_000, addon: 0.1 }]).tax).toBe(68_807_600);
  });
});

describe("1구의 «주거 ≥ 50%» 경계 × 중과 — 1000㎡ 2주택", () => {
  it("정확히 50%(100/100): 1구 = 건물 전체 주택 — 1동 64,003,728 ≠ 1구 65,366,749", () => {
    const o = { residentialFloorArea: 100, nonResidentialFloorArea: 100, multiHouse: multiHouse(1) };
    const dong = run({ ...o, buildingUnit: "dong" });
    const gu = run({ ...o, buildingUnit: "gu" });
    expect(dong.total.transferTax).toBe(64_003_728);
    expect(gu.total.transferTax).toBe(65_366_749);
    expect(handTax([{ income: 37_759_092, addon: 0.2 }, { income: 106_351_365, addon: 0 }, { income: 79_294_092, addon: 0.1 }]).tax).toBe(64_003_728);
    expect(handTax([{ income: 37_759_092, addon: 0.2 }, { income: 41_847_956, addon: 0 }, { income: 143_797_500, addon: 0.1 }]).tax).toBe(65_366_749);
  });
  it("주거 < 50%(60/140): 1구도 1동과 같다(계획서 Q-2 안 B — 현행 안분 유지) — 62,703,789", () => {
    const o = { residentialFloorArea: 60, nonResidentialFloorArea: 140, multiHouse: multiHouse(1) };
    expect(run({ ...o, buildingUnit: "dong" }).total.transferTax).toBe(62_703_789);
    expect(run({ ...o, buildingUnit: "gu" }).total.transferTax).toBe(62_703_789);
    expect(handTax([{ income: 69_225_001, addon: 0.2 }, { income: 118_665_002, addon: 0 }, { income: 32_093_654, addon: 0.1 }]).tax).toBe(62_703_789);
  });
});

describe("명부 없는 원시 플래그 fallback = 명부 경로 (같은 값)", () => {
  it.each([
    ["dong", 65_550_500],
    ["gu", 67_220_750],
  ] as const)("%s", (unit, expected) => {
    const r = run({ buildingUnit: unit, surchargeFallback: { isRegulatedArea: true, householdHousingCount: 2 } });
    expect(r.multiHouseSurcharge).toBeUndefined(); // fallback 경로
    expect(r.total.transferTax).toBe(expected);
    expect(run({ buildingUnit: unit, multiHouse: multiHouse(1) }).total.transferTax).toBe(expected);
  });
});

describe("OH-17(비과세 · 12억 이하 · 주거 > 비주거) — 중과가 상가 몫에 얹히지 않는다", () => {
  // 1주택: 주택분 전액 비과세 → 소득 0. 상가 몫(1동: 한도 초과 몫 일반 과세 · 1구: 비사업용)만 과세.
  it.each([
    ["dong", 34_510_250, [0, 57_330_000, 87_885_000]],
    ["gu", 48_781_750, [0, 0, 145_215_000]],
  ] as const)("%s — 1주택 %i", (unit, expected, [h, c, n]) => {
    const r = run({ buildingUnit: unit, isOneHouseExempt: true });
    expect(r.housingPart.incomeAmount).toBe(h);
    expect(r.commercialPart.incomeAmount).toBe(c);
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(n);
    expect(handTax([{ income: h, addon: 0 }, { income: c, addon: 0 }, { income: n, addon: 0.1 }]).tax).toBe(expected);
    expect(r.total.transferTax).toBe(expected);
  });
  it("명부에 2주택이 있어도(비과세와 중과가 함께 서는 모순 입력 — 실제 경로 ④는 비과세면 명부 1주택으로 도출) 세액은 같다 — 주택분 소득 0이라 가산이 닿을 곳이 없다", () => {
    for (const [unit, expected] of [["dong", 34_510_250], ["gu", 48_781_750]] as const) {
      const r = run({ buildingUnit: unit, isOneHouseExempt: true, multiHouse: multiHouse(1) });
      expect(r.housingPart.incomeAmount).toBe(0);
      expect(r.total.transferTax).toBe(expected);
    }
  });
});

describe("단기 보유(8개월) — 1동 ↔ 1구 차이는 0 또는 1원(절사)", () => {
  it("2주택 · 1000㎡: 단기세율이 주택·상가·비사업용 모두를 덮어 1동 130,670,000 · 1구 130,669,999", () => {
    const o = { landAcquisitionDate: D("2025-10-01"), buildingAcquisitionDate: D("2025-10-01"), multiHouse: multiHouse(1, "2025-10-01") };
    const dong = run({ ...o, buildingUnit: "dong" }).total.transferTax;
    const gu = run({ ...o, buildingUnit: "gu" }).total.transferTax;
    expect(Math.abs(dong - gu)).toBeLessThanOrEqual(1);
    expect(dong).toBe(130_670_000);
    expect(gu).toBe(130_669_999);
  });
});

// ─── 함께 양도 파트 카드 합 = 단건 ────────────────────────────────────────────
const companion = (): TransferTaxItemInput =>
  ({
    propertyId: "c1", propertyLabel: "자산 2", propertyType: "housing", transferPrice: PRICE, acquisitionPrice: 0, expenses: 0, transferDate: AFTER,
    acquisitionDate: D("2021-06-01"), isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0, isRegulatedArea: true,
    wasRegulatedAtAcquisition: false, isUnregistered: false, useEstimatedAcquisition: false, isNonBusinessLand: false, reductions: [],
  }) as TransferTaxItemInput;
const cardTax = (over: Partial<MixedUseAssetInput>) => {
  const a = asset(over);
  const cards = buildMixedUsePartCards(companion(), withIdentityHousingBuildingStd(a), PRICE, AFTER, rates, "c1", "자산 2");
  return calculateTransferTaxAggregate({ taxYear: 2026, properties: cards, annualBasicDeductionUsed: 0 }, rates);
};

describe("함께 양도 파트 카드 합 = 단건 겸용 — 중과 2주택", () => {
  it.each([
    [500, "dong"], [500, "gu"], [1000, "dong"], [2000, "dong"],
  ] as const)("토지 %i㎡ · %s — 과세표준·결정세액 일치(±1원)", (land, unit) => {
    const single = run({ totalLandArea: land, buildingUnit: unit, multiHouse: multiHouse(1) });
    const agg = cardTax({ totalLandArea: land, buildingUnit: unit, multiHouse: multiHouse(1) });
    expect(agg.taxBase).toBe(single.total.taxBase);
    expect(Math.abs(agg.determinedTax - single.total.transferTax)).toBeLessThanOrEqual(1);
  });

  // 🔴 G-1(계획서 §5-4 · Q-M2) — 단건 겸용은 기본공제를 «TOP+가산율» 정렬로 중과 주택 파트에 귀속하고, 합산 엔진은 «신고 전체 세액이 가장 작은 순서»(재일46014-1685)로 고른다.
  //    2호가 채택되고 비사업용 파트의 실제 한계세율이 중과 주택분보다 높은 칸에서 산출세액이 갈린다. 과세표준은 같다. 결정(Q-M2) 전에는 현행 불일치를 `it.fails`로 표시한다 —
  //    통일되면 이 두 건이 «통과»로 뒤집혀 `it.fails`가 실패하므로 `it`으로 바꾼다.
  it.fails("G-1 · 1000㎡ 1구: 카드 합 = 단건 (현재 단건 67,220,750 ↔ 카드 66,970,750 — 250,000원 차이 = 2,500,000 × (45% − 35%))", () => {
    const single = run({ buildingUnit: "gu", multiHouse: multiHouse(1) });
    const agg = cardTax({ buildingUnit: "gu", multiHouse: multiHouse(1) });
    expect(agg.determinedTax).toBe(single.total.transferTax);
  });
  it.fails("G-1 · 2000㎡ 1구: 카드 합 = 단건 (현재 단건 67,386,798 ↔ 카드 66,881,477 — 505,321원 차이)", () => {
    const single = run({ totalLandArea: 2000, buildingUnit: "gu", multiHouse: multiHouse(1) });
    const agg = cardTax({ totalLandArea: 2000, buildingUnit: "gu", multiHouse: multiHouse(1) });
    expect(agg.determinedTax).toBe(single.total.transferTax);
  });
  it("G-1 현재값 고정 — 카드 합 결정세액 66,970,750 · 66,881,477 (단건보다 작다)", () => {
    expect(cardTax({ buildingUnit: "gu", multiHouse: multiHouse(1) }).determinedTax).toBe(66_970_750);
    expect(cardTax({ totalLandArea: 2000, buildingUnit: "gu", multiHouse: multiHouse(1) }).determinedTax).toBe(66_881_477);
  });
});
