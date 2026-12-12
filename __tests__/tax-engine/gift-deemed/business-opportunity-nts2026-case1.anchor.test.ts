/**
 * 국세청 「2026년 일감몰아주기·일감떼어주기 증여세 신고안내」 제2편 제3장 [사례 1] ㈜정동진 — 수증자 김일감(직접 40% + 간접 4% = 44%).
 * 개시사업연도 2025.1.1.~12.31.(증여일 2025.12.31.) · 정산사업연도 2027 · 배당소득 205,650,000 · 배당가능이익 2,000,000,000.
 *
 * 배당 공제: 책자는 「증여의제이익 ÷ (배당가능이익 × 보유비율)」이 1 이상이면 1로 본다(부표3 ㉖ 해설) — 영 §34의4⑤⑥ 문언에는
 * 없는 한도이나 사용자 결정(2026-12-11)으로 따른다. 책자 ㉕는 직접 40%를 쓰지만 엔진은 조문 「주식보유비율」대로 44%를 쓴다 — 이 사례는
 * 한도가 걸려 결과가 같다.
 * 끝수: 매출액 비율 안분(B)에서 책자는 1년차 이익을 반올림(2,835,714,286)하고 3년차는 절사(3,295,769,230)한다 — 엔진은 모두 절사해
 * ㉑가 3원(2,723,142,855 vs 858), 정산 ㉛이 1원(746 vs 747) 다르다. 책자 신고서 ㉓도 2,930,252,746으로 부표 ㉜(747)와 다르다.
 */
import { describe, expect, it } from "vitest";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import type { BusinessOpportunityInput, BusinessOpportunityYear } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

const pct = (p: number) => ({ numer: p, denom: 100 });

const COMMON = {
  fiscalYearEndDate: "2025-12-31",
  fiscalYearMonths: 12,
  corpTaxComputed: 350_000_000,
  corpTaxCredits: 10_000_000,
  corpIncome: 2_200_000_000,
  doneeRatio: pct(44),
  groupRatio: pct(78),
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  dividendIncome: 205_650_000,
  distributableProfit: 2_000_000_000,
} satisfies Partial<BusinessOpportunityInput>;

const A: BusinessOpportunityInput = { ...COMMON, profitMode: "division", divisionProfit: 2_850_000_000 };
const B: BusinessOpportunityInput = {
  ...COMMON,
  profitMode: "sales_ratio",
  totalOperatingProfit: 3_970_000_000,
  divisionSales: 10_000_000_000,
  totalSales: 14_000_000_000,
};

const YEARS_A: BusinessOpportunityYear[] = [
  { fiscalYearEndDate: "2026-12-31", months: 12, divisionProfit: 3_370_000_000, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000 },
  { fiscalYearEndDate: "2027-12-31", months: 12, divisionProfit: 2_600_000_000, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000 },
];
const YEARS_B: BusinessOpportunityYear[] = [
  { fiscalYearEndDate: "2026-12-31", months: 12, totalOperatingProfit: 4_820_000_000, divisionSales: 11_000_000_000, totalSales: 16_000_000_000, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000 },
  { fiscalYearEndDate: "2027-12-31", months: 12, totalOperatingProfit: 4_510_000_000, divisionSales: 9_500_000_000, totalSales: 13_000_000_000, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000 },
];

function settle(input: BusinessOpportunityInput, years: BusinessOpportunityYear[], initialDeemedValue: number, initialTaxPaid: number) {
  return calcBusinessOpportunityGift({
    ...input,
    settlement: { provisionDate: "2025-01-01", years, dividendIncome: 205_650_000, initialDeemedValue, initialTaxPaid, filedOnTime: true },
  });
}

describe("국세청 2026 신고안내 사례 1 — 부문별 실제이익을 계산할 수 있는 경우", () => {
  it("개시사업연도: ㉑ 2,742,000,000 − ㉖ 205,650,000 = ㉗ 2,536,350,000", () => {
    const r = calcBusinessOpportunityGift(A);
    const d = r.businessOpportunityDetail!;
    expect(d.corpTaxEquivalent).toBe(340_000_000);
    expect(d.preDividendValue).toBe(2_742_000_000);
    expect(d.dividendDeduction).toBe(205_650_000);
    expect(d.dividendRatioCapped).toBe(true);
    expect(r.deemedGiftValue).toBe(2_536_350_000);
  });

  it("정산: ㉘ 8,820,000,000 × 44% − ㉚ 1,020,000,000 = ㉛ 2,860,800,000 → ㉜ 2,655,150,000 · 추가 납부 46,094,400", () => {
    const s = settle(A, YEARS_A, 2_536_350_000, 828_903_800).businessOpportunityDetail!.settlement!;
    expect(s.profitTotal).toBe(8_820_000_000);
    expect(s.corpTaxEquivalentTotal).toBe(1_020_000_000);
    expect(s.preDividendValue).toBe(2_860_800_000);
    expect(s.dividendDeduction).toBe(205_650_000);
    expect(s.settlementValue).toBe(2_655_150_000);
    expect(s.computedTax).toBe(902_060_000);
    expect(s.additionalTax).toBe(46_094_400);
    expect(s.refundTax).toBe(0);
    expect(s.settlementDeadline).toBe("2028-06-30");
  });
});

