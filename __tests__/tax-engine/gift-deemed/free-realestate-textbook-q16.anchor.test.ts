/**
 * 교재(회계사 25) 문제 16 「증여예시 (3)」 — §37 부동산 무상사용 + §79②1호 경정청구 — 해답 원단위 anchor.
 *
 * 사례: 2026.1.1.~6.30. 을이 부친 갑의 토지(상증법 시가 20억)를 무상사용 → 2026.7.1. 갑이 병에게 양도(무상사용 종료).
 *   갑·을은 직계(을은 성년), 을은 무상사용 외 증여 없음 · 연금현가계수(10%, 5년) 3.7907 · 무상사용 연간 이익률 2%.
 * 교재 해답:
 *   증여재산가액 = 20억 × 2% = 4천만 × 3.7907 = 151,628,000 (≥ 1억 → 과세, 영 §27④)
 *   산출세액 = (151,628,000 − 공제 5천만) × 세율 = 10,000,000 + 1,628,000 × 20% = 10,325,600
 *   경정청구대상금액 = 10,325,600 × (60개월 − 6개월) ÷ 60개월 = 9,293,040  (§79②1호 · 영 §81⑥1호 · ⑨)
 *
 * ⚠️ 계수 반올림 차이: 교재는 연금현가계수를 3.7907로 반올림해 주지만, 엔진은 시행규칙 §10③ 산식 Σ 1/1.1ⁿ을 연이익 4천만에
 *   정수 경로로 적용한다(Σ floor(4천만 × 10ⁿ ÷ 11ⁿ) = 151,631,469). 증여재산가액이 3,469원(0.002%) 다르고 산출세액·경정청구도 따라간다.
 *   엔진을 교재 반올림값에 맞추지 않는다(법령 산식 우선 · 기존 anchor FRE-1 151,631,469와 동일).
 *   그래서 (A) 교재 값을 입력으로 준 체인(산출세액·경정청구)은 교재와 원 단위로 고정하고, (B) 엔진 산출 체인은 엔진 값으로 고정한다.
 * 화면 경로: e2e/gift-deemed-free-realestate-textbook-q16.spec.ts
 */
import { describe, it, expect } from "vitest";
import { calcFreeRealEstateGift } from "@/lib/tax-engine/gift-deemed/free-realestate-use";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";

const BOOK_FACTOR_X10000 = 37_907; // 교재 3.7907
const ANNUAL = 40_000_000; // 20억 × 2%
const BOOK_GIFT = (ANNUAL * BOOK_FACTOR_X10000) / 10_000; // 151,628,000

const giftTaxOf = (value: number) =>
  calcGiftTax({
    giftDate: "2026-01-01",
    donorRelation: "lineal_ascendant_adult", // 갑은 을의 부친 — 직계존속 공제 5천만
    donor: "father",
    giftItems: [{ id: "u", category: "other", name: "토지 무상사용 이익", marketValue: value }],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: false },
  });

const rectOf = (giftTaxCalculated: number) =>
  calcFreeRealEstateGift({
    subType: "free_use",
    propertyValue: 2_000_000_000,
    isRelatedParty: true,
    rectification: { giftTaxCalculated, giftDate: "2026-01-01", terminationDate: "2026-07-01" },
  }).rectification!;

describe("교재 문제16 — (A) 교재 값(3.7907)을 입력으로 준 체인: 교재 해답과 원 단위 일치", () => {
  it("연간 이익 40,000,000 × 3.7907 = 151,628,000", () => {
    expect(BOOK_GIFT).toBe(151_628_000);
  });

  it("증여재산가액 151,628,000 − 공제 5천만 = 과세표준 101,628,000 → 산출세액 10,325,600", () => {
    const g = giftTaxOf(BOOK_GIFT);
    expect(g.totalDeduction).toBe(50_000_000);
    expect(g.taxBase).toBe(101_628_000);
    expect(g.computedTax).toBe(10_325_600);
  });

  it("경정청구대상금액 = 10,325,600 × 54/60 = 9,293,040 (사유발생일 2026.7.1. ~ 기간 종료 2030.12.31. 54개월 / 전체 60개월)", () => {
    const r = rectOf(10_325_600);
    expect(r.expiryDate).toBe("2031-01-01");
    expect(r.remainingMonths).toBe(54);
    expect(r.totalMonths).toBe(60);
    expect(r.refundableTax).toBe(9_293_040);
  });
});

describe("교재 문제16 — (B) 엔진 산출 체인: 정확한 현가합 (교재와 반올림 차이만)", () => {
  const r = calcFreeRealEstateGift({ subType: "free_use", propertyValue: 2_000_000_000, isRelatedParty: true });

  it("증여재산가액 151,631,469 (≥ 1억 → 과세) — 교재 151,628,000과 3,469원 차이는 계수 반올림", () => {
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(151_631_469);
    expect(r.deemedGiftValue! - BOOK_GIFT).toBe(3_469);
  });

  it("산출세액 10,326,293 · 경정청구대상금액 9,293,663 (= 10,326,293 × 54/60)", () => {
    const g = giftTaxOf(r.deemedGiftValue!);
    expect(g.taxBase).toBe(101_631_469);
    expect(g.computedTax).toBe(10_326_293);
    expect(rectOf(g.computedTax).refundableTax).toBe(9_293_663);
  });
});
