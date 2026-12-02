/**
 * 교재(회계사 22) 문제 18 「증여세 과세표준」 — 엔진 출력 ↔ 교재 풀이 원단위 anchor.
 *
 * 사례: 거주자 을(30세)이 2026년 이모로부터 받은 증여 — 이모는 3촌 혈족이라 특수관계인이자 «4촌 이내 혈족» 증여재산공제 1천만(§53 4호).
 *   ① 2.27. 토지 200,000,000(담보 은행차입금 150,000,000 채무인수) — 이모는 배우자·직계존비속이 아니라 §47③ 추정 없이 채무인수 인정 → 순 50,000,000
 *   ② 7.16. 부동산 300,000,000 증여 → 10.16. 반환: 증여세 신고기한(증여월 말일부터 3개월 = 2026.10.31.) 이내 반환 + 반환 전 결정 없음
 *      → §4④ 「처음부터 증여가 없었던 것」 → 증여재산가액에서 제외
 *   ③ 3.3. 시가 400,000,000 비상장주식을 40,000,000에 양수(§35① 저가양수): 차액 360,000,000 ≥ 기준금액 Min(시가 30% 120,000,000, 3억) = 120,000,000
 *      → 이익 = 360,000,000 − 120,000,000 = 240,000,000
 *   ④ 감정평가수수료 6,000,000 → 감정평가법인 수수료 500만 한도(시행령 §20의3③ · §46의2 준용) 5,000,000
 * 교재 해답: 증여재산가액 = 200,000,000 + 240,000,000 = 440,000,000 (부담부증여는 시가를 증여재산가액으로 하고 채무인수액을 과세가액 계산 시 차감)
 *       증여세 과세가액 = 440,000,000 − 채무인수액 150,000,000 = 290,000,000
 *       증여세 과세표준 = 290,000,000 − 증여재산공제 10,000,000 − 감정평가수수료 5,000,000(한도) = 275,000,000
 * 같은 증여자(이모)의 증여는 §47② 합산하고 증여재산공제는 한 번(합계 한도 1천만)만 쓴다.
 * 화면 경로: e2e/gift-textbook-q18-taxbase.spec.ts
 */
import { describe, it, expect } from "vitest";
import { detectBargainTransfer } from "@/lib/tax-engine/bargain-transfer";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";

const bargain = detectBargainTransfer({
  transactionPrice: 40_000_000,
  marketValue: 400_000_000,
  isRelatedParty: true,
  transactionType: "purchase",
});

const r = calcGiftTax({
  giftDate: "2026-03-03",
  donorRelation: "other_relative",
  donor: "other_relative",
  giftItems: [
    // ① 토지 — 감정가액으로 신고, 수증자 인수 채무 150,000,000
    { id: "land", category: "real_estate_land", name: "토지", appraisedValue: 200_000_000, assumedDebtForGift: 150_000_000 },
    // ③ 저가양수 이익(§35①) — 증여의제 계산 결과를 증여재산으로 이관
    { id: "stock", category: "other", name: "저가양수 이익(비상장주식)", marketValue: bargain.deemedGiftAmount },
    // ② 부동산 300,000,000은 신고기한 내 반환(§4④) → 증여재산에 넣지 않는다
  ],
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "other_relative" },
  creditInput: { isFiledOnTime: false },
  appraisalFee: { realEstateAppraisalFee: 6_000_000 },
});

describe("교재 문제18 증여세 과세표준 — 부담부증여 · 신고기한 내 반환 · 저가양수 · 감정수수료", () => {
  it("③ 저가양수: 차액 360,000,000 − Min(120,000,000, 3억) = 이익 240,000,000", () => {
    expect(bargain.isSubjectToGiftTax).toBe(true);
    expect(bargain.deemedGiftAmount).toBe(240_000_000);
  });

  it("증여재산가액 200,000,000 + 240,000,000 = 440,000,000 · 채무인수액 150,000,000 · 증여세 과세가액 290,000,000", () => {
    expect(r.grossGiftValue).toBe(440_000_000);
    expect(r.debtAssumed).toBe(150_000_000);
    expect(r.aggregatedGiftValue).toBe(290_000_000);
  });

  it("증여재산공제 1천만(4촌 이내 혈족) · 감정평가수수료 6,000,000 → 500만 한도 5,000,000", () => {
    expect(r.totalDeduction).toBe(10_000_000);
    expect(r.appraisalFeeDeduction).toBe(5_000_000);
  });

  it("증여세 과세표준 = 290,000,000 − 10,000,000 − 5,000,000 = 275,000,000", () => {
    expect(r.taxBase).toBe(275_000_000);
  });
});
