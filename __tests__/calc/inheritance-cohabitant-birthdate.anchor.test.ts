/**
 * 생년월일이 없는 동거가족은 상속인 카드처럼 계산 전에 막는다 — ⑧·1단계 진행·⑫가 같은 술어.
 * 종전에는 세 곳을 모두 지나 미성년자·연로자·장애인공제(§20①2호~4호)가 말없이 빠졌다. 태아는 대상이 아니다.
 * 동거가족에는 주민등록번호 칸이 없어 생년월일이 유일한 원천이다(사용자 결정 2a, 2026-12-31).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { CohabitantDependent, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2025-06-01";
const HEIRS: Heir[] = [{ id: "c1", relation: "child", name: "자녀", birthDate: "1980-01-01", gender: "male" }];
const MARK = "생년월일을 입력하세요";

const dep = (over: Partial<CohabitantDependent> = {}): CohabitantDependent => ({
  id: "d1",
  relation: "lineal_descendant",
  ...over,
});

const inputOf = (cohabitantDependents: CohabitantDependent[]) => ({
  decedentType: "resident" as const,
  deathDate: DEATH,
  estateItems: [{ id: "c", category: "cash" as const, name: "예금", marketValue: 3_000_000_000 }],
  funeralExpense: 0,
  funeralIncludesBongan: false,
  debts: 0,
  preGiftsWithin10Years: [],
  heirs: HEIRS,
  deductionInput: { heirs: HEIRS, cohabitantDependents },
  creditInput: { isFiledOnTime: true },
});

/** ⑧ 첫 오류 · 1단계 진행 오류 · ⑫ issue */
function gates(deps: CohabitantDependent[]) {
  const input = inputOf(deps);
  const fe = validateInheritanceTaxInput(input as unknown as InheritanceTaxInput);
  const form: FormState = { ...INITIAL_FORM, deathDate: DEATH, heirs: HEIRS, cohabitantDependents: deps };
  const step = collectStepErrors(0, form);
  const parsed = inheritanceTaxInputSchema.safeParse(input);
  const zod = parsed.success ? [] : parsed.error.issues;
  return { fe, step, zod };
}

describe("동거가족 생년월일 필수", () => {
  it("비우면 세 곳이 같은 문구로 막고, ⑫는 그 사람의 birthDate 경로를 가리킨다", () => {
    const { fe, step, zod } = gates([dep({ name: "손녀", birthDate: "2015-06-01" }), dep({ id: "d2", name: "동생", relation: "sibling" })]);
    const message = "동거가족 2번 「동생」의 생년월일을 입력하세요. 미성년자·연로자·장애인공제의 나이를 셉니다 (상증법 §20①2호~4호).";
    expect(fe).toBe(message);
    expect(step).toEqual([message]);
    expect(zod.map((i) => [i.path.join("."), i.message])).toEqual([
      ["deductionInput.cohabitantDependents.1.birthDate", message],
    ]);
  });

  it("장애인 기대여명을 직접 입력해도 생년월일이 없으면 막는다", () => {
    const { fe } = gates([dep({ relation: "sibling", isDisabled: true, gender: "male", lifeExpectancyOverride: 30 })]);
    expect(fe).toContain("동거가족 1번의 생년월일을 입력하세요");
  });

  it("격자 — 관계 × 생년월일 × 태아 × 장애: 세 곳의 판정이 같고, 태아가 아닌데 비었을 때만 막는다", () => {
    const relations = ["lineal_descendant", "lineal_ascendant", "sibling"] as const;
    for (const relation of relations)
      for (const birthDate of [undefined, "1950-01-01"])
        for (const isFetus of [undefined, true])
          for (const isDisabled of [undefined, true]) {
            // 태아는 생년월일·장애인 칸이 없고 직계존속일 수 없다(별도 술어)
            if (isFetus && (birthDate || isDisabled || relation === "lineal_ascendant")) continue;
            const over = { relation, birthDate, isFetus, isDisabled, gender: isDisabled ? ("male" as const) : undefined };
            const { fe, step, zod } = gates([dep(over)]);
            const expected = !birthDate && !isFetus;
            expect([!!fe?.includes(MARK), step.some((m) => m.includes(MARK)), zod.some((i) => i.message.includes(MARK))], JSON.stringify(over)).toEqual([
              expected,
              expected,
              expected,
            ]);
            if (!expected) expect([fe, step, zod], JSON.stringify(over)).toEqual([null, [], []]);
          }
  });
});
