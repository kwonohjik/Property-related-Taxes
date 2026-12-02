import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 교재(회계사16) 문제12 「특수관계법인과의 거래를 통한 이익의 증여의제(2)」 — (주)산돌 제25기(2026).
 *
 * ⚠️ 문제문 «(주)산돌(중소, 중견기업이 아님)» = 중소기업도 중견기업도 **아닌 일반기업**이다
 *    (정상거래비율 30% · 계산식 거래비율차감 5% · 한계보유비율 3% · 보유비율 차감 없음). 교재 해답 확인.
 *
 * 손계산(상증법 §45의3 · 상증령 §34의3 본문 대조 · 교재 해답 일치):
 *  · 지배주주: 직접보유비율 최고자 한돌(법인) → 영 §34의3①2호 → 직접+간접 합계 최고 개인
 *    이영희 10% + 한돌 경유 60%×60% = 36% = 46% (김철원 20%).
 *  · 납세의무자: 지배주주 이영희 + 친족 김철원(배우자·20% > 한계보유비율 3%).
 *  · 과세제외매출: 이군 200억(영 §34의3⑩2호 — 수혜법인이 100% 보유). 거래비율 (700−200)/(1,000−200)=62.5% > 30%.
 *  · 세후영업이익(영 §34의3⑫): 영업손익 300억 + 세무조정(퇴직급여충당금 §33 10억·대손충당금 §34 20억;
 *    인정이자 §52는 ⑫1호 열거 조문이 아니라 제외) = 330억. 각 사업연도 소득금액 §14 = 330+200−100+10 = 440억.
 *    법인세 80억 × 330/440 = 60억 → (330−60) × 과세매출비율 80% = 216억.
 *  · 물음3(세후영업이익 300억 가정): 300억 × (62.5%−5%) × 주식보유비율(차감 없음).
 *    간접 36% → 6,210,000,000 · 직접 10%+20% = 30% → 5,175,000,000.
 */
const base = (): RelatedCorpInput => ({
  enterpriseSize: "large", // 문제문 «중소, 중견기업이 아님» = 일반기업(중소·중견 모두 아님)
  fiscalYearEndDate: "2026-12-31",
  totalSales: 100_000_000_000,
  preTaxAdjOperatingIncome: 33_000_000_000,
  taxableIncome: 44_000_000_000,
  corporateTaxNet: 8_000_000_000,
  shareholders: [
    { id: "kim", name: "김철원", relation: "relative", directRatio: { numer: 20, denom: 100 }, isCorporate: false },
    { id: "lee", name: "이영희", relation: "self", directRatio: { numer: 10, denom: 100 }, isCorporate: false },
    { id: "hando", name: "한돌", relation: "other", directRatio: { numer: 60, denom: 100 }, isCorporate: true },
    { id: "dudol", name: "두돌", relation: "other", directRatio: { numer: 10, denom: 100 }, isCorporate: true },
  ],
  intermediaryCorps: [
    {
      corpShareholderId: "hando",
      stakeInBeneficiary: { numer: 60, denom: 100 },
      owners: [{ individualId: "lee", ratio: { numer: 60, denom: 100 } }],
    },
  ],
  salesPartners: [
    { id: "s1", name: "일군", salesAmount: 50_000_000_000, isRelated: true },
    { id: "s2", name: "이군", salesAmount: 20_000_000_000, isRelated: true, exclusionTypes: ["sec10_2"] },
    { id: "s3", name: "삼군", salesAmount: 30_000_000_000, isRelated: false },
  ],
});

describe("교재 문제12 일감몰아주기(2) — 손계산 anchor", () => {
  it("[Q12-Q1] 지배주주 이영희 · 납세의무자 이영희·김철원 · 거래비율 62.5% (과세제외 이군 200억)", () => {
    const r = calcRelatedCorpGift(base());
    expect(r.rulingShareholder).toBe("이영희");
    expect(r.recipientBreakdown?.map((b) => b.recipientName).sort()).toEqual(["김철원", "이영희"]);
    expect(r.taxableExcludedSales).toBe(20_000_000_000);
    expect(r.tradeRatio).toEqual({ numer: 50_000_000_000, denom: 80_000_000_000 }); // 62.5%
    expect(r.taxRequirementMet).toBe(true);
    // 지배주주 지분율 = 직접 10% + 간접 36%
    const lee = r.recipientBreakdown!.find((b) => b.recipientName === "이영희")!;
    expect(lee.directRatioRaw.numer / lee.directRatioRaw.denom).toBeCloseTo(0.1, 12);
    expect(lee.indirectRatioRaw.numer / lee.indirectRatioRaw.denom).toBeCloseTo(0.36, 12);
  });

  it("[Q12-Q2] 세후영업이익 — 공통 270억(영업 330억 − 법인세 60억) × 과세매출비율 80% = 216억", () => {
    const r = calcRelatedCorpGift(base());
    expect(r.baseAfterTaxProfit).toBe(27_000_000_000);
    for (const b of r.recipientBreakdown!) expect(b.pretaxProfit).toBe(21_600_000_000);
  });

  it("[Q12-Q2b] 인정이자(법인세법 §52)를 영업손익 세무조정에 넣으면(340억) 216억이 되지 않는다", () => {
    // 영 §34의3⑫1호 열거 조문(§23·§33·§34·§40·§41·영 §44의2·§74)에 §52가 없다 — 330억이 정답인 이유를 고정.
    const wrong = calcRelatedCorpGift({ ...base(), preTaxAdjOperatingIncome: 34_000_000_000 });
    expect(wrong.recipientBreakdown![0].pretaxProfit).not.toBe(21_600_000_000);
  });

  it("[Q12-Q3] 세후영업이익 300억 가정 — 교재 해답: 간접 6,210,000,000 / 직접 5,175,000,000", () => {
    // 최종 세후영업이익 300억 = 조정영업손익 × 과세매출비율(0.8) → 조정영업손익 375억, 법인세 0.
    const r = calcRelatedCorpGift({
      ...base(),
      preTaxAdjOperatingIncome: 37_500_000_000,
      taxableIncome: 37_500_000_000,
      corporateTaxNet: 0,
    });
    const lee = r.recipientBreakdown!.find((b) => b.recipientName === "이영희")!;
    const kim = r.recipientBreakdown!.find((b) => b.recipientName === "김철원")!;
    expect(lee.pretaxProfit).toBe(30_000_000_000);
    expect(lee.indirectGain).toBe(6_210_000_000); // 300억 × 57.5% × 36%
    expect(lee.directGain).toBe(1_725_000_000); // 300억 × 57.5% × 10%
    expect(kim.indirectGain).toBe(0);
    expect(kim.directGain).toBe(3_450_000_000); // 300억 × 57.5% × 20%
    const indirect = r.recipientBreakdown!.reduce((a, b) => a + b.indirectGain, 0);
    const direct = r.recipientBreakdown!.reduce((a, b) => a + b.directGain, 0);
    expect(indirect).toBe(6_210_000_000);
    expect(direct).toBe(5_175_000_000); // (10% + 20%)
    expect(r.deemedGiftValue).toBe(11_385_000_000);
  });

  it("[Q12-CLAUSE] 일반기업 과세요건 갈래 — 나목1) (거래비율 62.5% > 정상거래비율 30%)", () => {
    const r = calcRelatedCorpGift(base());
    expect(r.taxRequirementClause).toBe("상증법 §45의3①1호나목1)");
    expect(r.normalTradeRatio).toEqual({ numer: 30, denom: 100 });
  });
});
