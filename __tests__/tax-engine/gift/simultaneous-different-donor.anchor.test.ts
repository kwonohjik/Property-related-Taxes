/**
 * 동시증여 — 관계가 같아도 «다른 사람»이면 건을 합치지 않고 상증령 §46①2호로 안분한다.
 * 계획: docs/00-pm/gift-same-donor-aggregation.plan.md §2·§6 Q-3
 *
 * 추가 건의 답은 «앞선 모든 같은 관계 그룹 건의 증여자와 다른 사람»이라는 뜻이다.
 * 부·모와 배우자는 묻지 않는다(§47② 동일인 · 이혼 부부는 범위 밖).
 */
import { describe, expect, it } from "vitest";

import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { clearDifferentDonorFlags } from "@/lib/calc/gift-same-donor-answer";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DATE = "2023-02-02";
const cash = (marketValue: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue });

const sub = (donor: GiftDonorRelation, different?: boolean): GiftSubFormState =>
  ({
    ...INITIAL_FORM,
    giftDate: DATE,
    donor,
    giftItems: [cash(100_000_000)],
    isDifferentDonorFromEarlier: different,
  }) as GiftSubFormState;

const form = (donor: GiftDonorRelation, subs: GiftSubFormState[]): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor,
  giftItems: [cash(100_000_000)],
  simultaneousGiftForms: subs,
});

/** ④ → ⑫ → 엔진 (route와 같은 순서) */
const calc = (f: FormState) => {
  const [base, ...rest] = buildSimultaneousGiftInputs(f);
  const parsed = giftSimultaneousRequestSchema.parse(JSON.parse(JSON.stringify({ ...base, simultaneousGiftForms: rest })));
  const { simultaneousGiftForms, ...first } = parsed;
  return calcSimultaneousGifts([first, ...(simultaneousGiftForms ?? [])] as unknown as GiftTaxInput[]);
};
const taxes = (f: FormState) => calc(f).map((r) => r.finalTax);
/** 동일인 병합은 엔진의 방어 동작 — ⑫는 그런 요청을 400으로 막으므로(gift.route.simultaneous-same-donor) ④ → 엔진만 */
const engine = (f: FormState) => calcSimultaneousGifts(buildSimultaneousGiftInputs(f));
const engineTaxes = (f: FormState) => engine(f).map((r) => r.finalTax);

describe("[SIM-D1] 계획 §2 동시증여 실측", () => {
  it.each([
    ["형 + 누나", "sibling" as const, 27_160_000, 9_215_000],
    ["친조부 + 외조부", "grandparent" as const, 25_220_000, 9_457_500],
  ])("%s", (_n, donor, merged, each) => {
    // 답이 없으면 순수 엔진은 종전대로 1건으로 병합한다
    expect(engineTaxes(form(donor, [sub(donor)]))).toEqual([merged]);
    expect(taxes(form(donor, [sub(donor, true)]))).toEqual([each, each]);
  });

  it("부·모는 답이 와도 병합한다", () => {
    expect(engine(form("father", [sub("mother", true)]))).toHaveLength(1);
  });

  it("세 건 — 다른 사람 건은 따로, 답 없는 건은 첫 건에 병합", () => {
    expect(calc(form("sibling", [sub("sibling", true), sub("sibling", true)]))).toHaveLength(3);
    expect(engine(form("sibling", [sub("sibling", true), sub("sibling")]))).toHaveLength(2);
  });
});

describe("[SIM-D2] ⑧", () => {
  it.each(["grandparent", "lineal_descendant", "sibling", "other_relative", "other"] as const)("%s — 미선택 차단 · 「같은 사람」 차단 · 「다른 사람」 통과", (donor) => {
    expect(validateStep(3, form(donor, [sub(donor)]))).toMatch(/^동시증여 건 1\(.*\): 현재 신고 건.*다른 사람인지 선택/);
    expect(validateStep(3, form(donor, [sub(donor, false)]))).toContain("한 건으로 합산해 입력하세요");
    expect(validateStep(3, form(donor, [sub(donor, true)]))).toBeNull();
  });

  it("배우자 · 배우자 — 답과 무관하게 차단", () => {
    expect(validateStep(3, form("spouse", [sub("spouse", true)]))).toContain("한 건으로 합산해 입력하세요");
  });

  // 한 건에 합친 이력을 상속세가 불러오면 다른 부모 몫까지 가산된다(상증법 §13① — 세액공제 리뷰 N-37)
  it.each([
    ["father", "mother"],
    ["mother", "father"],
  ] as const)("%s · %s — 답과 무관하게 차단 · 합친 이력을 상속세에서 불러오지 말라고 안내", (main, other) => {
    const m = validateStep(3, form(main, [sub(other, true)]));
    expect(m).toContain("한 건으로 합산해 입력하세요. 이렇게 합친 이력은 나중에 상속세 계산에서 불러오지 마세요");
  });
  it("같은 사람의 두 증여에는 그 안내가 없다", () => {
    expect(validateStep(3, form("sibling", [sub("sibling", false)]))).not.toContain("상속세 계산에서 불러오지");
  });

  it("세 번째 건은 앞의 추가 건과도 비교한다", () => {
    const f = form("sibling", [sub("sibling", true), sub("sibling")]);
    expect(validateStep(3, f)).toMatch(/^동시증여 건 2\(.*다른 사람인지 선택/);
  });

  it("다른 관계끼리는 묻지 않는다", () => {
    expect(validateStep(3, form("sibling", [sub("other")]))).toBeNull();
  });
});

describe("[SIM-D3] 답 지우기", () => {
  it("지정한 건부터 뒤의 답을 지운다", () => {
    const subs = [sub("sibling", true), sub("sibling", true), sub("sibling", false)];
    expect(clearDifferentDonorFlags(subs, 1).map((s) => s.isDifferentDonorFromEarlier)).toEqual([true, undefined, undefined]);
    expect(clearDifferentDonorFlags(subs, 0).map((s) => s.isDifferentDonorFromEarlier)).toEqual([undefined, undefined, undefined]);
  });
});
