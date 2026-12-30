/**
 * 「배우자」 카드 2장 차단 (사용자 결정 2026-12-31 — 중혼 포함) — ⑧·1단계 진행·⑫(Route 400)가 같은 술어.
 * 종전에는 엔진이 첫 배우자 카드만 읽어 둘째가 조용히 빠졌고, 첫 카드가 포기하면 지분은 둘째·공제는 첫 카드를 읽었다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { MULTIPLE_SPOUSE_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import type { Heir, HeirAllocation, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2025-06-01";
const S: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1960-05-05", gender: "female" };
const S2: Heir = { id: "s2", relation: "spouse", name: "배우자둘", birthDate: "1962-06-06", gender: "female" };
const A: Heir = { id: "a", relation: "child", name: "일", birthDate: "1990-03-03", gender: "male" };
const B: Heir = { id: "b", relation: "child", name: "이", birthDate: "1992-04-04", gender: "male" };

const inputOf = (heirs: Heir[], heirAllocations?: HeirAllocation[], deductionHeirs: Heir[] = heirs): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 3_000_000_000, heirAllocations }],
    heirs,
    deductionInput: { heirs: deductionHeirs },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  }) as unknown as InheritanceTaxInput;

const stepOf = (heirs: Heir[]) => collectStepErrors(0, { ...INITIAL_FORM, deathDate: DEATH, heirs });
const zodOf = (input: InheritanceTaxInput) => {
  const parsed = inheritanceTaxInputSchema.safeParse(input);
  return parsed.success ? [] : parsed.error.issues;
};
const expectBlocked = (heirs: Heir[], allocations?: HeirAllocation[]) => {
  const input = inputOf(heirs, allocations);
  expect(validateInheritanceTaxInput(input)).toBe(MULTIPLE_SPOUSE_MESSAGE);
  expect(stepOf(heirs)).toContain(MULTIPLE_SPOUSE_MESSAGE);
  expect(zodOf(input).map((i) => i.message)).toContain(MULTIPLE_SPOUSE_MESSAGE);
};
const expectNoSpouseIssue = (heirs: Heir[]) => {
  const input = inputOf(heirs);
  expect(validateInheritanceTaxInput(input)).not.toBe(MULTIPLE_SPOUSE_MESSAGE);
  expect(stepOf(heirs)).not.toContain(MULTIPLE_SPOUSE_MESSAGE);
  expect(zodOf(input).map((i) => i.message)).not.toContain(MULTIPLE_SPOUSE_MESSAGE);
};

describe("「배우자」 카드 2장 차단", () => {
  it("T1 배우자 1 + 자녀 2 — 통과, 결정세액 불변", () => {
    const heirs = [S, A, B];
    expect(validateInheritanceTaxInput(inputOf(heirs))).toBeNull();
    expect(stepOf(heirs)).toEqual([]);
    expect(zodOf(inputOf(heirs))).toEqual([]);
    expect(calcInheritanceTax(inputOf(heirs)).finalTax).toBe(314_002_857);
  });

  it("T2 배우자 2 + 자녀 2 — 세 곳이 같은 문구, ⑫ path · Route 400", async () => {
    const heirs = [S, S2, A, B];
    expectBlocked(heirs);
    expect(zodOf(inputOf(heirs)).find((i) => i.message === MULTIPLE_SPOUSE_MESSAGE)?.path).toEqual(["heirs", 1, "relation"]);
    const res = await POST(
      new NextRequest("http://localhost/api/calc/inheritance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(inputOf(heirs)),
      }),
    );
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("「배우자」 카드가 2장 이상");
  });

  it("T2-b deductionInput.heirs에만 배우자가 둘이어도 ⑫가 막는다", () => {
    const issues = zodOf(inputOf([S, A, B], undefined, [S, S2, A, B])).filter((i) => i.message === MULTIPLE_SPOUSE_MESSAGE);
    expect(issues.map((i) => i.path)).toEqual([["deductionInput", "heirs", 1, "relation"]]);
  });

  it("T3 배우자 2만", () => expectBlocked([S, S2]));

  it("T4 첫 배우자 상속포기 + 둘째에게 배분 — 포기 표시와 관계없이 센다", () =>
    expectBlocked([{ ...S, isHeir: false }, S2, A, B], [{ heirId: "s2", amount: 1_200_000_000 }]));

  it("T5 둘째 배우자에게 배분 — 「수유자로 바꾸세요」가 아니라 배우자 문구", () =>
    expectBlocked([S, S2, A, B], [{ heirId: "s2", amount: 1_200_000_000 }]));

  it("T6 배우자 1 + 대습 배우자(며느리·사위) — 새 문구 없음", () =>
    expectNoSpouseIssue([
      S,
      A,
      {
        id: "d",
        relation: "other",
        name: "며느리",
        birthDate: "1991-01-01",
        gender: "female",
        substituteGroupId: "subst-1",
        substituteForRelation: "child",
        substituteRole: "spouse",
      },
    ]));

  it("T7 배우자 1 + 수유자 + 「기타」 — 새 문구 없음", () =>
    expectNoSpouseIssue([
      S,
      A,
      { id: "l", relation: "legatee", name: "지인", birthDate: "1970-01-01", gender: "male", legateeKinship: "none" },
      { id: "o", relation: "other", name: "사위", birthDate: "1988-01-01", gender: "male", isHeir: false },
    ]));

  it("T8 같은 사람을 배우자로 두 번 — ⑧은 배우자 문구, 1단계는 두 문구 모두", () => {
    const heirs = [S, { ...S, id: "s-dup" }, A];
    expect(validateInheritanceTaxInput(inputOf(heirs))).toBe(MULTIPLE_SPOUSE_MESSAGE);
    const step = stepOf(heirs);
    expect(step).toContain(MULTIPLE_SPOUSE_MESSAGE);
    expect(step.some((m) => m.includes("같은 사람"))).toBe(true);
  });
});
