/**
 * 2027 귀속부터의 1세대 1주택 세액공제 anchor — 법률 제22153호 §9⑤⑧⑨⑪.
 *
 * 세액 기대값(T-n)은 docs/00-pm/comprehensive-2027-amendment.plan.md §7.1의 손계산. 재산세 비율 60%, 공정시장가액비율 70%.
 * 거주·보유 공제율 기대값은 법 §9⑧·⑨2호의 표를 그대로 옮겼다.
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { applyOneHouseDeductionFrom2027 } from "@/lib/tax-engine/comprehensive-tax-helpers";
import { oneHouseCreditAmountCap, resolvePeriodCredit } from "@/lib/tax-engine/comprehensive-period-credit";
import type { ComprehensiveProperty, ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
const d = (s: string) => new Date(s);
/** 2027.6.1. 현재 만 70세 */
const AGE_70 = d("1957-03-01");
const run = (year: number, eok: number, over: Partial<ComprehensiveTaxInput> = {}, house: Partial<ComprehensiveProperty> = {}) =>
  calculateComprehensiveTax({
    assessmentYear: year,
    isOneHouseOwner: true,
    birthDate: AGE_70,
    properties: [{ propertyId: "a", assessedValue: eok * EOK, residenceStatus: "resident", ...house }],
    ...over,
  });

describe("기간 공제율 (§9⑧ 표 · ⑨2호 표)", () => {
  const rate = (assessmentYear: number, residenceYears?: number, holdingYears?: number) => {
    const p = resolvePeriodCredit({ assessmentYear, residenceYears, holdingYears });
    return [p.rate, p.basis];
  };
  it.each([
    [4, 0], [5, 0.2], [9, 0.2], [10, 0.4], [14, 0.4], [15, 0.5], [40, 0.5],
  ])("거주 %i년 → %d (2027·2028 같음)", (years, expected) => {
    expect(rate(2027, years, 0)[0]).toBe(expected);
    expect(rate(2028, years, 50)[0]).toBe(expected);
  });
  it.each([
    [4, 0], [5, 0.1], [9, 0.1], [10, 0.2], [14, 0.2], [15, 0.25],
  ])("거주 없이 보유 %i년 → 2027년 %d, 2028년 0", (years, expected) => {
    expect(rate(2027, 0, years)[0]).toBe(expected);
    expect(rate(2028, 0, years)[0]).toBe(0);
  });
  it("2027년은 높은 쪽 — 거주 5년(20%) < 보유 15년(25%), 거주 10년(40%) > 보유 15년", () => {
    expect(rate(2027, 5, 15)).toEqual([0.25, "holding"]);
    expect(rate(2027, 10, 15)).toEqual([0.4, "residence"]);
    expect(rate(2027, 5, 10)).toEqual([0.2, "residence"]); // 같으면 거주기간
    expect(rate(2028, 5, 15)).toEqual([0.2, "residence"]);
  });
  it("금액 한도 — 2026 없음 · 2027 800만 · 2028부터 600만", () => {
    expect([2026, 2027, 2028, 2031].map(oneHouseCreditAmountCap)).toEqual([undefined, 8_000_000, 6_000_000, 6_000_000]);
  });
});

describe("세액 (농어촌특별세 포함)", () => {
  const acquisitionDate = d("2017-03-01"); // 2027·2028 모두 보유 10년 이상
  it("T-1 30억·70세·10년 거주: 1,841,280 / 2,006,400", () => {
    const over = { acquisitionDate, oneHouseResidenceYears: 10 };
    expect(run(2027, 30, over).totalHousingTax).toBe(1_841_280);
    expect(run(2028, 30, over).totalHousingTax).toBe(2_006_400);
  });
  it("T-2 30억·비거주·10년 보유: 4,452,480 / 6,894,720", () => {
    const over = { acquisitionDate, oneHouseResidenceYears: 0 };
    const y27 = run(2027, 30, over, { residenceStatus: "non_resident" });
    expect(y27.totalHousingTax).toBe(4_452_480);
    expect(y27.oneHouseDeduction?.period?.basis).toBe("holding");
    expect(run(2028, 30, over, { residenceStatus: "non_resident" }).totalHousingTax).toBe(6_894_720);
  });
  it("T-3 50억·70세·10년 거주: 한도 적용 20,702,400 / 31,142,400", () => {
    const over = { acquisitionDate, oneHouseResidenceYears: 10 };
    const y27 = run(2027, 50, over);
    expect(y27.totalHousingTax).toBe(20_702_400);
    expect(y27.oneHouseDeduction).toMatchObject({ deductionAmount: 8_000_000, amountCap: 8_000_000 });
    // 공제 전 세액 = 20,702,400 ÷ 1.2 + 8,000,000 = 25,252,000 → 80% = 20,201,600
    expect(y27.oneHouseDeduction?.amountBeforeCap).toBe(20_201_600);
    const y28 = run(2028, 50, over);
    expect(y28.totalHousingTax).toBe(31_142_400);
    expect(y28.oneHouseDeduction?.deductionAmount).toBe(6_000_000);
  });
  it("한도에 걸려도 고령자·기간 몫의 합은 공제액과 같다", () => {
    const o = run(2027, 50, { acquisitionDate, oneHouseResidenceYears: 10 }).oneHouseDeduction!;
    expect(o.seniorAmount + o.longTermAmount).toBe(8_000_000);
    expect(o.seniorAmount).toBe(4_000_000); // 40% : 40%
  });
});

