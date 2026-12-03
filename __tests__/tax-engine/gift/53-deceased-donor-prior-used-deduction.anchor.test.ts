/**
 * 상증법 §53 후단 — 증여자 사망으로 §47② 합산에서 빠진 사전증여의 기사용 공제
 *
 *   2013.6.30. 부 → 자녀 20,000,000 (공제 20,000,000) · 부 2015.1.1. 사망
 *   2016.7.1.  모 → 자녀 45,000,000
 *
 * 부의 증여분은 사망으로 합산하지 않지만(재산-58), 그때 받은 공제는 §53 후단 10년 한도에 들어간다 —
 * 조심2011서0221(부 사망 후 모 증여: 공제 배제 정당, 가산세만 경정)·조심2019인2710(기각).
 * → 공제 30,000,000 · 과세표준 15,000,000 · 결정세액 1,350,000.
 * 「10년 내 기사용 공제」 공란 통과 시: 과세표준 0 · 세액 0 (1,350,000원 과소, 2026-12-03 실측).
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";

/** donorDeceasedDate: null = 생존(사망일 없음) */
function makeForm(priorUsedDeduction: string, donorDeceasedDate: string | null = "2015-01-01"): FormState {
  return {
    ...INITIAL_FORM,
    giftDate: "2016-07-01",
    donor: "mother",
    giftItems: [{ id: "g0", category: "cash", name: "현금", marketValue: 45_000_000 }],
    priorGifts: [
      {
        giftDate: "2013-06-30",
        giftAmount: 20_000_000,
        donor: "father",
        giftTaxPaid: 0,
        giftTaxBase: 0,
        computedTax: 0,
        isHeir: false,
        donorDeceasedDate: donorDeceasedDate ?? undefined,
      },
    ],
    priorUsedDeduction,
  } as FormState;
}

describe("§53 후단 — 증여자 사망으로 합산 제외된 사전증여", () => {
  it("기사용 공제 공란 → ⑧ 차단", () => {
    const msg = validateStep(3, makeForm(""));
    expect(msg).toContain("20,000,000원");
    expect(msg).toContain("§53 후단");
  });

  it("기사용 공제 20,000,000 입력 → 과세표준 15,000,000 · 결정세액 1,350,000", () => {
    const form = makeForm("20,000,000");
    expect(validateStep(3, form)).toBeNull();
    const r = calcGiftTax(buildGiftTaxInput(form));
    expect(r.aggregatedGiftValue).toBe(45_000_000);
    expect(r.taxBase).toBe(15_000_000);
    expect(r.finalTax).toBe(1_350_000);
  });

  it("「0」 입력은 통과", () => {
    expect(validateStep(3, makeForm("0"))).toBeNull();
  });

  it("증여자 생존(합산 경로)은 차단하지 않음 — 공란이어도 같은 1,350,000", () => {
    const form = makeForm("", null);
    expect(validateStep(3, form)).toBeNull();
    expect(calcGiftTax(buildGiftTaxInput(form)).finalTax).toBe(1_350_000);
  });

  it("사망일이 금번 증여일 이후(합산 유지)는 차단하지 않음", () => {
    expect(validateStep(3, makeForm("", "2017-01-01"))).toBeNull();
  });
});
