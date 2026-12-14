/**
 * 사전증여 ⑤·⑦ 자동 채움 — 다회차·2000.1.1. 전·미성년 회차 차단 anchor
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
  const base: PriorGift = { giftDate, giftAmount, donor, giftTaxPaid: 0, isHeir: false, sameDonorAsCurrent: true };
  return { ...base, ...buildPriorBaseTaxPrefillPatch(base) };
}

/** 신고서 값을 직접 입력한 회차 */
function filed(giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number, donor: GiftDonorRelation = "father"): PriorGift {
  return { giftDate, giftAmount, donor, giftTaxPaid: 0, isHeir: false, sameDonorAsCurrent: true, giftTaxBase, computedTax };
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
    const form = makeForm([prefilled("2014-03-31", 30_000_000), { ...prefilled("2024-04-01", 80_000_000), roundMarriageBirthDeduction: 0 }], { giftDate });
    expect(validateStep(2, form)).toBeNull();
    const onBoundary = makeForm([prefilled("2014-04-01", 30_000_000), { ...prefilled("2024-04-01", 80_000_000), roundMarriageBirthDeduction: 0 }], { giftDate });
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

describe("과거 §53 한도 시기 회차 — 증여일의 한도로 추정하므로 2000.1.1. 이후는 통과 (사용자 결정 2026-12-04)", () => {
  // [증여일, 금액, 증여자, ⑤, ⑦] — ⑤ = 금액 − 그 증여일의 §53 한도, ⑦ = ⑤ × 10%
  const rows: Array<[string, number, GiftDonorRelation, number, number, string]> = [
    ["2013-06-30", 40_000_000, "father", 10_000_000, 1_000_000, "2016-07-01"], // C8 직계존속 3천만원
    ["2015-06-30", 8_000_000, "other_relative", 3_000_000, 300_000, "2020-07-01"], // C9 기타친족 500만원
    ["2007-06-30", 400_000_000, "spouse", 100_000_000, 10_000_000, "2016-07-01"], // C15 배우자 3억원
    ["2000-01-01", 40_000_000, "father", 10_000_000, 1_000_000, "2008-07-01"], // 세율 경계일
  ];

  it.each(rows)("%s %i원 → ⑤·⑦ 자동 채움 통과", (date, amount, donor, base, tax, giftDate) => {
    const row = prefilled(date, amount, donor);
    expect(row).toMatchObject({ giftTaxBase: base, computedTax: tax, baseTaxPrefilled: true });
    expect(validateStep(2, makeForm([row], { giftDate, donor }))).toBeNull();
  });

  it.each([
    ["father", 60_000_000],
    ["other", 10_000_000], // 비친족(공제 없음)도 세율은 같은 시기 조건
  ] as const)("1999.12.31. %s 회차 → 차단 (§26 세율 2000.1.1. 개정 전)", (donor, amount) => {
    const form = makeForm([prefilled("1999-12-31", amount, donor)], { giftDate: "2008-07-01", donor });
    expect(validateStep(2, form)).toContain("2000.1.1.");
  });

  it("2014 전은 직계존속·직계비속이 같은 호 — 앞 직계존속 회차가 있는 2012 직계비속 회차는 차단", () => {
    const form = makeForm(
      [prefilled("2010-01-01", 20_000_000, "father"), prefilled("2012-01-01", 50_000_000, "lineal_descendant")],
      { giftDate: "2018-07-01" },
    );
    expect(validateStep(2, form)).toContain("사전증여 2");
  });

  it("2014 이후 직계비속 회차는 앞 직계존속 회차와 다른 호 → 통과", () => {
    const form = makeForm(
      [prefilled("2012-01-01", 20_000_000, "father"), prefilled("2017-01-01", 60_000_000, "lineal_descendant")],
      { giftDate: "2018-07-01" },
    );
    expect(validateStep(2, form)).toBeNull();
  });

  it("저장된 자동 채움 값이 증여일 기준 추정과 다르면 차단 (현행 한도로 채워 둔 이력)", () => {
    const stale: PriorGift = { ...prefilled("2013-06-30", 40_000_000), giftTaxBase: 0, computedTax: 0 };
    expect(validateStep(2, makeForm([stale], { giftDate: "2016-07-01" }))).toContain("다시");
  });

  it("2012 직계존속 회차 당시 미성년 → 당시 한도로 안내하고 차단", () => {
    const form = makeForm([prefilled("2012-01-01", 40_000_000)], {
      giftDate: "2018-07-01",
      doneeResidentNumber: "980301-1000000",
    });
    const msg = validateStep(2, form);
    expect(msg).toContain("1,500만원");
    expect(msg).toContain("3,000만원");
  });
});

describe("§55② 과세최저한 — 2004.1.1. 전 증여는 20만원 미만 (법률 제7010호 부칙 §2)", () => {
  it("과세표준 30만원: 2003.12.31. → ⑦ 30,000 · 2004.1.1. → ⑦ 0", () => {
    expect(prefilled("2003-12-31", 30_300_000)).toMatchObject({ giftTaxBase: 300_000, computedTax: 30_000 });
    expect(prefilled("2004-01-01", 30_300_000)).toMatchObject({ giftTaxBase: 300_000, computedTax: 0 });
  });

  it("과세표준 20만원 경계: 199,999 → 0 · 200,000 → 20,000", () => {
    expect(prefilled("2002-01-01", 30_199_999).computedTax).toBe(0);
    expect(prefilled("2002-01-01", 30_200_000).computedTax).toBe(20_000);
  });
});

describe("미성년 회차", () => {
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