describe("공제 계산 순서와 요건", () => {
  const credit = (tax: number, facts: { birthDate?: Date; acquisitionDate?: Date; residenceYears?: number }, ap?: [number, number], year = 2027) =>
    applyOneHouseDeductionFrom2027(tax, { assessmentYear: year, ...facts }, d(`${year}-06-01`), ap && { mainHouseAssessedValue: ap[0], totalAssessedValue: ap[1] });
  it("안분을 먼저 하고 한도를 건다 — 2,000만 × 80% × 3/4 = 1,200만 → 800만 (한도 먼저면 600만)", () => {
    const o = credit(20_000_000, { birthDate: AGE_70, residenceYears: 10 }, [3, 4]);
    expect(o.amountBeforeCap).toBe(12_000_000);
    expect(o.deductionAmount).toBe(8_000_000);
  });
  it("공제율 합계 80% 한도는 그대로 — 70세 + 거주 15년 = 90% → 80%", () => {
    const o = credit(1_000_000, { birthDate: AGE_70, residenceYears: 15 });
    expect(o.deductionAmount).toBe(800_000);
    expect(o.isMaxCapApplied).toBe(true);
  });
  it("한도와 같은 금액은 그대로 공제한다 — 1,000만 × 80% = 800만", () => {
    expect(credit(10_000_000, { birthDate: AGE_70, residenceYears: 10 }).deductionAmount).toBe(8_000_000);
    expect(credit(10_000_002, { birthDate: AGE_70, residenceYears: 10 })).toMatchObject({ amountBeforeCap: 8_000_001, deductionAmount: 8_000_000 });
  });
  it("취득일이 없어도 고령자·거주기간 공제는 계산한다", () => {
    expect(credit(1_000_000, { birthDate: AGE_70 }).deductionAmount).toBe(400_000);
    expect(credit(1_000_000, { residenceYears: 10 }).deductionAmount).toBe(400_000);
  });
  it("보유 만 5년은 과세기준일 당일 충족 — 2022-06-01 취득 10%, 06-02 취득 0", () => {
    expect(credit(1_000_000, { acquisitionDate: d("2022-06-01") }).deductionAmount).toBe(100_000);
    expect(credit(1_000_000, { acquisitionDate: d("2022-06-02") }).deductionAmount).toBe(0);
  });
});

describe("현재 거주와 거주기간은 다른 사실", () => {
  it("비거주(공제 12억)여도 과거 10년 거주면 40%", () => {
    const r = run(2027, 30, { oneHouseResidenceYears: 10 }, { residenceStatus: "non_resident" });
    expect(r.basicDeduction).toBe(12 * EOK);
    expect(r.oneHouseDeduction?.period).toMatchObject({ basis: "residence", rate: 0.4 });
    expect(r.warnings.join()).toContain("현재 거주하지 않아도");
  });
});

describe("고지", () => {
  const w = (over: Partial<ComprehensiveTaxInput>) => run(2027, 30, over).warnings.join("\n");
  it("기간 공제가 있으면 신청 기간, 고령자 공제만이면 없음", () => {
    expect(w({ oneHouseResidenceYears: 10 })).toContain("9월 16일~30일");
    expect(w({ oneHouseResidenceYears: 0 })).not.toContain("9월 16일~30일");
  });
  it("미입력이면 알리고, 15년 이상이면 부득이한 기간 고지를 뺀다", () => {
    expect(w({})).toContain("거주한 기간을 입력하지 않아");
    expect(w({ oneHouseResidenceYears: 10 })).toContain("합산 4년까지");
    expect(w({ oneHouseResidenceYears: 15 })).not.toContain("합산 4년까지");
  });
});

describe("2026 이전은 그대로", () => {
  it("거주기간을 무시하고 보유기간 20·40·50%, 금액 한도 없음", () => {
    const base = { acquisitionDate: d("2016-03-01"), birthDate: d("1956-03-01") };
    const a = run(2026, 50, base);
    expect(run(2026, 50, { ...base, oneHouseResidenceYears: 0 })).toEqual(a);
    expect(a.oneHouseDeduction).toMatchObject({ longTermRate: 0.4, combinedRate: 0.8 });
    expect(a.oneHouseDeduction).not.toHaveProperty("amountCap");
    expect(a.oneHouseDeduction!.deductionAmount).toBeGreaterThan(8_000_000);
  });
});
