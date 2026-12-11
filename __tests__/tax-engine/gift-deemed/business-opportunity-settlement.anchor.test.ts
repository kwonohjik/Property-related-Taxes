/**
 * §45의4③ 정산 — 손계산 anchor. 법 ③⑤ · 영 §34의4④⑥ · 상증법 §55①2호·§56·§69②.
 * 공통: 개시 2024.1.1.~12.31.(이익 10억·법인세 상당액 1억) · 수증자·합계 40% · 당초 증여의제이익 9억 · 당초 납부 203,700,000
 *   (9억 × 30% − 6천만 = 2.1억, 신고세액공제 3% 630만 차감).
 */
import { describe, expect, it } from "vitest";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { businessOpportunitySettlementBlock } from "@/lib/tax-engine/gift-deemed/business-opportunity-settlement";
import type { BusinessOpportunityInput, BusinessOpportunityYear } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

const pct = (p: number) => ({ numer: p * 100, denom: 10_000 });

function year(end: string, profit: number, corpTaxComputed: number, corpIncome: number, over: Partial<BusinessOpportunityYear> = {}): BusinessOpportunityYear {
  return { fiscalYearEndDate: end, months: 12, divisionProfit: profit, corpTaxComputed, corpTaxCredits: 0, corpIncome, ...over };
}

function base(years: BusinessOpportunityYear[], over: Partial<BusinessOpportunityInput> = {}, sOver: Partial<NonNullable<BusinessOpportunityInput["settlement"]>> = {}): BusinessOpportunityInput {
  return {
    fiscalYearEndDate: "2024-12-31",
    fiscalYearMonths: 12,
    profitMode: "division",
    divisionProfit: 1_000_000_000,
    corpTaxComputed: 200_000_000,
    corpTaxCredits: 0,
    corpIncome: 2_000_000_000,
    doneeRatio: pct(40),
    groupRatio: pct(40),
    providerRelated: true,
    providerIsSme: false,
    providerOwnedByBeneficiary50: false,
    provisionMethodMet: true,
    settlement: {
      provisionDate: "2024-03-01",
      years,
      initialDeemedValue: 900_000_000,
      initialTaxPaid: 203_700_000,
      filedOnTime: true,
      ...sOver,
    },
    ...over,
  };
}

const DOWN = [year("2025-12-31", 800_000_000, 160_000_000, 1_600_000_000), year("2026-12-31", 600_000_000, 120_000_000, 1_200_000_000)];
const UP = [year("2025-12-31", 1_500_000_000, 200_000_000, 3_000_000_000), year("2026-12-31", 1_500_000_000, 200_000_000, 3_000_000_000)];

