/**
 * 상속인을 동거가족에 다시 넣으면 인적공제(§20①)가 두 번 계산된다 — ⑧·1단계 진행·⑫가 같은 술어로 막는다.
 * 생년월일이 같고, 성명이 같거나 어느 한쪽이 비어 있으면 같은 사람으로 본다(사용자 결정 2026-12-28).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { CohabitantDependent, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2025-06-01";
const BIRTH = "1955-01-01";
const heir = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id, relation, name: id, birthDate: "1980-01-01", gender: "male", ...over,
});
const dep = (over: Partial<CohabitantDependent> = {}): CohabitantDependent => ({
  id: "d1", relation: "lineal_ascendant", name: "부", birthDate: BIRTH, ...over,
});
const FATHER = heir("부", "lineal_ascendant", { birthDate: BIRTH, isDisabled: true });
const ESTATE = [{ id: "c", category: "cash" as const, name: "예금", marketValue: 2_000_000_000 }];

const inputOf = (heirs: Heir[], cohabitantDependents: CohabitantDependent[]) => ({
  decedentType: "resident" as const,
  deathDate: DEATH,
  estateItems: ESTATE,
  funeralExpense: 0,
  funeralIncludesBongan: false,
  debts: 0,
  preGiftsWithin10Years: [],
  heirs,
  deductionInput: { heirs, cohabitantDependents },
  creditInput: { isFiledOnTime: true },
});

/** 세 게이트의 결과 — [⑧, 1단계 진행, ⑫] 순서로 막았는가 */
function gates(heirs: Heir[], deps: CohabitantDependent[]) {
  const input = inputOf(heirs, deps);
  const v = validateInheritanceTaxInput(input as unknown as InheritanceTaxInput);
  const form: FormState = { ...INITIAL_FORM, deathDate: DEATH, heirs, cohabitantDependents: deps };
  const step = collectStepErrors(0, form);
  const parsed = inheritanceTaxInputSchema.safeParse(input);
  const zod = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  return { v, step, zod };
}
const MARK = "생년월일이 같고 성명이 같거나 비어 있어";
const blocked = (heirs: Heir[], deps: CohabitantDependent[]) => {
  const g = gates(heirs, deps);
  return [!!g.v?.includes(MARK), g.step.some((m) => m.includes(MARK)), g.zod.some((m) => m.includes(MARK))];
};
const ALL = [true, true, true];
const NONE = [false, false, false];

describe("상속인을 동거가족에 다시 넣은 입력", () => {
  it("생년월일과 성명이 같으면 세 곳이 같은 문구로 막는다", () => {
    const { v, step, zod } = gates([FATHER], [dep()]);
    const message =
      "동거가족 1번 「부」, 상속인 1번 「부」: 생년월일이 같고 성명이 같거나 비어 있어 같은 사람으로 봅니다. 같은 사람이면 동거가족에서 지우세요(인적공제는 상속인으로 한 번만 계산합니다). 다른 사람이면 양쪽에 서로 다른 성명을 입력하세요. (상증법 §20①)";
    expect(v).toBe(message);
    expect(step).toContain(message);
    expect(zod).toContain(message);
  });

  it("어느 한쪽이나 양쪽 성명이 비어 있으면 막는다 · 띄어쓰기만 다른 성명은 같은 성명이다", () => {
    expect(blocked([FATHER], [dep({ name: undefined })])).toEqual(ALL);
    expect(blocked([{ ...FATHER, name: undefined }], [dep()])).toEqual(ALL);
    expect(blocked([{ ...FATHER, name: " " }], [dep({ name: undefined })])).toEqual(ALL);
    expect(blocked([{ ...FATHER, name: "김 부" }], [dep({ name: "김부" })])).toEqual(ALL);
  });

  it("성명이 다르거나 생년월일이 다르면 막지 않는다", () => {
    expect(blocked([FATHER], [dep({ name: "장인" })])).toEqual(NONE);
    expect(blocked([FATHER], [dep({ birthDate: "1956-01-01" })])).toEqual(NONE);
  });

  it("빈 생년월일끼리는 같다고 보지 않는다", () => {
    const heirs = [{ ...FATHER, birthDate: undefined }];
    expect(blocked(heirs, [dep({ birthDate: undefined })])).toEqual(NONE);
    expect(blocked(heirs, [dep({ birthDate: "" })])).toEqual(NONE);
  });

  it("생년월일은 주민등록번호에서 나온 값으로 비교한다", () => {
    const rrn = { ...FATHER, birthDate: "1900-01-01", residentNumber: "550101-1234567" };
    expect(blocked([rrn], [dep()])).toEqual(ALL);
  });

  it("관계 값은 비교에 쓰지 않는다 — 대습 손녀(기타)와 동거가족 직계비속", () => {
    const sub = heir("손녀", "other", {
      birthDate: "2015-03-02", substituteGroupId: "g", substituteForRelation: "child", substituteRole: "descendant",
    });
    expect(blocked([sub], [dep({ relation: "lineal_descendant", name: "손녀", birthDate: "2015-03-02" })])).toEqual(ALL);
  });

  it("상속을 포기한 사람도 상속인이라 막는다", () => {
    const renounced = heir("자녀", "child", { isHeir: false, birthDate: "2010-05-05" });
    expect(blocked([heir("처", "spouse"), renounced], [dep({ relation: "lineal_descendant", name: "자녀", birthDate: "2010-05-05" })])).toEqual(ALL);
  });

  it("상속인이 아닌 후순위 친족·수유자 카드를 동거가족에 넣는 것은 정상 입력이다", () => {
    const child = heir("자녀", "child");
    const brother = heir("형제", "sibling", { birthDate: BIRTH });
    expect(blocked([child, brother], [dep({ relation: "sibling", name: "형제" })])).toEqual(NONE);
    const mother = heir("모", "lineal_ascendant", { birthDate: BIRTH });
    expect(blocked([child, mother], [dep({ name: "모" })])).toEqual(NONE);
    const grand = heir("손자", "legatee", { birthDate: "2012-01-01", legateeKinship: "other_relative" });
    expect(blocked([child, grand], [dep({ relation: "lineal_descendant", name: "손자", birthDate: "2012-01-01" })])).toEqual(NONE);
  });
});
