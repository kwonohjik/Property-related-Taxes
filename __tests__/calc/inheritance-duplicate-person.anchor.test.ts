/**
 * ㊸ — 상속인 카드끼리·동거가족끼리 같은 사람을 두 번 넣으면 인적공제(§20)·배분이 두 번 셈된다 → 계산 차단(⑧·⑫·1단계 진행).
 * 같은 사람: 생년월일이 같고 성명이 같거나 어느 한쪽이 빔. 주민등록번호(13자리·여권번호)가 둘 다 있으면 번호로 판정.
 * 대습상속 카드와 겹치면 막지 않고 결과에 경고.
 */
import { describe, it, expect } from "vitest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { CohabitantDependent, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2025-03-04";
const H = (id: string, over: Partial<Heir> = {}): Heir => ({ id, relation: "child", birthDate: "2015-03-03", gender: "male", ...over });
const SPOUSE: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1975-05-05", gender: "female" };
const SUB = (id: string, over: Partial<Heir> = {}): Heir =>
  H(id, { relation: "other", substituteGroupId: "subst-1", substituteForRelation: "child", substituteRole: "descendant", ...over });
const D = (id: string, over: Partial<CohabitantDependent> = {}): CohabitantDependent => ({
  id,
  relation: "sibling",
  birthDate: "2012-02-02",
  ...over,
});

const inputOf = (heirs: Heir[], cohabitantDependents?: CohabitantDependent[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 2_400_000_000 }],
    heirs,
    deductionInput: { heirs, cohabitantDependents },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  }) as unknown as InheritanceTaxInput;

/** ⑧·1단계 진행·⑫ 세 곳의 차단 문구 — 「같은 사람」 문구만 */
function blocks(heirs: Heir[], deps?: CohabitantDependent[]) {
  const fe = validateInheritanceTaxInput(inputOf(heirs, deps));
  const step = collectStepErrors(0, { ...INITIAL_FORM, deathDate: DEATH, heirs, cohabitantDependents: deps });
  const parsed = inheritanceTaxInputSchema.safeParse(inputOf(heirs, deps));
  const zod = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  const pick = (list: (string | null)[]) => list.filter((m): m is string => !!m && m.includes("같은 사람"));
  return { fe: pick([fe]), step: pick(step), zod: pick(zod) };
}
const expectBlocked = (heirs: Heir[], deps?: CohabitantDependent[]) => {
  const r = blocks(heirs, deps);
  expect(r.fe).toHaveLength(1);
  expect(r.step).toEqual(r.fe);
  expect(r.zod).toContain(r.fe[0]);
  return r.fe[0];
};
const expectPass = (heirs: Heir[], deps?: CohabitantDependent[]) =>
  expect(blocks(heirs, deps)).toEqual({ fe: [], step: [], zod: [] });
const warningsOf = (heirs: Heir[]) =>
  calcInheritanceTax(inputOf(heirs)).warnings.filter((w) => w.includes("같은 사람"));

describe("상속인 카드끼리", () => {
  it("생년월일·성명이 같은 자녀 두 장 — 막고, 옛 이력도 다시 계산할 때 같은 문구로 막는다", () => {
    const message = expectBlocked([H("a", { name: "홍길동" }), H("b", { name: "홍 길동" })]);
    expect(message).toContain("1번");
    expect(message).toContain("2번");
    expect(message).toContain("생년월일");
  });

  it("성명이 한쪽·양쪽 비면 생년월일만으로 같은 사람, 성명이 다르면(쌍둥이) 다른 사람", () => {
    expectBlocked([H("a", { name: "일" }), H("b")]);
    expectBlocked([H("a"), H("b")]);
    expectPass([H("a", { name: "일" }), H("b", { name: "이" })]);
  });

  it("생년월일이 빈 카드는 비교하지 않는다", () => {
    expectPass([H("a", { birthDate: undefined }), H("b", { birthDate: undefined })]);
  });

  it("주민등록번호가 둘 다 있으면 번호로 — 다르면 다른 사람, 같으면 성명이 달라도 같은 사람", () => {
    expectPass([H("a", { residentNumber: "150303-3000001" }), H("b", { residentNumber: "150303-3000002" })]);
    const message = expectBlocked([
      H("a", { name: "일", residentNumber: "150303-3000001" }),
      H("b", { name: "이", residentNumber: "1503033000001" }),
    ]);
    expect(message).toContain("주민등록번호");
  });

  it("번호가 한쪽에만 있으면 생년월일·성명으로 · 여권번호도 둘 다면 번호로", () => {
    expectBlocked([H("a", { residentNumber: "150303-3000001" }), H("b")]);
    expectPass([H("a", { residentNumber: "M12345678" }), H("b", { residentNumber: "M87654321" })]);
    expectBlocked([H("a", { residentNumber: "M12345678" }), H("b", { residentNumber: "m12345678" })]);
  });

  it("수유자 카드도 본다(한 사람 = 카드 하나), 영리법인은 보지 않는다", () => {
    expectBlocked([H("a", { name: "일" }), H("b", { relation: "legatee", name: "일" })]);
    expectPass([
      H("a"),
      { id: "c1", relation: "corporate", name: "법인" },
      { id: "c2", relation: "corporate", name: "법인" },
    ]);
  });

  it("대습상속 카드와 겹치면 막지 않고 결과에 경고한다", () => {
    const heirs = [H("a", { name: "일" }), SUB("b", { name: "일" })];
    expectPass(heirs);
    expect(warningsOf(heirs)).toHaveLength(1);
    expect(warningsOf(heirs)[0]).toContain("확인 필요");
  });

  it("대습 카드가 끼어 있어도 나머지 두 장이 같으면 막는다", () => {
    expectBlocked([SUB("s1"), H("a"), H("b")]);
  });

  it("겹치지 않으면 경고도 없다", () => {
    expect(warningsOf([H("a", { name: "일" }), SUB("b", { name: "이" })])).toEqual([]);
  });
});

describe("동거가족끼리", () => {
  it("생년월일이 같고 성명이 같거나 빔 — 막는다", () => {
    const message = expectBlocked([SPOUSE], [D("d1", { name: "동생" }), D("d2")]);
    expect(message).toContain("동거가족 1번");
    expect(message).toContain("2번");
  });

  it("성명이 다르거나 생년월일이 비면 지나간다", () => {
    expectPass([SPOUSE], [D("d1", { name: "일" }), D("d2", { name: "이" })]);
    expectPass([SPOUSE], [D("d1", { birthDate: undefined }), D("d2", { birthDate: undefined })]);
  });
});