describe("§45의4③ 정산 — 손계산", () => {
  it("BS-1 이익 감소: (24억 × 40%) − 2.4억 = 7.2억 → 정산세액 151,320,000 → 환급 52,380,000", () => {
    const r = calcBusinessOpportunityGift(base(DOWN));
    const s = r.businessOpportunityDetail!.settlement!;
    expect(r.applied).toBe(true);
    expect(s.twoYearsPassedDate).toBe("2026-03-02");
    expect(s.shareProfitTotal).toBe(960_000_000);
    expect(s.corpTaxEquivalentTotal).toBe(240_000_000);
    expect(s.settlementValue).toBe(720_000_000);
    expect(r.deemedGiftValue).toBe(720_000_000);
    expect(s.computedTax).toBe(156_000_000);
    expect(s.filingCredit).toBe(4_680_000);
    expect(s.settlementTax).toBe(151_320_000);
    expect(s.additionalTax).toBe(0);
    expect(s.refundTax).toBe(52_380_000);
    expect(s.settlementDeadline).toBe("2027-06-30");
  });

  it("BS-2 이익 증가: (40억 × 40%) − 3억 = 13억 → 정산세액 349,200,000 → 추가 납부 145,500,000", () => {
    const s = calcBusinessOpportunityGift(base(UP)).businessOpportunityDetail!.settlement!;
    expect(s.settlementValue).toBe(1_300_000_000);
    expect(s.settlementTax).toBe(349_200_000);
    expect(s.additionalTax).toBe(145_500_000);
    expect(s.refundTax).toBe(0);
  });

  it("BS-3 영 ⑥ 배당 공제: 1억 × 13억 ÷ (배당가능이익 합계 60억 × 40%) = 54,166,666", () => {
    const ys = UP.map((y) => ({ ...y, distributableProfit: 2_000_000_000 }));
    const s = calcBusinessOpportunityGift(base(ys, { distributableProfit: 2_000_000_000 }, { dividendIncome: 100_000_000 })).businessOpportunityDetail!.settlement!;
    expect(s.dividendDeduction).toBe(54_166_666);
    expect(s.dividendRatioCapped).toBe(false);
    expect(s.settlementValue).toBe(1_245_833_334);
  });

  it("BS-3b 영 ⑥ 비율 13억 ÷ (30억 × 40%) ≥ 1 → 1로 보아 배당소득 합계 1억 전액 공제 (국세청 2026 신고안내 사례 1)", () => {
    const ys = UP.map((y) => ({ ...y, distributableProfit: 1_000_000_000 }));
    const s = calcBusinessOpportunityGift(base(ys, { distributableProfit: 1_000_000_000 }, { dividendIncome: 100_000_000 })).businessOpportunityDetail!.settlement!;
    expect(s.dividendDeduction).toBe(100_000_000);
    expect(s.dividendRatioCapped).toBe(true);
    expect(s.settlementValue).toBe(1_200_000_000);
  });

  it("BS-4 환급은 납부세액 한도 · 정산이익이 당초 이상이면 환급 없음", () => {
    const zero = [year("2025-12-31", 0, 0, 0), year("2026-12-31", -1_000_000_000, 0, 0)];
    const s = calcBusinessOpportunityGift(base(zero)).businessOpportunityDetail!.settlement!;
    expect(s.settlementValue).toBe(0);
    expect(s.refundTax).toBe(203_700_000);
    const same = calcBusinessOpportunityGift(base(DOWN, {}, { initialDeemedValue: 700_000_000, initialTaxPaid: 200_000_000 })).businessOpportunityDetail!.settlement!;
    expect(same.refundTax).toBe(0);
  });

  it("BS-5 기한 후 신고 → 신고세액공제 없음", () => {
    const s = calcBusinessOpportunityGift(base(DOWN, {}, { filedOnTime: false })).businessOpportunityDetail!.settlement!;
    expect(s.filingCredit).toBe(0);
    expect(s.settlementTax).toBe(156_000_000);
  });

  it("BS-6 증여시기 2017년(공제율 7%) · 정산 신고기한 2020년(3%) → 확인 필요 율 echo", () => {
    const ys = [year("2018-12-31", 800_000_000, 160_000_000, 1_600_000_000), year("2019-12-31", 600_000_000, 120_000_000, 1_200_000_000)];
    const s = calcBusinessOpportunityGift(base(ys, { fiscalYearEndDate: "2017-12-31" }, { provisionDate: "2017-03-01" })).businessOpportunityDetail!.settlement!;
    expect(s.filingCreditRate).toBe(0.07);
    expect(s.filingCreditRateAtDeadline).toBe(0.03);
  });
});