describe("국세청 2026 신고안내 사례 1 — 부문별 실제이익을 계산할 수 없는 경우(매출액 비율 안분)", () => {
  it("개시사업연도: 이익 2,835,714,285(책자 반올림 286) → ㉗ 2,517,492,855(책자 858)", () => {
    const r = calcBusinessOpportunityGift(B);
    const d = r.businessOpportunityDetail!;
    expect(d.profit).toBe(2_835_714_285);
    expect(d.preDividendValue).toBe(2_723_142_855);
    expect(d.dividendDeduction).toBe(205_650_000);
    expect(r.deemedGiftValue).toBe(2_517_492_855);
  });

  it("정산: ㉜ 2,930,252,746(책자 신고서 ㉓와 같음) · 산출세액 1,012,101,098 · 추가 납부 160,150,837", () => {
    const s = settle(B, YEARS_B, 2_517_492_858, 821_587_229).businessOpportunityDetail!.settlement!;
    expect(s.years.map((y) => y.profit)).toEqual([2_835_714_285, 3_313_750_000, 3_295_769_230]);
    expect(s.settlementValue).toBe(2_930_252_746);
    expect(s.computedTax).toBe(1_012_101_098);
    expect(s.additionalTax).toBe(160_150_837);
  });
});

/**
 * 손익 명세(부표4·부표3 ⑥⑦·⑬⑭)로 넣어도 같은 사례 — 책자 「3. 재무제표 요약」·「4. 부문별 이익」·「5. 세무조정」 원자료.
 * 직접 입력한 세무조정 후 이익(위 A·B)과 결과가 원 단위로 같아야 한다.
 */
const st = (
  totalSales: number, totalCostOfSales: number, totalSga: number,
  divisionSales: number, divisionCostOfSales: number | undefined, divisionSga: number | undefined,
  adjustmentPlus: number, adjustmentMinus: number,
) => ({ totalSales, totalCostOfSales, totalSga, divisionSales, adjustmentPlus, adjustmentMinus, ...(divisionCostOfSales !== undefined && { divisionCostOfSales, divisionSga }) });
const M = 1_000_000;
const A_ST: BusinessOpportunityInput = { ...COMMON, profitMode: "division", statement: st(14_000 * M, 9_000 * M, 1_000 * M, 10_000 * M, 6_400 * M, 720 * M, 42 * M, 72 * M) };
const YEARS_A_ST: BusinessOpportunityYear[] = [
  { ...YEARS_A[0], divisionProfit: undefined, statement: st(16_000 * M, 10_000 * M, 1_200 * M, 11_000 * M, 6_500 * M, 1_150 * M, 69 * M, 49 * M) },
  { ...YEARS_A[1], divisionProfit: undefined, statement: st(13_000 * M, 7_500 * M, 1_050 * M, 9_500 * M, 5_950 * M, 1_010 * M, 84 * M, 24 * M) },
];
const B_ST: BusinessOpportunityInput = { ...COMMON, profitMode: "sales_ratio", statement: st(14_000 * M, 9_000 * M, 1_000 * M, 10_000 * M, undefined, undefined, 42 * M, 72 * M) };
const YEARS_B_ST: BusinessOpportunityYear[] = [
  { fiscalYearEndDate: "2026-12-31", months: 12, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000, statement: st(16_000 * M, 10_000 * M, 1_200 * M, 11_000 * M, undefined, undefined, 69 * M, 49 * M) },
  { fiscalYearEndDate: "2027-12-31", months: 12, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000, statement: st(13_000 * M, 7_500 * M, 1_050 * M, 9_500 * M, undefined, undefined, 84 * M, 24 * M) },
];

describe("국세청 2026 신고안내 사례 1 — 손익 명세 입력(부표4 원자료)", () => {
  it("부문(나-1): ⑬ 2,880,000,000 + 42,000,000 − 72,000,000 = ⑮ 2,850,000,000 → 당초 ㉗ 2,536,350,000 · 정산 ㉜ 2,655,150,000 · 추가 납부 46,094,400", () => {
    expect(calcBusinessOpportunityGift(A_ST).deemedGiftValue).toBe(2_536_350_000);
    const d = calcBusinessOpportunityGift(A_ST).businessOpportunityDetail!;
    expect(d.profit).toBe(2_850_000_000);
    expect(d.form?.years[0].statement?.divisionCostOfSales).toBe(6_400 * M);
    const s = settle(A_ST, YEARS_A_ST, 2_536_350_000, 828_903_800).businessOpportunityDetail!.settlement!;
    expect(s.profitTotal).toBe(8_820_000_000);
    expect(s.settlementValue).toBe(2_655_150_000);
    expect(s.additionalTax).toBe(46_094_400);
  });

  it("매출액 비율(나): ⑥ 4,000,000,000 ± ⑦ = ⑧ 3,970,000,000 → 직접 입력(B)과 같은 당초·정산 값", () => {
    expect(calcBusinessOpportunityGift(B_ST).deemedGiftValue).toBe(calcBusinessOpportunityGift(B).deemedGiftValue);
    expect(calcBusinessOpportunityGift(B_ST).businessOpportunityDetail!.form?.years[0].totalOperatingProfit).toBe(3_970_000_000);
    const a = settle(B_ST, YEARS_B_ST, 2_517_492_855, 0).businessOpportunityDetail!.settlement!;
    const b = settle(B, YEARS_B, 2_517_492_855, 0).businessOpportunityDetail!.settlement!;
    expect(a.settlementValue).toBe(b.settlementValue);
    expect(a.computedTax).toBe(b.computedTax);
    expect(a.years.map((y) => y.totalOperatingProfit)).toEqual([3_970_000_000, 4_820_000_000, 4_510_000_000]);
  });

  it("명세가 있으면 직접 입력 이익은 쓰지 않는다", () => {
    expect(calcBusinessOpportunityGift({ ...A_ST, divisionProfit: 1 }).deemedGiftValue).toBe(2_536_350_000);
  });
});
