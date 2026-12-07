import { describe, it, expect } from "vitest";
import {
  evaluatePresumedItem,
  presumedEraIssue,
} from "@/lib/tax-engine/presumed-inheritance";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { sumPresumedItems } from "@/lib/stores/inheritance-summary";
import type {
  InheritanceTaxInput,
  PresumedInheritanceItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * §15 상속추정 — 상속개시일별 시기 구분 (KoreanLaw 시행본·부칙 실독 2026-12-07).
 *
 * - 상증령 §11④ 「적은 금액을 차감한 금액」: 대통령령 제17828호(2002.12.30.) 부칙 §2 → 2003.1.1. 이후 상속개시분.
 *   그 전 문언(MST 60450 · 2002.1.1. 시행본)은 「미달하는 경우에는 … 추정하지 아니한다」뿐 → 기준 이상이면 미소명 전액.
 * - 상증령 §11① 「1년 또는 2년 이내」: 대통령령 제17039호(2000.12.29.) 부칙 §2 → 2001.1.1. 이후 상속개시분.
 *   2000.1.1. 시행본(MST 60437)은 1년 이내 금액만 정함 → 2000.12.31. 이전은 계산하지 않는다(⑧·⑫·단계 진행 차단).
 *
 * 교재 「상속개시일 전 처분재산 등에 대한 상속추정금액 계산사례」 1의 「2002.12.31. 이전」 열 (단위 백만원).
 */
const M = 1_000_000;
const item = (y1: number, verified: number): PresumedInheritanceItem => ({
  id: "p1",
  category: "real_estate",
  amountWithin1Y: y1 * M,
  amountWithin2Y: 0,
  verifiedUseAmount: verified * M,
});

describe("§15 2003.1.1. 경계 — 기준금액 차감 여부", () => {
  it.each([
    // [처분, 미소명, 2002.12.31. 이전, 2003.1.1. 이후]
    [900, 160, 0, 0],
    [900, 200, 200, 20],
    [2400, 170, 0, 0],
    [2400, 320, 320, 120],
  ])("교재 사례 1 — 처분 %i · 미소명 %i → 이전 %i / 이후 %i", (disposal, unverified, before, after) => {
    const it = item(disposal, disposal - unverified);
    expect(evaluatePresumedItem(it, "2002-12-31").addedAmount).toBe(before * M);
    expect(evaluatePresumedItem(it, "2003-01-01").addedAmount).toBe(after * M);
  });

  it("미소명 = 기준금액이면 「미달」이 아니므로 2003 전은 전액, 2003 후는 0", () => {
    const it = item(900, 720); // 미소명 180 = 기준 180
    expect(evaluatePresumedItem(it, "2002-12-31").addedAmount).toBe(180 * M);
    expect(evaluatePresumedItem(it, "2003-01-01").addedAmount).toBe(0);
  });

  it("echo — baseDeductionApplied·기준금액은 경계 양쪽에서 같은 값, 차감 표시만 다르다", () => {
    const it = item(900, 700);
    const before = evaluatePresumedItem(it, "2002-12-31");
    const after = evaluatePresumedItem(it, "2003-01-01");
    expect([before.baseDeductionApplied, after.baseDeductionApplied]).toEqual([false, true]);
    expect([before.baseDeduction, after.baseDeduction]).toEqual([180 * M, 180 * M]);
    expect(before.breakdown.some((b) => b.label.includes("차감하지 않음") && b.amount === 0)).toBe(true);
  });

  it("상속개시일 미입력(화면 입력 중)은 현행 산식 — 사이드바 합계도 같은 상속개시일을 따른다", () => {
    const it = item(900, 700);
    expect(evaluatePresumedItem(it).addedAmount).toBe(20 * M);
    expect(sumPresumedItems([it], "2002-06-30")).toBe(200 * M);
    expect(sumPresumedItems([it])).toBe(20 * M);
  });

  it("엔진 본체(calcInheritanceTax)가 상속개시일을 넘긴다 — 2002년 사망은 200, 2003년 사망은 20", () => {
    const run = (deathDate: string) => {
      const heir = { id: "h1", relation: "child", name: "자녀", birthDate: "1970-01-01" };
      const input = {
        decedentType: "resident",
        deathDate,
        estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 100_000_000 }],
        presumedItems: [item(900, 700)],
        heirs: [heir],
        preGiftsWithin10Years: [],
        funeralExpense: 0,
        funeralIncludesBongan: false, // ⑫ Zod default — 엔진 직접 호출이라 직접 싣는다
        debts: 0,
        deductionInput: { heirs: [heir], deathDate },
        creditInput: { isFiledOnTime: true },
      } as unknown as InheritanceTaxInput;
      return calcInheritanceTax(input).presumedInheritanceDetail?.total;
    };
    expect(run("2002-07-01")).toBe(200 * M);
    expect(run("2003-07-01")).toBe(20 * M);
  });
});

describe("§15 2001.1.1. 지원 하한 — ⑧·⑫·단계 진행이 같은 술어", () => {
  const heir = { id: "h1", relation: "child", name: "자녀", birthDate: "1970-01-01" };
  const input = (deathDate: string, presumed: PresumedInheritanceItem[]) =>
    ({
      decedentType: "resident",
      deathDate,
      estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 100_000_000 }],
      presumedItems: presumed,
      heirs: [heir],
      preGiftsWithin10Years: [],
      funeralExpense: 0,
      debts: 0,
      deductionInput: { heirs: [heir] },
      creditInput: { isFiledOnTime: true },
    }) as unknown as InheritanceTaxInput;
  const zodIssue = (v: InheritanceTaxInput) => {
    const r = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(v)));
    return r.success ? [] : r.error.issues.filter((i) => i.path.join(".") === "presumedItems").map((i) => i.message);
  };
  const step1 = (deathDate: string, presumed: PresumedInheritanceItem[]) =>
    collectStepErrors(1, {
      ...INITIAL_FORM,
      deathDate,
      estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 100_000_000 }],
      presumedItems: presumed,
    } as unknown as typeof INITIAL_FORM);

  it("2000.12.31. 상속개시 + 상속추정 항목 → 세 곳 모두 같은 문구로 차단", () => {
    const msg = presumedEraIssue("2000-12-31", 1);
    expect(msg).toContain("2000.12.31. 이전");
    expect(validateInheritanceTaxInput(input("2000-12-31", [item(900, 700)]))).toBe(msg);
    expect(zodIssue(input("2000-12-31", [item(900, 700)]))).toEqual([msg]);
    expect(step1("2000-12-31", [item(900, 700)])).toContain(msg);
  });

  it("구별력 — 2001.1.1. 상속개시이거나 상속추정 항목이 없으면 막지 않는다", () => {
    expect(presumedEraIssue("2001-01-01", 1)).toBeNull();
    expect(presumedEraIssue("2000-12-31", 0)).toBeNull();
    expect(validateInheritanceTaxInput(input("2001-01-01", [item(900, 700)]))).toBeNull();
    expect(validateInheritanceTaxInput(input("2000-12-31", []))).toBeNull();
    expect(zodIssue(input("2001-01-01", [item(900, 700)]))).toEqual([]);
    expect(inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input("2001-01-01", [item(900, 700)])))).success).toBe(true);
    expect(step1("2001-01-01", [item(900, 700)])).toEqual([]);
  });
});
