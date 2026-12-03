/**
 * 상증법 §53 후단 — 다른 §47 동일인 그룹이지만 §53 같은 호인 사전증여의 기사용 공제
 *
 *   2013.6.30. 조부 → 장남 20,000,000 (공제 20,000,000)
 *   2016.7.1.  부   → 장남 45,000,000
 *
 * 조부·부는 §47 동일인이 아니라 가산하지 않지만, 둘 다 §53 2호 직계존속 — 「수증자를 기준으로 그 증여를
 * 받기 전 10년 이내에 공제받은 금액과 해당 증여가액에서 공제받을 금액을 합친 금액이 5천만원을 초과하는
 * 경우 그 초과하는 부분은 공제하지 아니한다」(MST 177183, 시행 2016.1.1.).
 * → 공제 30,000,000 · 과세표준 15,000,000 · 산출세액 1,500,000 · 신고세액공제 후 1,350,000.
 * 「10년 내 기사용 공제」 공란 통과 시: 과세표준 0 · 세액 0 (1,350,000원 과소, 2026-12-03 실측).
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

function makeForm(
  priorDonor: GiftDonorRelation,
  priorUsedDeduction: string,
  priorDate = "2013-06-30",
): FormState {
  return {
    ...INITIAL_FORM,
    giftDate: "2016-07-01",
    donor: "father",
    giftItems: [{ id: "g0", category: "cash", name: "현금", marketValue: 45_000_000 }],
    priorGifts: [
      {
        giftDate: priorDate,
        giftAmount: 20_000_000,
        donor: priorDonor,
        giftTaxPaid: 0,
        giftTaxBase: 0,
        computedTax: 0,
        isHeir: false,
      },
    ],
    priorUsedDeduction,
  } as FormState;
}

describe("§53 후단 — 다른 동일인·같은 공제 호(직계존속) 사전증여", () => {
  it("조부 사전증여 + 기사용 공제 공란 → ⑧ 차단", () => {
    const msg = validateStep(3, makeForm("grandparent", ""));
    expect(msg).toContain("20,000,000원");
    expect(msg).toContain("§53 후단");
  });

  it("기사용 공제 20,000,000 입력 → 과세표준 15,000,000 · 결정세액 1,350,000", () => {
    const form = makeForm("grandparent", "20,000,000");
    expect(validateStep(3, form)).toBeNull();
    const r = calcGiftTax(buildGiftTaxInput(form));
    expect(r.aggregatedGiftValue).toBe(45_000_000);
    expect(r.taxBase).toBe(15_000_000);
    expect(r.finalTax).toBe(1_350_000);
  });

  it("「0」 입력은 통과", () => {
    expect(validateStep(3, makeForm("grandparent", "0"))).toBeNull();
  });

  it("다른 공제 호(형제 = §53 4호)는 한도가 따로라 차단하지 않음", () => {
    expect(validateStep(3, makeForm("sibling", ""))).toBeNull();
  });

  it("10년 밖(2006.6.30.) 사전증여는 차단하지 않음", () => {
    expect(validateStep(3, makeForm("grandparent", "", "2006-06-30"))).toBeNull();
  });

  it("같은 동일인 그룹(모)은 합산 경로 — 이 게이트로 차단하지 않음", () => {
    expect(validateStep(3, makeForm("mother", ""))).toBeNull();
  });
});
