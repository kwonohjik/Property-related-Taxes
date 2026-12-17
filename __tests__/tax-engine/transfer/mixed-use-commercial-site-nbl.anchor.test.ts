/**
 * anchor — 겸용주택 **상가 부수토지**의 비사업용 판정(PR-A1 · 계획서 `docs/02-design/features/mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4).
 *
 * 근거 체인: 「소득세법」 §104의3①4호 나목 → 「지방세법」 §106①2호 가목 → 「지방세법 시행령」 §101①2호·②(건축물 **바닥면적** × 용도지역별 배율) · §101① 단서(허가·사용승인 없는 건축물).
 * (🔴 「소득세법 시행령」 §168의8은 농지 조문이다.) 겸용 건물의 상가 몫 바닥면적은 「소득세법 시행령」 §168의11⑥1호(연면적 비율 안분)로 구한다 — 정면 해석례는 없다(확인 필요).
 *
 * ── 시료 ── 양도 10억 · 주거 150/상가 100㎡ · 정착 100㎡ · 수도권 · 일반주거(§101② 4배) · 1동 · 2021-06-01 취득 → 2024-06-01 양도(장특 6%) · 건물 전체 바닥면적 F.
 *   · 상가 몫 바닥면적 = F × 100 ÷ 250 = 0.4F · 상가 토지분 = 토지 × 0.4 · 인정 기준면적 = 0.4F × 4 · 초과 비율 q = (상가 토지 − 0.4F × 4) ÷ 상가 토지.
 *   · 상가 토지 양도차익 L = 91,000,000(1000㎡) · 124,857,144(2000㎡) — 계획서 §1-3 표 시료와 같다(엔진 echo가 아니라 선행 anchor가 검증한 값).
 *   · 옮기는 몫 = floor(L × q). 세액은 파일 안 독립 oracle(`handTax` — §104⑤ 1호/2호 · 기본공제 «가장 작은 순서»)이 파트 소득금액에서 다시 계산한다.
 *   · 계획서 §4-5의 독립 손계산 표(2000㎡ F=100 → 66,973,757 · F=50 → 70,846,825 · 1000㎡ → Δ 0)와 원 단위로 일치한다.
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../_helpers/mixed-use-identity-std";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { makeMockRates, makeMockRatesWithHouseEngine, makeHouseInfo } from "../_helpers/mock-rates";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
const PRICE = 1_000_000_000;
const TD = D("2024-06-01");
const rates = makeMockRates();
const asset = (over: Partial<MixedUseAssetInput> = {}): MixedUseAssetInput => ({
  isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000,
  landAcquisitionDate: D("2021-06-01"), buildingAcquisitionDate: D("2021-06-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
  acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
  residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "general_residential", isOneHouseExempt: false, buildingUnit: "dong", ...over,
});
const run = (over: Partial<MixedUseAssetInput> = {}, td = TD, r = rates) => calc(PRICE, td, asset(over), r);
const cut = (n: number, rate = 0.06) => n - Math.floor(n * rate);

// ─── 독립 oracle (§104⑤ 1호/2호) ──────────────────────────────────────────────
const BRACKETS: [number, number, number][] = [
  [14e6, 0.06, 0], [50e6, 0.15, 1_260_000], [88e6, 0.24, 5_760_000], [150e6, 0.35, 15_440_000],
  [300e6, 0.38, 19_940_000], [500e6, 0.4, 25_940_000], [1000e6, 0.42, 35_940_000], [Infinity, 0.45, 65_940_000],
];
const prog = (x: number) => (x <= 0 ? 0 : Math.floor(x * BRACKETS.find(([lim]) => x <= lim)![1] - BRACKETS.find(([lim]) => x <= lim)![2]));
type Part = { income: number; addon: number };
function handTax(parts: Part[]): number {
  const total = parts.reduce((s, p) => s + p.income, 0);
  const clause1 = prog(total - 2_500_000);
  const plain = parts.filter((p) => p.addon === 0).reduce((s, p) => s + p.income, 0);
  const groups: Part[] = [...(plain > 0 ? [{ income: plain, addon: 0 }] : []), ...parts.filter((p) => p.addon > 0)];
  const perms = (xs: Part[]): Part[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));
  const clause2 = Math.min(
    ...perms(groups).map((order) => {
      let remaining = 2_500_000;
      let sum = 0;
      for (const g of order) {
        const used = Math.min(remaining, g.income);
        remaining -= used;
        sum += prog(g.income - used) + Math.floor((g.income - used) * g.addon);
      }
      return sum;
    }),
  );
  return Math.max(clause1, clause2);
}

// ─── 1000㎡ 1동 — 상가 몫이 비사업용으로 옮겨 간다 ────────────────────────────────
const L1000 = 91_000_000;
const BLD_INCOME = 16_544_000; // 상가 건물 양도차익 17,600,000 × (1 − 6%)
const HOUSING_INCOME = 39_339_001;
describe("1000㎡ · 1동 · 비중과 — F 별 판정", () => {
  it.each([
    // F, 상가 몫 바닥면적, 인정 기준면적(×4), 초과 면적, 초과 비율, 옮기는 몫 floor(L × q)
    [50, 20, 80, 320, 0.8, 72_800_000],
    [100, 40, 160, 240, 0.6, 54_600_000],
    [200, 80, 320, 80, 0.2, 18_200_000],
  ] as const)("F=%i㎡ → 상가 몫 %i㎡ · 기준 %i㎡ · 초과 %i㎡ (q=%f) · 옮기는 양도차익 %i", (f, alloc, allowed, excess, q, carved) => {
    const r = run({ commercialBuildingBaseArea: f });
    const site = r.nonBusinessLandPart?.commercialSite;
    // 나목(PR-A4b 필수)은 시드 shim이 «미달 아님»(1조 원)으로 채운다 — 배율 판정 그대로
    expect(site).toEqual({
      buildingBaseArea: f, allocatedBaseArea: alloc, landArea: 400, multiplier: 4, allowedLandArea: allowed, excessArea: excess, nonBusinessRatio: q, unapprovedBuilding: false, carvedGain: carved,
      stdPriceTest: { buildingStdPrice: 1_000_000_000_000, landStdPrice: 400_000_000, below: false },
    });
    expect(Math.floor(L1000 * q)).toBe(carved); // 손계산
    // 상가: 옮기고 남은 토지 + 건물 — 장특 6%
    expect(r.commercialPart.nblCarvedLandGain).toBe(carved);
    expect(r.commercialPart.landIncomeAmount).toBe(cut(L1000 - carved));
    expect(r.commercialPart.incomeAmount).toBe(cut(L1000 - carved) + BLD_INCOME);
    // 비사업용 파트: 주택 초과분 97,650,000(420㎡ — 주택 배율 판정은 그대로) + 상가 몫, 장특 6%, +10%p
    expect(r.nonBusinessLandPart?.transferGain).toBe(97_650_000 + carved);
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(cut(97_650_000 + carved));
    expect(r.nonBusinessLandPart?.additionalRate).toBe(0.1);
    expect(r.nonBusinessLandPart?.excessArea).toBe(420); // 주택 부수토지 초과 면적(종전)
    // 합산 소득금액은 옮기기 전과 같다(장특률 같음 — 비사업용 ↔ 상가 과세로 옮길 뿐, 절사 지점 차이 ≤ 1원)
    expect(Math.abs(r.total.aggregateIncome - run().total.aggregateIncome)).toBeLessThanOrEqual(1);
    // 세액 = 독립 oracle (1호가 이겨 67,731,320 — 상가 몫을 옮겨도 변하지 않는 칸, 계획서 §4-5 B행 Δ 0)
    const hand = handTax([
      { income: HOUSING_INCOME, addon: 0 },
      { income: r.commercialPart.incomeAmount, addon: 0 },
      { income: cut(97_650_000 + carved), addon: 0.1 },
    ]);
    expect(r.total.transferTax).toBe(hand);
    expect(r.total.transferTax).toBe(67_731_320);
  });

  it("기준면적 이내(F=250 → 100㎡ × 4 = 400㎡ ≥ 상가 토지 400㎡): 판정은 하되 옮길 몫이 없다 — 입력이 없을 때와 같은 값 · 상가 판정 echo 없음", () => {
    const base = run();
    const within = run({ commercialBuildingBaseArea: 250 });
    expect(within.total.transferTax).toBe(base.total.transferTax);
    expect(within.total.aggregateIncome).toBe(base.total.aggregateIncome);
    expect(within.nonBusinessLandPart?.commercialSite).toBeUndefined();
    expect(within.commercialPart.nblCarvedLandGain).toBeUndefined();
    expect(within.warnings.some((w) => w.includes("기준 이내") || w.includes("기준(상가 몫 100㎡"))).toBe(true);
  });

  it("허가·사용승인 미이행 건축물: 상가 부수토지 전부(400㎡ · 양도차익 91,000,000) 비사업용 — 바닥면적을 읽지 않는다 · 세액 71,630,800(2호)", () => {
    const r = run({ commercialUnapprovedBuilding: true });
    const site = r.nonBusinessLandPart?.commercialSite;
    expect(site).toMatchObject({ unapprovedBuilding: true, excessArea: 400, nonBusinessRatio: 1, carvedGain: L1000, allocatedBaseArea: 0 });
    expect(r.commercialPart.landIncomeAmount).toBe(0);
    expect(r.nonBusinessLandPart?.transferGain).toBe(97_650_000 + L1000);
    const hand = handTax([
      { income: HOUSING_INCOME, addon: 0 },
      { income: BLD_INCOME, addon: 0 },
      { income: cut(97_650_000 + L1000), addon: 0.1 },
    ]);
    expect(r.total.transferTax).toBe(hand);
    expect(r.total.transferTax).toBe(71_630_800);
    expect(r.warnings.some((w) => w.includes("허가·사용승인을 받지 않은 건축물의 부속토지"))).toBe(true);
  });
});

// ─── 2000㎡ — 계획서 §4-5 F행(독립 손계산)과 원 단위 일치 ──────────────────────────
describe("2000㎡ · 1동 · 비중과 — 계획서 §4-5 F행", () => {
  const L2000 = 124_857_144;
  it.each([
    [100, 0.8, 99_885_715, 66_973_757],
    [50, 0.9, 112_371_429, 70_846_825],
  ] as const)("F=%i㎡ → q=%f · 옮기는 몫 %i · 세액 %i (계획서 손계산 값)", (f, q, carved, tax) => {
    const r = run({ totalLandArea: 2000, commercialBuildingBaseArea: f });
    expect(Math.floor(L2000 * q)).toBe(carved);
    expect(r.nonBusinessLandPart?.commercialSite?.carvedGain).toBe(carved);
    expect(r.total.transferTax).toBe(tax);
    const hand = handTax([
      { income: 13_626_644, addon: 0 },
      { income: r.commercialPart.incomeAmount, addon: 0 },
      { income: r.nonBusinessLandPart!.incomeAmount, addon: 0.1 },
    ]);
    expect(hand).toBe(tax);
    // 현행(입력 없음) 62,475,379 → 판정 도입 +4,498,378 · +8,371,446 (계획서 §4-5)
    expect(tax - run({ totalLandArea: 2000 }).total.transferTax).toBe(f === 100 ? 4_498_378 : 8_371_446);
  });

  it("다주택 중과 2주택(유예 밖 2026-06-01) · F=100: 주택 +20%p 파트와 비사업용 +10%p 파트가 함께 — 세액 65,027,349", () => {
    const sr = makeMockRatesWithHouseEngine();
    const mh = {
      houses: [makeHouseInfo("selling", { acquisitionDate: D("2021-06-01") }), makeHouseInfo("h2", { acquisitionDate: D("2015-03-01") })],
      sellingHouseId: "selling", presaleRights: [], isOneHousehold: true, isRegulatedArea: true,
    } as NonNullable<MixedUseAssetInput["multiHouse"]>;
    const r = run({ totalLandArea: 2000, multiHouse: mh, commercialBuildingBaseArea: 100 }, D("2026-06-01"), sr);
    expect(r.multiHouseSurcharge?.surchargeType).toBe("multi_house_2");
    expect(r.nonBusinessLandPart?.commercialSite?.carvedGain).toBe(99_885_715);
    const hand = handTax([
      { income: 14_496_429, addon: 0.2 },
      { income: r.commercialPart.incomeAmount, addon: 0 },
      { income: r.nonBusinessLandPart!.incomeAmount, addon: 0.1 },
    ]);
    expect(r.total.transferTax).toBe(hand);
    expect(r.total.transferTax).toBe(65_027_349);
  });
});

describe("주택 배율 초과가 없고 상가 몫만 초과 — 비사업용 파트가 상가 판정만으로 생긴다", () => {
  it("토지 300㎡ · F=50: 주택 초과 0(주택 부수토지 180㎡ ≤ 60×3) · 상가 토지 120㎡ > 0.4×50×4 = 80㎡ → 초과 40㎡(q=1/3) · 옮기는 몫 12,988,889", () => {
    const r = run({ totalLandArea: 300, commercialBuildingBaseArea: 50 });
    expect(r.housingPart.nonBusinessTransferredGain).toBe(0);
    expect(r.nonBusinessLandPart).not.toBeNull();
    expect(r.nonBusinessLandPart?.excessArea).toBe(0);
    expect(r.nonBusinessLandPart?.commercialSite).toMatchObject({ landArea: 120, allowedLandArea: 80, excessArea: 40, carvedGain: 12_988_889 });
    expect(Math.floor(38_966_667 / 3)).toBe(12_988_889); // 상가 토지 양도차익 38,966,667 × q(1/3)
    expect(r.nonBusinessLandPart?.transferGain).toBe(12_988_889);
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(cut(12_988_889));
    // 입력이 없으면 종전 — 비사업용 파트 없음
    expect(run({ totalLandArea: 300 }).nonBusinessLandPart).toBeNull();
  });
});

// ─── 경로·가드 ────────────────────────────────────────────────────────────────
describe("판정 경로·가드", () => {
  it("주거 < 50% 1구(계획서 Q-E): 1동과 같은 경로 — 상가 판정이 선다(F=100 → 옮기는 몫 71,319,231 · 세액은 1호 63,671,606 불변)", () => {
    const o = { buildingUnit: "gu" as const, residentialFloorArea: 60, nonResidentialFloorArea: 140 };
    const r = run({ ...o, commercialBuildingBaseArea: 100 });
    expect(r.nonBusinessLandPart?.commercialSite).toMatchObject({ allocatedBaseArea: 70, landArea: 700, allowedLandArea: 280, excessArea: 420, nonBusinessRatio: 0.6, carvedGain: 71_319_231 });
    expect(r.total.transferTax).toBe(run(o).total.transferTax);
  });

  it("1구(주거 ≥ 50%)·OH-17(비과세 · 주거 > 비주거) 1구는 판정하지 않는다 — 입력이 있어도 없을 때와 같다 (OH-17 1동은 PR-A3에서 판정 — `mixed-use-commercial-site-oh17-dong.anchor.test.ts`)", () => {
    for (const o of [{ buildingUnit: "gu" as const }, { isOneHouseExempt: true, buildingUnit: "gu" as const }]) {
      const withInput = run({ ...o, commercialBuildingBaseArea: 100 });
      const without = run(o);
      expect(withInput.total.transferTax).toBe(without.total.transferTax);
      expect(withInput.nonBusinessLandPart?.commercialSite).toBeUndefined();
      expect(withInput.nonBusinessLandPart?.transferGain).toBe(without.nonBusinessLandPart?.transferGain);
    }
  });

  it("용도지역이 세분되지 않았고(residential) 최소 배율(3배)로도 한도 안이 아니면 계산하지 않고 막는다 — 추정 배율 금지", () => {
    expect(() => run({ zoneType: "residential", commercialBuildingBaseArea: 100 })).toThrow(TaxCalculationError);
    expect(() => run({ zoneType: "residential", commercialBuildingBaseArea: 100 })).toThrow(/용도지역/);
  });
  it("…다만 최소 배율로도 한도 안이면(F=340 → 0.4×340×3 = 408㎡ ≥ 400㎡) 용도지역을 읽지 않는다 — 막지 않는다", () => {
    const r = run({ zoneType: "residential", commercialBuildingBaseArea: 340 });
    expect(r.nonBusinessLandPart?.commercialSite).toBeUndefined();
    expect(r.total.transferTax).toBe(run({ zoneType: "residential" }).total.transferTax);
  });

  it("수용 의제(영 §168의14③3호)가 있으면 판정하지 않는다 — 같은 비사업용 파트 가산율이 갈릴 수 있어(계획서 Q-D) 종전 값 + «확인 필요» 고지", () => {
    const o = {
      landAcquisitionDate: D("2015-06-01"), buildingAcquisitionDate: D("2015-06-01"),
      transferCause: "public_expropriation" as const, appurtenantExcessFacts: { expropriationNoticeDate: D("2019-01-01") },
    };
    const r = run({ ...o, commercialBuildingBaseArea: 100 });
    expect(r.nonBusinessLandPart?.commercialSite).toBeUndefined();
    expect(r.total.transferTax).toBe(run(o).total.transferTax);
    expect(r.warnings.some((w) => w.includes("수용 또는 유예 사유가 있어") && w.includes("확인 필요"))).toBe(true);
  });

  it("위기취득(2009.3.16.~2012.12.31. 토지 취득): 판정은 서되 가산율은 0 — 부칙 제9270호 §14① · 장특 28%(14년)", () => {
    const o = { landAcquisitionDate: D("2010-06-01"), buildingAcquisitionDate: D("2010-06-01") };
    const r = run({ ...o, commercialBuildingBaseArea: 100 });
    expect(r.nonBusinessLandPart?.commercialSite?.carvedGain).toBe(54_600_000);
    expect(r.nonBusinessLandPart?.additionalRate).toBe(0);
    expect(r.nonBusinessLandPart?.surchargeExcludedBy).toBe("crisis_acquisition");
    expect(r.nonBusinessLandPart?.transferGain).toBe(97_650_000 + 54_600_000);
    expect(r.nonBusinessLandPart?.incomeAmount).toBe(152_250_000 - Math.floor(152_250_000 * 0.28));
  });

  it("판정 무영향 바닥면적(시드 shim — 최소 배율로도 한도 안)은 옮길 몫이 없다 — 상가 판정 echo 없음", () => {
    const r = run();
    expect(r.nonBusinessLandPart?.commercialSite).toBeUndefined();
    expect(r.commercialPart.nblCarvedLandGain).toBeUndefined();
  });

  it("고지에 엔진·가드·fallback 같은 내부 용어가 없다 · 해석례 확인 필요를 밝힌다", () => {
    const text = run({ commercialBuildingBaseArea: 100 }).warnings.filter((w) => w.includes("바닥면적 기준")).join("\n");
    expect(text).toContain("확인 필요");
    expect(text).toContain("지방세법 시행령");
    expect(text).not.toMatch(/엔진|가드|fallback/);
  });
});

// ─── 함께 양도 파트 카드 합 = 단건 ────────────────────────────────────────────
describe("함께 양도 파트 카드 합 = 단건 겸용 — 상가 부수토지 판정", () => {
  const companion = (): TransferTaxItemInput =>
    ({
      propertyId: "c1", propertyLabel: "자산 2", propertyType: "housing", transferPrice: PRICE, acquisitionPrice: 0, expenses: 0, transferDate: TD,
      acquisitionDate: D("2021-06-01"), isOneHousehold: false, householdHousingCount: 1, residencePeriodMonths: 0, isRegulatedArea: false,
      wasRegulatedAtAcquisition: false, isUnregistered: false, useEstimatedAcquisition: false, isNonBusinessLand: false, reductions: [],
    }) as TransferTaxItemInput;
  it.each([
    [1000, 50, false], [1000, 100, false], [1000, 200, false], [2000, 100, false], [2000, 50, false], [300, 50, false], [1000, 0, true],
  ] as const)("토지 %i㎡ · 바닥면적 F=%i · 허가 미이행 %s — 과세표준·세액 ±1원", (land, f, unapproved) => {
    const o = { totalLandArea: land, ...(unapproved ? { commercialUnapprovedBuilding: true } : { commercialBuildingBaseArea: f }) };
    const single = run(o);
    expect(single.nonBusinessLandPart?.commercialSite).toBeDefined();
    const cards = buildMixedUsePartCards(companion(), withIdentityHousingBuildingStd(asset(o)), PRICE, TD, rates, "c1", "자산 2");
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, properties: cards, annualBasicDeductionUsed: 0 }, rates);
    expect(Math.abs(agg.taxBase - single.total.taxBase)).toBeLessThanOrEqual(1);
    expect(Math.abs(agg.determinedTax - single.total.transferTax)).toBeLessThanOrEqual(1);
  });
});
