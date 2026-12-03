/**
 * 교재 계산사례 (성년자에게 증여한 경우 과세표준 계산) — 상증법 §53 후단 × §47② 1천만원 미달
 *
 *   2013.6.30. 부 → 장남 9,000,000 (공제 9,000,000, 과세표준 0)
 *   2016.7.1.  부 → 장남 45,000,000 → 공제 41,000,000, 과세표준 4,000,000
 *
 * 사전증여 합계 9,000,000 < 1천만원 → §47② 가산 안 함. 그러나 §53 후단
 * 「그 증여를 받기 전 10년 이내에 공제받은 금액과 해당 증여가액에서 공제받을 금액을 합친 금액이
 * 5천만원을 초과하는 경우 그 초과하는 부분은 공제하지 아니한다」(MST 177183, 시행 2016.1.1.).
 *
 * 엔진은 미달 회차의 공제액을 모른다 → 「10년 내 기사용 공제」 공란이면 ⑧이 막는다.
 * 공란 통과 시 엔진 결과: 공제 45,000,000·과세표준 0·결정세액 0 (360,000원 과소).
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";

const PRIOR_2013 = {
  giftDate: "2013-06-30",
  giftAmount: 9_000_000,
  donor: "father" as const,
  giftTaxPaid: 0,
  giftTaxBase: 0,
  computedTax: 0,
  isHeir: false,
};

function makeForm(priorUsedDeduction: string, priorAmount = 9_000_000): FormState {
  return {
    ...INITIAL_FORM,
    giftDate: "2016-07-01",
    donor: "father",
    giftItems: [{ id: "g0", category: "cash", name: "현금", marketValue: 45_000_000 }],
    priorGifts: [{ ...PRIOR_2013, giftAmount: priorAmount }],
    priorUsedDeduction,
  } as FormState;
}

describe("교재 §53 후단 — §47② 미달 사전증여의 기사용 공제", () => {
  it("기사용 공제 9,000,000 입력 → 공제 41,000,000 · 과세표준 4,000,000 (교재 일치)", () => {
    const form = makeForm("9,000,000");
    expect(validateStep(3, form)).toBeNull();
    const r = calcGiftTax(buildGiftTaxInput(form));
    expect(r.aggregatedGiftValue).toBe(45_000_000);
    expect(r.taxBase).toBe(4_000_000);
    expect(r.finalTax).toBe(360_000);
  });

  it("기사용 공제 공란 → ⑧ 차단 (공란 통과 시 과세표준 0으로 조용히 과소)", () => {
    const msg = validateStep(3, makeForm(""));
    expect(msg).toContain("9,000,000원");
    expect(msg).toContain("§53 후단");
  });

  it("「0」 입력은 통과 (그 회차에 공제가 없었던 경우)", () => {
    expect(validateStep(3, makeForm("0"))).toBeNull();
  });

  it("사전증여 합계 ≥ 1천만원(합산되는 경우)은 차단하지 않음 — 합산 회차 공제는 엔진이 자동 반영", () => {
    expect(validateStep(3, makeForm("", 10_000_000))).toBeNull();
  });

  it("사전증여 없음 → 차단하지 않음", () => {
    expect(validateStep(3, { ...makeForm(""), priorGifts: [] })).toBeNull();
  });
});
