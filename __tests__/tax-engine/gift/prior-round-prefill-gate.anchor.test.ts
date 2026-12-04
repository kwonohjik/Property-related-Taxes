/**
 * 사전증여 ⑤·⑦ 자동 채움 — 다회차·과거 한도·미성년 회차 차단 anchor
 * 계획: docs/00-pm/gift-prior-round-prefill-multi-round.plan.md (Q-1 = A 차단, Q-2 = 0 채움 포함)
 *
 * 교재 「농지를 재차 증여한 경우 감면세액」(재재산-1454): 부 → 자녀
 *   2015.1.19. 현금 50,000,000 / 2019.5.3. 농지A 153,754,000(감면 20,750,800) / 2021.4.19. 농지B 813,066,000
 * 2019 회차를 금액만 넣으면 자동 채움(단독 추정) ⑤ 103,754,000 · ⑦ 10,750,800 → 차감세액 140,046,000
 * (교재 130,046,000 — 10,000,000원 과다, 2026-12-04 브라우저 실측). 신고서 값 153,754,000 · 20,750,800이 정답.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import { buildPriorBaseTaxPrefillPatch } from "@/lib/calc/gift-prior-prefill-gate";
import type { GiftDonorRelation, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 금액만 넣은 회차 = 자동 채움 patch를 그대로 적용한 회차 (UI GiftRowEditor와 같은 함수) */
function prefilled(giftDate: string, giftAmount: number, donor: GiftDonorRelation = "father"): PriorGift {
  const base: PriorGift = { giftDate, giftAmount, donor, giftTaxPaid: 0, isHeir: false };
  return { ...base, ...buildPriorBaseTaxPrefillPatch(base) };
}

/** 신고서 값을 직접 입력한 회차 */
function filed(giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number, donor: GiftDonorRelation = "father"): PriorGift {
  return { giftDate, giftAmount, donor, giftTaxPaid: 0, isHeir: false, giftTaxBase, computedTax };
}

function makeForm(priorGifts: PriorGift[], extra: Partial<FormState> = {}): FormState {
  return {
    ...INITIAL_FORM,
    giftDate: "2021-04-19",
    donor: "father",
    giftItems: [
      { id: "B", category: "real_estate_land", name: "농지B", marketValue: 813_066_000, isFarmlandGiftReduction: true },
    ],
    priorGifts,
    ...extra,
  } as FormState;
}

const A_FARMLAND = { farmlandReductionApplied: true, farmlandReductionAmount: 20_750_800 } as const;

describe("자동 채움 patch (Q-2 0 채움 포함)", () => {
  it("공제 이하 회차(2015 현금 5천만) → ⑤ 0 · ⑦ 0으로 채움 + 자동 채움 표시", () => {
    const p = prefilled("2015-01-19", 50_000_000);
    expect(p.giftTaxBase).toBe(0);
    expect(p.computedTax).toBe(0);
    expect(p.baseTaxPrefilled).toBe(true);
  });

  it("단독 추정값: 153,754,000 → ⑤ 103,754,000 · ⑦ 10,750,800", () => {
    const p = prefilled("2019-05-03", 153_754_000);
    expect(p.giftTaxBase).toBe(103_754_000);
    expect(p.computedTax).toBe(10_750_800);
  });

  it("④는 자동 채움 표시를 엔진에 보내지 않는다", () => {
    const input = buildGiftTaxInput(makeForm([prefilled("2015-01-19", 50_000_000)]));
    expect(input.priorGiftsWithin10Years?.[0]).not.toHaveProperty("baseTaxPrefilled");
  });
});

describe("교재 농지 재차증여 — ⑧ 차단과 신고서 값 입력", () => {
  it("C2: 2019 회차가 자동 채움 그대로(앞 회차 2015와 합산) → 차단", () => {
    const form = makeForm([
      prefilled("2015-01-19", 50_000_000),
      { ...prefilled("2019-05-03", 153_754_000), ...A_FARMLAND },
    ]);
    const msg = validateStep(2, form);
    expect(msg).toContain("사전증여 2");
    expect(msg).toContain("2015.1.19.");
  });

  it("C3: 2019 회차에 신고서 ⑤·⑦ 입력 → 통과 · 차감세액 130,046,000 (교재)", () => {
    const form = makeForm([
      prefilled("2015-01-19", 50_000_000),
      { ...filed("2019-05-03", 153_754_000, 153_754_000, 20_750_800), ...A_FARMLAND },
    ]);
    expect(validateStep(2, form)).toBeNull();
    const r = calcGiftTax(buildGiftTaxInput(form));
    const d = r.farmlandReductionDetail!;
    expect(r.computedTax - r.creditDetail.giftTaxCredit - d.reductionAmount).toBe(130_046_000);
  });

  it("C1: 첫 회차(2015, 앞 회차 없음·현행 한도)는 자동 채움 그대로 통과", () => {
    expect(validateStep(2, makeForm([prefilled("2015-01-19", 50_000_000)]))).toBeNull();
  });

  it("C11: 순서 무관 — 뒤 회차를 먼저 넣어도 차단", () => {
    const form = makeForm([prefilled("2019-05-03", 153_754_000), prefilled("2015-01-19", 50_000_000)]);
    expect(validateStep(2, form)).toContain("사전증여 1");
  });
});

