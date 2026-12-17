/**
 * anchor — 겸용주택 상가 부수토지 「지방세법 시행령」 §101①2호 **나목**(건축물 시가표준액이 부속토지 시가표준액의 100분의 2에 미달하면
 * 바닥면적을 넘는 부속토지는 별도합산과세대상이 아니다) — 계획서 `docs/02-design/features/mixed-use-commercial-site-2pct.plan.md` PR-A4a.
 *
 * ── 시료 ── 계획서 §4-6과 같다: 양도 10억 · 주거 150/상가 100㎡ · 정착 100㎡ · 수도권 · 일반주거(§101② 4배) · 1동 · 2021-06-01 → 2024-06-01(장특 6%).
 *   · 양도시 개별공시지가 1,000,000원/㎡ · 상가 부수토지 400㎡(1000㎡) → 상가 부수토지 시가표준액 Lv = 400,000,000(「지방세법」 §4①).
 *   · 미달 ⇔ 50 × 상가 건물 시가표준액 < Lv ⇔ 건물 < 8,000,000. 정확히 8,000,000은 미달이 아니다(«미달» — 계획서 §4-1 경계).
 *   · 미달이면 인정 기준면적 = 상가 몫 바닥면적 × 1(F=100 → 0.4F = 40㎡) → 초과 비율 q = (400 − 40) ÷ 400 = 0.9.
 *   · 세액은 파일 안 독립 oracle(`handTax` — §104⑤ 1호/2호 · 기본공제 «가장 작은 순서»)이 파트 소득금액에서 다시 계산한다.
 *     계획서 §4-6 probe 값(나목 미달 = 바닥면적을 4분의 1로 넣은 현행 엔진)과 원 단위로 일치한다.
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../_helpers/mixed-use-identity-std";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { makeMockRates } from "../_helpers/mock-rates";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import {
  isMixedCommercialZoneRequired,
  judgeMixedCommercialStdPrice,
  mixedCommercialSiteExcessPossibleOnDong,
} from "@/lib/tax-engine/mixed-use-commercial-site-required";
import { judgeAppurtenantLandExcess } from "@/lib/tax-engine/appurtenant-land-excess";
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
const run = (over: Partial<MixedUseAssetInput> = {}) => calc(PRICE, TD, asset(over), rates);
const cut = (n: number, rate = 0.06) => n - Math.floor(n * rate);

const BELOW = 7_999_999; // 50 × 7,999,999 = 399,999,950 < 400,000,000
const EXACT = 8_000_000; // 50 × 8,000,000 = 400,000,000 — 미달 아님

// ─── 독립 oracle (§104⑤ 1호/2호) ──────────────────────────────────────────────
const BRACKETS: [number, number, number][] = [
  [14e6, 0.06, 0], [50e6, 0.15, 1_260_000], [88e6, 0.24, 5_760_000], [150e6, 0.35, 15_440_000],
  [300e6, 0.38, 19_940_000], [500e6, 0.4, 25_940_000], [1000e6, 0.42, 35_940_000], [Infinity, 0.45, 65_940_000],
];
const prog = (x: number) => {
  if (x <= 0) return 0;
  const [, rate, ded] = BRACKETS.find(([lim]) => x <= lim)!;
  return Math.floor(x * rate - ded);
};
type Part = { income: number; addon: number };
function handTax(parts: Part[]): number {
  const total = parts.reduce((s, p) => s + p.income, 0);
  const clause1 = prog(total - 2_500_000);
  const plain = parts.filter((p) => p.addon === 0).reduce((s, p) => s + p.income, 0);
  const groups: Part[] = [...(plain > 0 ? [{ income: plain, addon: 0 }] : []), ...parts.filter((p) => p.addon > 0 && p.income > 0)];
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

// 상가 토지 양도차익·주택·상가 건물 소득금액 — 선행 anchor(`mixed-use-commercial-site-nbl.anchor.test.ts`)가 검증한 시료값
const L1000 = 91_000_000;
const L2000 = 124_857_144;
const BLD_INCOME = 16_544_000;
const HOUSING_INCOME_1000 = 39_339_001;
const HOUSING_EXCESS_GAIN_1000 = 97_650_000; // 주택 부수토지 배율 초과분(420㎡) — 나목과 무관하게 그대로

describe("나목 판정 — 정수 비교·경계", () => {
  it.each([
    [BELOW, true],
    [EXACT, false],
    [8_000_001, false],
  ] as const)("상가 건물 %i원 vs 상가 부수토지 400,000,000원 → 미달 %s", (b, below) => {
    expect(judgeMixedCommercialStdPrice({ commercialBuildingLocalStdPrice: b, transferStandardPrice: { landPricePerSqm: 1_000_000 } }, 400)).toEqual({
      buildingStdPrice: b, landStdPrice: 400_000_000, below,
    });
  });

  it("입력이 없거나 개별공시지가가 양수가 아니면 판정하지 않는다(undefined)", () => {
    expect(judgeMixedCommercialStdPrice({ transferStandardPrice: { landPricePerSqm: 1_000_000 } }, 400)).toBeUndefined();
    expect(judgeMixedCommercialStdPrice({ commercialBuildingLocalStdPrice: BELOW, transferStandardPrice: { landPricePerSqm: 0 } }, 400)).toBeUndefined();
  });

  it("상가 부수토지 시가표준액 = floor(단가 × 면적) — 면적 소수(400.25㎡ × 1,000,001원)", () => {
    const t = judgeMixedCommercialStdPrice({ commercialBuildingLocalStdPrice: 1, transferStandardPrice: { landPricePerSqm: 1_000_001 } }, 400.25);
    expect(t?.landStdPrice).toBe(400_250_400); // 400.25 × 1,000,001 = 400,250,400.25 → 절사
  });

  it("판정 정본 `judgeAppurtenantLandExcess` — `footprintOnly`면 배율 1 · 용도지역을 읽지 않는다 · 단서(허가 미이행)가 우선", () => {
    const r = judgeAppurtenantLandExcess({ landArea: 400, buildingFootprintArea: 40, footprintOnly: true, context: "t" });
    expect(r).toMatchObject({ multiplier: 1, allowedLandArea: 40, nonBusinessArea: 360, nonBusinessRatio: 0.9, isWithinLimit: false });
    const u = judgeAppurtenantLandExcess({ landArea: 400, buildingFootprintArea: 40, footprintOnly: true, unapprovedBuilding: true, context: "t" });
    expect(u).toMatchObject({ multiplier: 0, allowedLandArea: 0, nonBusinessArea: 400 });
  });
});

describe("1000㎡ · 1동 · 비중과 — 나목 미달이면 기준면적이 바닥면적까지", () => {
  it("F=100 · 미달: 상가 몫 40㎡ × 1 = 40㎡ · 초과 360㎡(q=0.9) · 옮기는 몫 81,900,000 · 세액 69,577,840(2호 — 현행 67,731,320에서 +1,846,520)", () => {
    const r = run({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: BELOW });
    const carved = Math.floor(L1000 * 0.9);
    expect(carved).toBe(81_900_000);
    expect(r.nonBusinessLandPart?.commercialSite).toEqual({
      buildingBaseArea: 100, allocatedBaseArea: 40, landArea: 400, multiplier: 1, allowedLandArea: 40, excessArea: 360, nonBusinessRatio: 0.9,
      unapprovedBuilding: false, carvedGain: carved, stdPriceTest: { buildingStdPrice: BELOW, landStdPrice: 400_000_000, below: true },
    });
    expect(r.commercialPart.landIncomeAmount).toBe(cut(L1000 - carved));
    expect(r.nonBusinessLandPart?.transferGain).toBe(HOUSING_EXCESS_GAIN_1000 + carved);
    const hand = handTax([
      { income: HOUSING_INCOME_1000, addon: 0 },
      { income: cut(L1000 - carved) + BLD_INCOME, addon: 0 },
      { income: cut(HOUSING_EXCESS_GAIN_1000 + carved), addon: 0.1 },
    ]);
    expect(r.total.transferTax).toBe(hand);
    expect(r.total.transferTax).toBe(69_577_840);
    expect(r.total.transferTax - run({ commercialBuildingBaseArea: 100 }).total.transferTax).toBe(1_846_520);
  });

  it("정확히 100분의 2(8,000,000원)는 미달이 아니다 — 배율 4 · q=0.6 · 세액은 입력이 없을 때와 같다(67,731,320)", () => {
    const r = run({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: EXACT });
    expect(r.nonBusinessLandPart?.commercialSite).toMatchObject({
      multiplier: 4, allowedLandArea: 160, nonBusinessRatio: 0.6, stdPriceTest: { buildingStdPrice: EXACT, landStdPrice: 400_000_000, below: false },
    });
    expect(r.total.transferTax).toBe(67_731_320);
    expect(r.total.transferTax).toBe(run({ commercialBuildingBaseArea: 100 }).total.transferTax);
  });

  it("F=300 · 미달: 현행은 기준면적 안(120 × 4 = 480 ≥ 400)이지만 나목이면 120㎡까지 — q=0.7 · 세액은 1호라 불변(67,731,320)", () => {
    const within = run({ commercialBuildingBaseArea: 300 });
    expect(within.nonBusinessLandPart?.commercialSite).toBeUndefined();
    const r = run({ commercialBuildingBaseArea: 300, commercialBuildingLocalStdPrice: BELOW });
    expect(r.nonBusinessLandPart?.commercialSite).toMatchObject({ allocatedBaseArea: 120, multiplier: 1, allowedLandArea: 120, excessArea: 280, nonBusinessRatio: 0.7 });
    expect(r.nonBusinessLandPart?.commercialSite?.carvedGain).toBe(Math.floor(L1000 * 0.7));
    expect(r.total.transferTax).toBe(67_731_320);
  });

  it("미달이어도 바닥면적 ≥ 상가 부수토지(F=1000 → 상가 몫 400㎡)면 옮길 몫이 없다 — 고지에 «× 1 = 400㎡ 이내»", () => {
    const r = run({ commercialBuildingBaseArea: 1000, commercialBuildingLocalStdPrice: BELOW });
    expect(r.nonBusinessLandPart?.commercialSite).toBeUndefined();
    expect(r.total.transferTax).toBe(run().total.transferTax);
    expect(r.warnings.some((w) => w.includes("상가 몫 400㎡ × 1 = 400㎡) 이내") && w.includes("나목"))).toBe(true);
  });

  it("미달이면 용도지역(배율)을 읽지 않는다 — 세분 전 `residential`이어도 계산된다(미달 아님이면 막힌다)", () => {
    const below = run({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: BELOW, zoneType: "residential" });
    expect(below.total.transferTax).toBe(run({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: BELOW }).total.transferTax);
    expect(() => run({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: EXACT, zoneType: "residential" })).toThrow(TaxCalculationError);
  });

  it("허가·사용승인 미이행이면 나목을 판정하지 않는다(단서 — 전량) · echo에 비교 결과 없음", () => {
    const r = run({ commercialUnapprovedBuilding: true, commercialBuildingLocalStdPrice: BELOW });
    expect(r.nonBusinessLandPart?.commercialSite).toMatchObject({ unapprovedBuilding: true, excessArea: 400, nonBusinessRatio: 1 });
    expect(r.nonBusinessLandPart?.commercialSite?.stdPriceTest).toBeUndefined();
    expect(r.total.transferTax).toBe(run({ commercialUnapprovedBuilding: true }).total.transferTax);
  });

  it("상가 건물 시가표준액이 있는데 양도시 개별공시지가가 0이면 막는다(비교할 토지 시가표준액이 없다)", () => {
    const a = asset({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: BELOW });
    const zeroLand = { ...a, transferStandardPrice: { ...a.transferStandardPrice, landPricePerSqm: 0 } };
    expect(() => calc(PRICE, TD, zeroLand, rates)).toThrow(/개별공시지가/);
  });
});

describe("2000㎡ · 1동 · 비중과", () => {
  it.each([
    [100, 0.95, 72_783_360, 66_973_757],
    [50, 0.975, 73_751_627, 70_846_825],
    [300, 0.85, 68_910_291, 62_475_378],
  ] as const)("F=%i · 미달(상가 부수토지 800㎡ → Lv 800,000,000): q=%f · 세액 %i (현행 %i)", (f, q, tax, before) => {
    const r = run({ totalLandArea: 2000, commercialBuildingBaseArea: f, commercialBuildingLocalStdPrice: 15_999_999 });
    expect(r.nonBusinessLandPart?.commercialSite?.stdPriceTest).toEqual({ buildingStdPrice: 15_999_999, landStdPrice: 800_000_000, below: true });
    expect(r.nonBusinessLandPart?.commercialSite?.nonBusinessRatio).toBe(q);
    expect(r.nonBusinessLandPart?.commercialSite?.carvedGain).toBe(Math.floor(L2000 * q));
    const hand = handTax([
      { income: 13_626_644, addon: 0 },
      { income: r.commercialPart.incomeAmount, addon: 0 },
      { income: r.nonBusinessLandPart!.incomeAmount, addon: 0.1 },
    ]);
    expect(r.total.transferTax).toBe(hand);
    expect(r.total.transferTax).toBe(tax);
    expect(run({ totalLandArea: 2000, commercialBuildingBaseArea: f }).total.transferTax).toBe(before);
  });
});

describe("OH-17 · 1동 — 나목은 기준면적 초과 비율만 바꾸고, 비사업용은 비과세 한도 초과 비율(E)이 상한(계획서 Q-C ⓐ)", () => {
  it.each([
    [1000, 100, 7_999_999, 0.9, 0.7, 51_686_050, 48_349_990],
    [1000, 300, 7_999_999, 0.7, 0.7, 51_686_050, 36_769_150],
    [2000, 100, 15_999_999, 0.95, 0.85, 63_809_680, 61_345_000],
    [2000, 300, 15_999_999, 0.85, 0.85, 63_809_680, 46_361_831],
  ] as const)("토지 %i㎡ · F=%i · 미달: 기준면적 초과 %f · 적용 %f · 세액 %i (현행 %i)", (land, f, b, siteRatio, applied, tax, before) => {
    const o = { isOneHouseExempt: true, totalLandArea: land, commercialBuildingBaseArea: f };
    const r = run({ ...o, commercialBuildingLocalStdPrice: b });
    expect(r.nonBusinessLandPart?.commercialSite).toMatchObject({ multiplier: 1, nonBusinessRatio: siteRatio, oh17Dong: { appliedRatio: applied } });
    expect(r.nonBusinessLandPart?.commercialSite?.stdPriceTest?.below).toBe(true);
    expect(r.total.transferTax).toBe(tax);
    expect(run(o).total.transferTax).toBe(before);
  });
});

describe("고지·계산 단계", () => {
  const notice = (over: Partial<MixedUseAssetInput>) => run(over).warnings.filter((w) => w.includes("바닥면적 기준")).join("\n");
  it("상가 부수토지 ≤ 상가 몫 바닥면적이면 나목 문장 없음(결과를 바꿀 수 없다) · 미달 → 비교 금액·«미달해» · 미달 아님 → «해당하지 않습니다» — 비교 대상은 확인 필요", () => {
    const within = notice({ commercialBuildingBaseArea: 1000 });
    expect(within).toContain("이내라 사업용으로 보았습니다");
    expect(within).not.toContain("100분의 2");
    const below = notice({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: BELOW });
    expect(below).toContain("상가 건물 시가표준액(7,999,999원)이 상가 부수토지 시가표준액(양도시 개별공시지가 × 면적 = 400,000,000원");
    expect(below).toContain("미달해 바닥면적을 넘는 상가 부수토지는 별도합산과세대상이 아닌 것으로 보았습니다");
    expect(below).toContain("배율을 곱하지 않음");
    expect(below).toContain("시가표준액끼리 비교한 방식은 해석례를 확인하지 못했습니다(확인 필요)");
    expect(below).not.toContain("판정하지 않았습니다");
    const exact = notice({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: EXACT });
    expect(exact).toContain("이상이라 같은 호 나목(100분의 2 미달)에 해당하지 않습니다");
    expect(exact).toContain("용도지역별 적용배율 4배");
    for (const t of [below, exact]) expect(t).not.toMatch(/엔진|가드|fallback|÷/);
  });

  it("계산 단계에 비교 행과 «배율 없이 상가 몫 바닥면적까지» 행이 선다", () => {
    const r = run({ commercialBuildingBaseArea: 100, commercialBuildingLocalStdPrice: BELOW });
    const labels = r.steps.flatMap((s) => (s.values ?? []).map((v) => `${v.label}=${v.value}`)).join("\n");
    expect(labels).toContain("상가 건물 시가표준액 7,999,999원 · 상가 부수토지 시가표준액(양도시 개별공시지가 × 면적) 400,000,000원의 100분의 2와 비교 (상가 부분끼리 비교 — 확인 필요)=미달");
    expect(labels).toContain("시가표준액 100분의 2 미달 — 배율 없이 상가 몫 바닥면적까지 = 인정 기준면적=40.00 ㎡");
  });
});

describe("필수·노출 술어 — 나목 미달이면 배율 1로 본다", () => {
  const src = (over: Partial<MixedUseAssetInput>) => asset({ commercialBuildingBaseArea: 400, ...over });
  it("용도지역: 미달이면 묻지 않는다(배율을 읽지 않음) · 미달 아님이면 묻는다 · 미입력이면 시가표준액이 먼저(PR-A4b)", () => {
    const base = { commercialBuildingBaseArea: 100, zoneType: "residential" as const };
    expect(isMixedCommercialZoneRequired(asset(base))).toBe(false);
    expect(isMixedCommercialZoneRequired(asset({ ...base, commercialBuildingLocalStdPrice: EXACT }))).toBe(true);
    expect(isMixedCommercialZoneRequired(asset({ ...base, commercialBuildingLocalStdPrice: BELOW }))).toBe(false);
  });
  it("1동 해석 초과 가능(「건물의 구분」 질문): F=400(상가 몫 160㎡ × 3 = 480 ≥ 400) — 종전 거짓 · 미달이면 160 < 400 이라 참", () => {
    expect(mixedCommercialSiteExcessPossibleOnDong(src({}))).toBe(false);
    expect(mixedCommercialSiteExcessPossibleOnDong(src({ commercialBuildingLocalStdPrice: EXACT }))).toBe(false);
    expect(mixedCommercialSiteExcessPossibleOnDong(src({ commercialBuildingLocalStdPrice: BELOW }))).toBe(true);
  });
});

// ─── 함께 양도 파트 카드 합 = 단건 ────────────────────────────────────────────
describe("함께 양도 파트 카드 합 = 단건 겸용 — 나목 미달", () => {
  // OH-17이면 동반 카드도 1세대 1주택 비과세 요건(1세대 · 거주 36개월)을 갖춘다 — `mixed-use-commercial-site-oh17-dong.anchor.test.ts`와 같은 모양.
  const companion = (oh17: boolean): TransferTaxItemInput =>
    ({
      propertyId: "c1", propertyLabel: "자산 2", propertyType: "housing", transferPrice: PRICE, acquisitionPrice: 0, expenses: 0, transferDate: TD,
      acquisitionDate: D("2021-06-01"), isOneHousehold: oh17, householdHousingCount: 1, residencePeriodMonths: oh17 ? 36 : 0, isRegulatedArea: false,
      wasRegulatedAtAcquisition: false, isUnregistered: false, useEstimatedAcquisition: false, isNonBusinessLand: false, reductions: [],
    }) as TransferTaxItemInput;
  it.each([
    [1000, 100, BELOW, false], [1000, 300, BELOW, false], [2000, 100, 15_999_999, false], [1000, 100, BELOW, true], [2000, 300, 15_999_999, true],
  ] as const)("토지 %i㎡ · F=%i · 건물 %i원 · OH-17 %s — 과세표준·세액 ±1원", (land, f, b, oh17) => {
    const o = { totalLandArea: land, commercialBuildingBaseArea: f, commercialBuildingLocalStdPrice: b, ...(oh17 ? { isOneHouseExempt: true } : {}) };
    const single = run(o);
    expect(single.nonBusinessLandPart?.commercialSite?.stdPriceTest?.below).toBe(true);
    const cards = buildMixedUsePartCards(companion(oh17), withIdentityHousingBuildingStd(asset(o)), PRICE, TD, rates, "c1", "자산 2");
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, properties: cards, annualBasicDeductionUsed: 0 }, rates);
    const nblCard = cards.find((c) => c.propertyId.startsWith("mu-nbl#"))!;
    expect(nblCard.transferPrice - nblCard.acquisitionPrice - nblCard.expenses).toBe(single.nonBusinessLandPart!.transferGain);
    expect(Math.abs(agg.taxBase - single.total.taxBase)).toBeLessThanOrEqual(1);
    expect(Math.abs(agg.determinedTax - single.total.transferTax)).toBeLessThanOrEqual(1);
  });
});
