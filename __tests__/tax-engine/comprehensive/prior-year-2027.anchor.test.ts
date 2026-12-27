/**
 * 2028 귀속부터의 직전연도 상당액 anchor — 직전연도(2027~)의 법을 적용한다(종합부동산세법 시행령 §5②2호).
 *
 * 기대값은 엔진과 따로 짠 스크립트로 계산했다(계획서 §7.1과 같은 규칙 — 재산세 비율 60%, 공정시장가액비율 70%).
 * 상한 후 세액 = 직전연도 (재산세 + 종부세) × 150% − 당해 재산세, 여기에 농어촌특별세 20%.
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { calcPreviousYearEquivalent } from "@/lib/tax-engine/comprehensive-prior-year";
import type { ComprehensiveProperty, ComprehensiveTaxInput, PreviousYearAutoInput } from "@/lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
const birthDate = new Date("1955-03-01"); // 2026.6.1. 이후 계속 만 70세 이상(고령자 40%) — 손계산의 전제
const acquisitionDate = new Date("2016-03-01"); // 2027.6.1. 보유 만 11년
const prior = (eok: number[], over: Partial<PreviousYearAutoInput> = {}): PreviousYearAutoInput => ({
  assessedValue: eok.reduce((a, b) => a + b, 0) * EOK,
  priorHouseValues: eok.map((v) => v * EOK),
  isOneHouseOwner: false,
  birthDate,
  acquisitionDate,
  ...over,
});
const house = (id: string, eok: number, over: Partial<ComprehensiveProperty> = {}): ComprehensiveProperty => ({
  propertyId: id,
  assessedValue: eok * EOK,
  residenceStatus: "resident",
  ...over,
});
const run = (over: Partial<ComprehensiveTaxInput> & Pick<ComprehensiveTaxInput, "properties" | "previousYearAuto">) =>
  calculateComprehensiveTax({ assessmentYear: 2028, isOneHouseOwner: false, ...over });
const oneHouse = (year: number, eok: number, previousYearAuto: PreviousYearAutoInput, over: Partial<ComprehensiveTaxInput> = {}) =>
  run({
    assessmentYear: year,
    isOneHouseOwner: true,
    birthDate,
    acquisitionDate,
    oneHouseResidenceYears: 10,
    properties: [house("a", eok)],
    previousYearAuto,
    ...over,
  });

describe("1세대 1주택", () => {
  it("T-4 50억·70세·10년 거주: 2027년 8,454,960(직전 2026년 법 12,277,200) / 2028년 상한 미도달 31,142,400", () => {
    const y27 = oneHouse(2027, 50, prior([50], { isOneHouseOwner: true }));
    expect(y27.previousYearEquivalent?.total).toBe(12_277_200);
    expect(y27.totalHousingTax).toBe(8_454_960);
    const y28 = oneHouse(2028, 50, prior([50], { isOneHouseOwner: true, priorHouseResident: [true], residenceYears: 10 }));
    // 직전 2027년: 재산세 11,370,000 + 종부세 17,252,000(공제 한도 800만원)
    expect(y28.previousYearEquivalent?.total).toBe(28_622_000);
    expect(y28.previousYearEquivalent?.detail.oneHouseDeduction).toMatchObject({ deductionAmount: 8_000_000, amountBeforeCap: 20_201_600 });
    expect(y28.taxCap?.isApplied).toBe(false);
    expect(y28.totalHousingTax).toBe(31_142_400);
  });
  it("직전 30억 거주·거주 10년(공제 14억·80%) → 50억: 943,920", () => {
    const r = oneHouse(2028, 50, prior([30], { isOneHouseOwner: true, priorHouseResident: [true], residenceYears: 10 }));
    expect(r.previousYearEquivalent).toMatchObject({ propertyTaxEquiv: 6_570_000, comprehensiveTaxEquiv: 1_534_400 });
    expect(r.previousYearEquivalent?.detail.basicDeduction).toBe(14 * EOK);
    expect(r.totalHousingTax).toBe(943_920);
  });
  it("직전 30억 비거주·거주 0년·보유 11년(공제 12억·보유 20%+고령 40%) → 50억: 4,860,720", () => {
    const r = oneHouse(2028, 50, prior([30], { isOneHouseOwner: true, priorHouseResident: [false], residenceYears: 0 }), {
      oneHouseResidenceYears: 0,
      properties: [house("a", 50, { residenceStatus: "non_resident" })],
    });
    expect(r.previousYearEquivalent?.comprehensiveTaxEquiv).toBe(3_710_400);
    expect(r.previousYearEquivalent?.detail.oneHouseDeduction?.period?.basis).toBe("holding");
    expect(r.totalHousingTax).toBe(4_860_720);
  });
  it("직전 14억 비거주는 납세의무 기준 이하라 종부세 상당액 0 — 100만원만 넘어도 과세", () => {
    const calc = (won: number) =>
      calcPreviousYearEquivalent(
        { assessedValue: won, isOneHouseOwner: true, priorHouseResident: [false], residenceYears: 0 },
        2028,
      );
    expect(calc(14 * EOK)).toMatchObject({ propertyTaxEquiv: 2_730_000, comprehensiveTaxEquiv: 0, detail: { taxBase: 0 } });
    expect(calc(14 * EOK + 1_000_000).comprehensiveTaxEquiv).toBe(365_820); // T-5 438,984 ÷ 1.2
  });
  it("2029년 귀속은 직전 2028년 법(한도 600만원·거주기간만) — 50억 → 90억: 42,015,600", () => {
    const r = oneHouse(2029, 90, prior([50], { isOneHouseOwner: true, priorHouseResident: [true], residenceYears: 10 }), { oneHouseResidenceYears: 11 });
    expect(r.previousYearEquivalent?.total).toBe(37_322_000);
    expect(r.previousYearEquivalent?.detail.oneHouseDeduction?.deductionAmount).toBe(6_000_000);
    expect(r.totalHousingTax).toBe(42_015_600);
  });
});

describe("다주택·부부 각자 납부", () => {
  const two = (priorHouseResident: boolean[]) =>
    run({
      properties: [house("a", 20), house("b", 20, { residenceStatus: "non_resident" })],
      previousYearAuto: prior([10, 10], { priorHouseResident }),
    });
  it("직전 10억+10억: 한 채 거주(공제 6.5억) 7,451,364 / 비거주(공제 4억) 10,904,581", () => {
    expect(two([true, false]).previousYearEquivalent?.detail.basicDeduction).toBe(6.5 * EOK);
    expect(two([true, false]).totalHousingTax).toBe(7_451_364);
    expect(two([false, false]).totalHousingTax).toBe(10_904_581);
  });
  it("부부 각자 납부 24억·50% 비거주(공제 6억) → 40억: 1,378,584", () => {
    const r = run({
      isSpouseJointSeparate: true,
      properties: [house("a", 40, { residenceStatus: "non_resident", ownershipRatio: 0.5 })],
      previousYearAuto: prior([24], { priorHouseResident: [false], priorHouseOwnershipRatios: [0.5] }),
    });
    expect(r.previousYearEquivalent?.comprehensiveTaxEquiv).toBe(1_190_880);
    expect(r.totalHousingTax).toBe(1_378_584);
  });
  it("합산배제된 주택의 거주 답은 함께 빠진다 — 남은 주택과 순서가 어긋나지 않는다", () => {
    const r = run({
      properties: [
        house("x", 3, { residenceStatus: undefined, exclusionType: "dormitory", area: 80, location: "non_metro", otherInfo: { section4Facts: { dorm: true } } }),
        house("a", 20),
        house("b", 20, { residenceStatus: "non_resident" }),
      ],
      previousYearAuto: prior([3, 10, 20], { priorHouseResident: [false, true, false] }),
    });
    expect(r.aggregationExclusion.excludedCount).toBe(1);
    // 4억 + 5억 × 10억 ÷ 30억 (원 미만 버림) — 순서가 밀리면 20억 ÷ 30억이 된다
    expect(r.previousYearEquivalent?.detail.basicDeduction).toBe(566_666_666);
  });
});

describe("1세대 1주택 의제의 직전연도", () => {
  const opts = (types: (string | undefined)[]) => ({ section8para4Types: types });
  const base: PreviousYearAutoInput = { assessedValue: 15 * EOK, priorHouseValues: [12 * EOK, 3 * EOK], isOneHouseOwner: true, priorSection8Para4Value: 3 * EOK, residenceYears: 0 };
  it("의제는 기준 9억, 부부 특례는 기준 없음", () => {
    const d = (o: object) => calcPreviousYearEquivalent({ ...base, priorHouseResident: [true, false] }, 2028, o).detail.housingDeduction2027;
    expect(d(opts([undefined, "inherited_house"]))).toMatchObject({ threshold: 9 * EOK, amount: 14 * EOK });
    expect(d({ ...opts([undefined, "inherited_house"]), isJointSpecial: true })?.threshold).toBeNull();
  });
  it("특례주택 거주는 일시적 2주택의 신규주택만 거주로 본다", () => {
    const amount = (type: string) => calcPreviousYearEquivalent({ ...base, priorHouseResident: [false, true] }, 2028, opts([undefined, type])).detail.basicDeduction;
    expect(amount("temporary_two_house")).toBe(14 * EOK);
    expect(amount("inherited_house")).toBe(12 * EOK);
  });
});

describe("2027 귀속까지는 그대로", () => {
  it("직전연도 2026 이전은 거주 입력을 무시한다", () => {
    const a = calcPreviousYearEquivalent(prior([30], { isOneHouseOwner: true }), 2027);
    expect(calcPreviousYearEquivalent(prior([30], { isOneHouseOwner: true, priorHouseResident: [true], residenceYears: 0 }), 2027)).toEqual(a);
    expect(a.detail).not.toHaveProperty("housingDeduction2027");
    expect(a.detail).not.toHaveProperty("oneHouseDeduction");
  });
});
