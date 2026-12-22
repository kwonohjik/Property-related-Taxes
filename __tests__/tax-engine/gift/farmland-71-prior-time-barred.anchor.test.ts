/**
 * 조특법 §71 영농자녀 농지 감면 ㉠(직전 회차 산출세액) × 상증법 §58① 단서(부과제척기간 만료) — ㉠은 만료와 무관하게 원값
 *
 * §58① 단서는 만료 회차의 세액을 「납부세액공제」(⑭)에서만 뺀다 — 공제 ⑭는 만료 안 된 가장 최근 회차 ⑦로 바뀐다
 * (사용자 결정 「결정 내역 기준」 2026-12-21, prior-credit-time-barred.anchor.test.ts).
 * §71 ㉠은 공제가 아니라 이번 증여분 산출세액을 가르는 값이다 — 기획재정부 재산세제과-1454(2022.11.22., 사전-2021-법규재산-0823
 * [법규과-3388]이 인용, KoreanLaw MCP 2026-12-22 원문): ㉡ A+B 산출세액 − ㉠ A농지 산출세액 = 순증액(B농지분) 산출세액 ❾.
 * 그 사례의 ㉠은 A농지 「산출세액」 20,750천원이고 A는 전액 감면돼 납부세액이 없다 — ㉠은 낸 세액·공제할 세액이 아니다.
 * 그래서 ㉠은 만료로 바꾸지 않는다(gift-tax.ts STEP 7.5 `resolveMarginalPriorAggregation` — §58① 단서 대체 전 값).
 *   바꾸면(만료 회차 ⑦ → 0): ㉣가 만료 회차 몫까지 커져 그 세액을 농지 감면으로 지운다 — §58① 단서가 공제에서 뺀 세액이
 *   감면으로 되살아나고, §71① 「해당 농지등의 가액에 대한 증여세」 밖(앞 회차 현금분) 세액까지 감면된다.
 * 범위: 이 파일은 만료 축만 고정한다. R-6 drop-out·증여자 사망 안분 보정은 ㉠도 ⑭처럼 받는다 — farmland-71-prior-marginal.anchor.test.ts.
 *   세대생략 ㉠(직전 ⑦ + 직전 할증)이 ⑨와 이중 차감되는지는 별건 — 확인 필요(2026-12-22 리뷰 발견, 해석례 대조 전).
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;

const prior = (barred: boolean): PriorGift => ({
  giftDate: "2014-06-01",
  donor: "father",
  isHeir: false,
  giftAmount: EOK,
  giftTaxPaid: 0,
  giftTaxBase: 50_000_000,
  computedTax: 5_000_000,
  wasGenerationSkip: false,
  ...(barred ? { giftTaxTimeBarred: true } : {}),
});

// 2014 현금 1억(⑤ 5천만·⑦ 500만) + 2024 감면농지 2억 → 과세표준 2.5억 · 산출 4천만
const input = (barred: boolean): GiftTaxInput => ({
  giftDate: "2024-06-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "f", category: "real_estate_land", name: "농지", marketValue: 2 * EOK, isFarmlandGiftReduction: true }],
  priorGiftsWithin10Years: [prior(barred)],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: false },
});

describe("§71 ㉠ × §58① 단서", () => {
  it("만료 아님 — ㉣ = 4천만 − 500만 = 3,500만 감면 · 공제 500만 · 결정세액 0", () => {
    const r = calcGiftTax(input(false));
    expect(r.computedTax).toBe(40_000_000);
    expect(r.farmlandReductionDetail?.farmlandComputedTax).toBe(35_000_000);
    expect(r.farmlandReductionDetail?.reductionAmount).toBe(35_000_000);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(5_000_000);
    expect(r.finalTax).toBe(0);
  });

  it("만료 — ㉠은 원값(㉣ 3,500만 그대로) · 공제만 0 → 결정세액 500만(만료 회차 몫이 감면으로 되살아나지 않는다)", () => {
    const r = calcGiftTax(input(true));
    expect(r.computedTax).toBe(40_000_000);
    expect(r.farmlandReductionDetail?.farmlandComputedTax).toBe(35_000_000);
    expect(r.farmlandReductionDetail?.reductionAmount).toBe(35_000_000);
    expect(r.creditDetail?.giftTaxCredit ?? 0).toBe(0);
    expect(r.finalTax).toBe(5_000_000);
  });
});
