/**
 * 동시증여 «추가 건»의 사전증여 ⑧ — 주 건(2·4단계)과 같은 검사를 추가 건에도 건다.
 * 계획: docs/00-pm/gift-same-donor-aggregation.plan.md §5 (PR-0)
 *
 * 종전: 추가 건 루프에 `missingPriorRoundInputs`·§53 후단 3종이 없어 「10년 내 기사용 공제」가
 * 공란이어도 통과했고, 엔진이 한도 전액을 다시 공제했다. ⑫는 추가 건에도 같은 필수 검사를 한다.
 */
import { describe, expect, it } from "vitest";

import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const DATE = "2023-02-02";

const cash = (marketValue: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue });

const prior = (over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2022-05-02",
  isHeir: false,
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  donor: "father",
  giftTaxBase: 50_000_000,
  computedTax: 5_000_000,
  ...over,
});

/** 추가 건 — 조부 → 같은 날 1억 */
const sub = (priors: PriorGift[], over: Partial<GiftSubFormState> = {}): GiftSubFormState =>
  ({
    ...INITIAL_FORM,
    giftDate: DATE,
    donor: "grandparent",
    giftItems: [cash(100_000_000)],
    priorGifts: priors,
    ...over,
  }) as GiftSubFormState;

/** 주 건 — 형제 → 1억 (추가 건과 §47 그룹·§53 호가 모두 다르다) */
const form = (s: GiftSubFormState): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor: "sibling",
  giftItems: [cash(100_000_000)],
  simultaneousGiftForms: [s],
});

const zodPaths = (f: FormState): string[] => {
  const [base, ...rest] = buildSimultaneousGiftInputs(f);
  const parsed = giftSimultaneousRequestSchema.safeParse(
    JSON.parse(JSON.stringify({ ...base, simultaneousGiftForms: rest })),
  );
  return parsed.success ? [] : parsed.error.issues.map((i) => i.path.join("."));
};

const subFinalTax = (f: FormState) => calcSimultaneousGifts(buildSimultaneousGiftInputs(f))[1].finalTax;

describe("[SP-1] 추가 건 §53 후단 — 「10년 내 기사용 공제」 공란 차단", () => {
  // 조부 건에 부(다른 동일인 · 같은 직계존속 호)의 사전증여 — 그 공제 5천만원은 같은 10년 한도
  const otherGroup = (priorUsedDeduction: string) => form(sub([prior()], { priorUsedDeduction }));

  it("다른 동일인·같은 §53 호", () => {
    expect(validateStep(3, otherGroup(""))).toMatch(/^동시증여 건 1: 다른 증여자\(같은 공제 구분\).*100,000,000원/);
  });

  it("공란이면 추가 건 세액이 낮게 나온다 (차단 이유)", () => {
    expect(subFinalTax(otherGroup(""))).toBe(6_305_000);
    expect(subFinalTax(otherGroup("50,000,000"))).toBe(12_610_000);
  });

  it("동일인 1천만원 미달 회차", () => {
    const f = form(sub([prior({ donor: "grandparent", sameDonorAsCurrent: true, giftAmount: 9_000_000, giftTaxBase: 0, computedTax: 0 })]));
    expect(validateStep(3, f)).toMatch(/^동시증여 건 1: 동일인 사전증여 합계 9,000,000원/);
  });

  it("증여자 사망 합산 제외 회차", () => {
    const f = form(sub([prior({ donor: "grandparent", sameDonorAsCurrent: true, donorDeceasedDate: "2022-12-01" })]));
    expect(validateStep(3, f)).toMatch(/^동시증여 건 1: 증여자 사망으로 합산되지 않는/);
  });

  it.each(["0", "50,000,000"])("긍정 짝: 기사용 공제 「%s」이면 통과", (v) => {
    expect(validateStep(3, otherGroup(v))).toBeNull();
  });

  it("긍정 짝: 사전증여가 없으면 통과", () => {
    expect(validateStep(3, form(sub([])))).toBeNull();
  });
});

describe("[SP-2] 추가 건 사전증여 회차 필수 입력 — ⑧ ↔ ⑫", () => {
  const sameDonor = (over: Partial<PriorGift>) => form(sub([prior({ donor: "grandparent", sameDonorAsCurrent: true, ...over })]));

  it.each([
    ["donor", { donor: undefined }, "증여자를 선택하세요"],
    ["giftTaxBase", { giftTaxBase: undefined }, "합산과세표준 ⑤"],
    ["computedTax", { computedTax: undefined }, "산출세액 ⑦"],
    ["additionalGenerationSkipSurcharge", { wasGenerationSkip: true }, "추가 할증세액 ⑫"],
  ] as const)("%s 누락 — ⑧ 차단 · ⑫ 같은 칸", (field, over, message) => {
    const f = sameDonor(over as Partial<PriorGift>);
    const error = validateStep(3, f);
    expect(error).toMatch(/^동시증여 건 1: 사전증여 1: /);
    expect(error).toContain(message);
    expect(zodPaths(f)).toContain(`simultaneousGiftForms.0.priorGiftsWithin10Years.0.${field}`);
  });

  it("§71 과세부분 농지가액 ㉯ 초과", () => {
    const f = sameDonor({ farmlandReductionApplied: true, farmlandReductionAmount: 1, farmlandTaxablePortion: 200_000_000 });
    expect(validateStep(3, f)).toMatch(/^동시증여 건 1: 사전증여 1: 과세부분 농지가액/);
  });

  it("긍정 짝: ⑤·⑦ 입력하면 ⑧·⑫ 통과", () => {
    const f = sameDonor({});
    expect(validateStep(3, f)).toBeNull();
    expect(zodPaths(f)).toEqual([]);
  });
});