describe("§45의4③ 정산 × §45의3 동시적용연도 — 큰 금액 기준 (기획재정부 재산세제과-882)", () => {
  it("BS-7 §45의3 이익 10억 > 정산 7.2억 → 10억 기준 세액 232,800,000 − 당초 203,700,000 = 추가 납부 29,100,000", () => {
    const s = calcBusinessOpportunityGift(base(DOWN, {}, { concurrent45_3Profit: 1_000_000_000 })).businessOpportunityDetail!.settlement!;
    expect(s.settlementValue).toBe(720_000_000);
    expect(s.concurrent45_3Profit).toBe(1_000_000_000);
    expect(s.appliedValue).toBe(1_000_000_000);
    expect(s.computedTax).toBe(240_000_000);
    expect(s.filingCredit).toBe(7_200_000);
    expect(s.settlementTax).toBe(232_800_000);
    expect(s.additionalTax).toBe(29_100_000);
    expect(s.refundTax).toBe(0);
  });

  it("BS-8 §45의3 이익 5억 < 정산 13억 → 정산 13억 기준 그대로 (BS-2와 같음)", () => {
    const s = calcBusinessOpportunityGift(base(UP, {}, { concurrent45_3Profit: 500_000_000 })).businessOpportunityDetail!.settlement!;
    expect(s.appliedValue).toBe(1_300_000_000);
    expect(s.settlementTax).toBe(349_200_000);
    expect(s.additionalTax).toBe(145_500_000);
  });

  it("BS-9 §45의3 이익 8억(당초 9억보다 적음) → 환급 요건도 큰 금액으로 비교 — 환급 29,100,000", () => {
    const s = calcBusinessOpportunityGift(base(DOWN, {}, { concurrent45_3Profit: 800_000_000 })).businessOpportunityDetail!.settlement!;
    expect(s.appliedValue).toBe(800_000_000);
    expect(s.settlementTax).toBe(174_600_000);
    expect(s.refundTax).toBe(29_100_000);
  });

  it("BS-10 §45의3 미입력 → 기준 금액 = 정산증여의제이익, 동시적용 echo 없음", () => {
    const s = calcBusinessOpportunityGift(base(DOWN)).businessOpportunityDetail!.settlement!;
    expect(s.appliedValue).toBe(720_000_000);
    expect(s.concurrent45_3Profit).toBeUndefined();
  });
});

describe("§45의4③ 정산사업연도 판정", () => {
  const blk = (provisionDate: string, ys: { fiscalYearEndDate: string; months: number }[]) =>
    businessOpportunitySettlementBlock({ fiscalYearEndDate: "2024-12-31", fiscalYearMonths: 12, settlement: { provisionDate, years: ys } });
  const y = (e: string, m = 12) => ({ fiscalYearEndDate: e, months: m });

  it("제공일 2024.3.1. → 2년이 지난 날 2026.3.2. → 2026 사업연도까지면 통과", () => {
    expect(blk("2024-03-01", [y("2025-12-31"), y("2026-12-31")])).toBeUndefined();
  });
  it("제공일 2024.12.31. → 2년이 지난 날 2027.1.1.(초일 불산입) → 2026에서 끝나면 차단", () => {
    expect(blk("2024-12-31", [y("2025-12-31"), y("2026-12-31")])).toContain("2027-01-01");
    expect(blk("2024-12-31", [y("2025-12-31"), y("2026-12-31"), y("2027-12-31")])).toBeUndefined();
  });
  it("정산사업연도를 넘겨 넣으면 차단", () => {
    expect(blk("2024-03-01", [y("2025-12-31"), y("2026-12-31"), y("2027-12-31")])).toContain("정산사업연도는");
  });
  it("제공일이 개시사업연도 밖 → 차단", () => {
    expect(blk("2023-12-31", [y("2025-12-31")])).toContain("개시사업연도");
  });
  it("사업연도가 이어지지 않으면 차단", () => {
    expect(blk("2024-03-01", [y("2025-12-31"), y("2026-12-31", 6)])).toContain("2행");
  });
  it("엔진도 같은 술어로 막는다", () => {
    const r = calcBusinessOpportunityGift(base([year("2025-12-31", 1, 0, 0)]));
    expect(r.applied).toBe(false);
    expect(r.exclusionReason).toContain("정산사업연도는");
  });
});