describe("앞 회차 조건 경계", () => {
  const giftDate = "2024-05-01";
  it("C4: 앞 회차가 그 회차(2024.4.1.) 기준 10년 밖(2014.3.31.) → 통과 · 경계일(2014.4.1.)은 차단", () => {
    const form = makeForm([prefilled("2014-03-31", 30_000_000), prefilled("2024-04-01", 80_000_000)], { giftDate });
    expect(validateStep(2, form)).toBeNull();
    const onBoundary = makeForm([prefilled("2014-04-01", 30_000_000), prefilled("2024-04-01", 80_000_000)], { giftDate });
    expect(validateStep(2, onBoundary)).toContain("사전증여 2");
  });

  it("C5: 앞 회차가 다른 그룹·다른 §53 호(형제) → 통과", () => {
    const form = makeForm([prefilled("2020-01-01", 8_000_000, "sibling"), prefilled("2022-01-01", 80_000_000)], { giftDate });
    expect(validateStep(2, form)).toBeNull();
  });

  it("C6: 앞 회차가 다른 그룹·같은 §53 호(조부) → 차단", () => {
    const form = makeForm([prefilled("2020-01-01", 30_000_000, "grandparent"), prefilled("2022-01-01", 80_000_000)], { giftDate });
    expect(validateStep(2, form)).toContain("사전증여 2");
  });

  it("C7: 앞 회차가 조특법 특례 회차 → 통과", () => {
    const special: PriorGift = { ...filed("2020-01-01", 500_000_000, 0, 0), specialTreatmentType: "startup" };
    const form = makeForm([special, prefilled("2022-01-01", 80_000_000)], { giftDate });
    expect(validateStep(2, form)).toBeNull();
  });

  it("C10: 신고서 값 입력 회차(자동 채움 표시 없음)는 앞 회차가 있어도 통과", () => {
    const form = makeForm([prefilled("2020-01-01", 30_000_000), filed("2022-01-01", 80_000_000, 60_000_000, 7_000_000)], { giftDate });
    expect(validateStep(2, form)).toBeNull();
  });
});

describe("과거 §53 한도 시기·미성년 회차", () => {
  it("C8: 2013 부 단독 회차 자동 채움 → 차단 (직계존속 2014.1.1. 전 3천만원)", () => {
    const form = makeForm([prefilled("2013-06-30", 40_000_000)], { giftDate: "2016-07-01" });
    expect(validateStep(2, form)).toContain("2014.1.1.");
  });

  it("C9: 2015 기타친족 단독 회차 → 차단 (2016.1.1. 전 500만원)", () => {
    const form = makeForm([prefilled("2015-06-30", 8_000_000, "other_relative")], { giftDate: "2020-07-01", donor: "other_relative" });
    expect(validateStep(2, form)).toContain("2016.1.1.");
  });

  it("C15: 배우자 2007 회차 → 차단 (2008.1.1. 전 3억원)", () => {
    const form = makeForm([prefilled("2007-06-30", 400_000_000, "spouse")], { giftDate: "2016-07-01", donor: "spouse" });
    expect(validateStep(2, form)).toContain("2008.1.1.");
  });

  it("C13: 직계존속 회차 당시 미성년(주민등록번호 판정) → 차단", () => {
    // 2005.3.1. 출생 → 2020.1.1.에 만 14세(미성년), 금번 2024.5.1.에 만 19세(성년)
    const form = makeForm([prefilled("2020-01-01", 30_000_000)], {
      giftDate: "2024-05-01",
      doneeResidentNumber: "050301-3000000",
    });
    expect(validateStep(2, form)).toContain("미성년");
  });

  it("C14: 주민등록번호 없음·금번 성년 → 통과", () => {
    const form = makeForm([prefilled("2020-01-01", 30_000_000)], { giftDate: "2024-05-01", isMinorDonee: false });
    expect(validateStep(2, form)).toBeNull();
  });
});

describe("동시증여 추가 건의 사전증여도 같은 게이트", () => {
  it("추가 건(조부)의 2회차가 자동 채움 그대로·앞 회차 있음 → step 3 차단", () => {
    const main = makeForm([], { giftDate: "2024-05-01" });
    const sub = {
      ...main,
      donor: "grandparent" as const,
      giftItems: [{ id: "s", category: "cash", name: "현금", marketValue: 100_000_000 }],
      priorGifts: [prefilled("2018-01-01", 30_000_000, "grandparent"), prefilled("2020-01-01", 80_000_000, "grandparent")],
    };
    const form = { ...main, simultaneousGiftForms: [sub] } as unknown as FormState;
    expect(validateStep(3, form)).toContain("동시증여 건 1: 사전증여 2");
  });
});
