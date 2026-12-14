/**
 * §28 한도 「산출세액 × 증여 과세표준 ÷ 상속세 과세표준」 정밀도 anchor (2026-12-14 사전증여 리뷰 5번).
 *
 * 곱(증여 과세표준 × 산출세액)이 2^53(≈9.007e15)을 넘으면 JS double 곱이 반올림되어,
 * 정확한 몫이 정수(나누어떨어짐)인 입력에서 floor가 1원 적게 나왔다.
 * 실측(2026-12-14): 만원·천원 단위 입력 30만 건 중 6,473건이 1원 과소(과대 0건).
 *
 * 사례: 증여 과세표준 23,110,000,000 · 산출세액 1,941,773,000 · 상속세 과세표준 46,220,000,000
 *   한도 = 1,941,773,000 × 23,110,000,000 ÷ 46,220,000,000 = 970,886,500 (정확히 나누어떨어짐)
 *   종전 double 계산 = 970,886,499
 */
import { describe, it, expect } from "vitest";
import { calcGiftTaxCredit } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const COMPUTED_TAX = 1_941_773_000;
const TAX_BASE = 46_220_000_000;
const GIFT_TAX_BASE = 23_110_000_000;

describe("§28① 안분 한도 — 곱이 2^53을 넘는 입력 (리뷰 5번 회귀)", () => {
  it("전제: 이 입력의 double 곱은 정확값보다 1원 적다", () => {
    expect(GIFT_TAX_BASE * COMPUTED_TAX).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
    expect(Math.floor((GIFT_TAX_BASE * COMPUTED_TAX) / TAX_BASE)).toBe(970_886_499);
    expect(Number((BigInt(GIFT_TAX_BASE) * BigInt(COMPUTED_TAX)) / BigInt(TAX_BASE))).toBe(970_886_500);
  });

  it("한도 970,886,500 · 납부 증여세가 더 크면 공제 = 한도", () => {
    const gift: PriorGift = {
      giftDate: "2020-03-01",
      isHeir: false,
      giftAmount: GIFT_TAX_BASE,
      giftTaxBase: GIFT_TAX_BASE,
      giftTaxPaid: 2_000_000_000,
    };
    const r = calcGiftTaxCredit([gift], COMPUTED_TAX, TAX_BASE, 50_000_000_000);
    expect(r.breakdown.find((b) => b.label.includes("안분 한도"))?.amount).toBe(970_886_500);
    expect(r.creditAmount).toBe(970_886_500);
  });
});
