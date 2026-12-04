/**
 * 연도별 증여재산공제 — ④·⑧·⑫ 게이트(금번 증여일 하한 · 부칙 §10 · §53의2 · 호 술어 · 동시증여 동일일 · 성년 연령).
 * 계획: docs/00-pm/gift-deduction-by-year.plan.md §6
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { computeAutoMinor } from "@/lib/calc/gift-donee-minor";
import { MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { PRE_2000_GIFT_TAX_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { SPOUSE_BEFORE_2003_MISSING_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { SPOUSE_BEFORE_2003_OVER_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { otherGroupSamePoolPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { isDoneeMinorAtGift } from "@/lib/calc/prior-gift-deduction-perspective";
import { checkMarriageBirthGiftRule } from "@/lib/calc/prior-gift-marriage-birth-rule";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const cash: EstateItem = { id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 };

const form = (giftDate: string, donor: GiftDonorRelation, over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor,
  giftItems: [cash],
  ...over,
});
const sub = (giftDate: string, donor: GiftDonorRelation, over: Partial<GiftSubFormState> = {}): GiftSubFormState => {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  return { ...base, giftDate, donor, giftItems: [cash], ...over };
};

const body = (f: FormState) => {
  const [first, ...rest] = buildSimultaneousGiftInputs(f);
  return JSON.parse(JSON.stringify(rest.length ? { ...first, simultaneousGiftForms: rest } : first));
};
const zodIssues = (b: unknown) => {
  const r = giftSimultaneousRequestSchema.safeParse(b);
  return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};
/** ⑧ — 마법사의 「다음」·계산이 지나는 모든 단계의 첫 차단 사유 */
const fe8 = (f: FormState) => [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;

describe("[GDY-Q3] 금번 증여일 하한", () => {
  it("1999.12.31. 은 ⑧(Step 0·3)·⑫ 차단, 2000.1.1. 은 통과", () => {
    const before = form("1999-12-31", "father");
    expect(validateStep(0, before)).toBe(PRE_2000_GIFT_TAX_MESSAGE);
    expect(validateStep(3, before)).toBe(PRE_2000_GIFT_TAX_MESSAGE);
    expect(zodIssues(body(before))).toEqual([{ path: "giftDate", message: PRE_2000_GIFT_TAX_MESSAGE }]);
    const from = form("2000-01-01", "father");
    expect(fe8(from)).toBeNull();
    expect(zodIssues(body(from))).toEqual([]);
  });
});

describe("[GDY-Q2] 2002.12.31. 이전 배우자 공제액 (부칙 §10)", () => {
  it("2005 배우자: 공란 차단 · 「0」 통과·보존 · 5억 초과 차단", () => {
    const blank = form("2005-06-01", "spouse");
    expect(validateStep(3, blank)).toBe(SPOUSE_BEFORE_2003_MISSING_MESSAGE);
    expect(zodIssues(body(blank))).toEqual([
      { path: "deductionInput.spouseDeductedBefore2003", message: SPOUSE_BEFORE_2003_MISSING_MESSAGE },
    ]);

    const zero = form("2005-06-01", "spouse", { spouseDeductedBefore2003: "0" });
    expect(buildGiftTaxInput(zero).deductionInput.spouseDeductedBefore2003).toBe(0);
    expect(fe8(zero)).toBeNull();
    expect(zodIssues(body(zero))).toEqual([]);

    const over = form("2005-06-01", "spouse", { spouseDeductedBefore2003: "500,000,001" });
    expect(validateStep(3, over)).toBe(SPOUSE_BEFORE_2003_OVER_MESSAGE);
    expect(zodIssues(body(over)).map((i) => i.message)).toEqual([SPOUSE_BEFORE_2003_OVER_MESSAGE]);
  });

  it("④ → ⑫ → 엔진: 4억을 넣으면 공제 4억 (⑫가 값을 지우지 않는다)", () => {
    const parsed = giftSimultaneousRequestSchema.parse(
      body(form("2005-06-01", "spouse", { spouseDeductedBefore2003: "400,000,000" })),
    );
    expect(calcGiftTax(parsed as unknown as Parameters<typeof calcGiftTax>[0]).totalDeduction).toBe(400_000_000);
  });

  it.each(["2002-12-31", "2008-01-01"])("%s 배우자는 묻지 않고 ④가 남은 값을 싣지 않는다", (date) => {
    const f = form(date, "spouse", { spouseDeductedBefore2003: "900,000,000" });
    expect(buildGiftTaxInput(f).deductionInput.spouseDeductedBefore2003).toBeUndefined();
    expect(fe8(f)).toBeNull();
  });
});

describe("[GDY-Q4] §53의2 — 2024.1.1. 전", () => {
  it.each([
    ["marriageExemption", { marriageExemption: "100,000,000" }],
    ["birthExemption", { birthExemption: "100,000,000" }],
  ])("2023.12.31. %s 값이 남으면 ⑧·⑫ 차단, 2024.1.1. 은 통과", (field, over) => {
    const before = form("2023-12-31", "father", over);
    expect(validateStep(3, before)).toBe(MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE);
    expect(zodIssues(body(before))).toEqual([{ path: `deductionInput.${field}`, message: MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE }]);
    expect(fe8(form("2024-01-01", "father", over))).toBeNull();
    expect(zodIssues(body(form("2024-01-01", "father", over)))).toEqual([]);
  });

  it("값 없이 기공제액만 남으면 ④가 빼고 통과한다", () => {
    const f = form("2023-12-31", "father", { priorUsedMarriageBirthDeduction: "50,000,000" });
    expect(buildGiftTaxInput(f).deductionInput.priorUsedMarriageBirthDeduction).toBeUndefined();
    expect(fe8(f)).toBeNull();
    expect(zodIssues(body(f))).toEqual([]);
  });

  it("상속 사전증여도 같은 시행일 — ⑧·⑨ 공용 규칙", () => {
    const gift = (giftDate: string) => ({ giftDate, marriageBirthDeduction: 1, doneeRelation: "lineal_descendant" as const });
    expect(checkMarriageBirthGiftRule(gift("2023-12-31"))).toContain("2024.1.1. 전");
    expect(checkMarriageBirthGiftRule(gift("2024-01-01"))).toBeNull();
  });
});

describe("[GDY] 호 술어 — 다른 §47 그룹의 같은 호 사전증여 (§53 후단)", () => {
  const prior: PriorGift[] = [
    { giftDate: "2010-06-01", isHeir: false, giftAmount: 40_000_000, giftTaxPaid: 0, donor: "lineal_descendant" },
  ];
  it("금번이 2013.12.31. 부 증여면 직계비속 증여 회차도 같은 호, 2014.1.1. 부터는 아니다", () => {
    expect(otherGroupSamePoolPriorNeedsUsedDeduction(prior, "2013-12-31", "father", "")).toBe(40_000_000);
    expect(otherGroupSamePoolPriorNeedsUsedDeduction(prior, "2014-01-01", "father", "")).toBe(0);
  });
});

describe("[GDY] 동시증여 — 추가 건의 증여일은 첫 번째 건의 것", () => {
  const stale = form("2023-06-01", "father", {
    simultaneousGiftForms: [sub("2024-06-01", "grandparent", { marriageExemption: "100,000,000" })],
  });

  it("④가 덮어쓰고, ⑧은 덮어쓴 날짜로 검사한다", () => {
    expect(buildSimultaneousGiftInputs(stale).map((i) => i.giftDate)).toEqual(["2023-06-01", "2023-06-01"]);
    expect(validateStep(3, stale)).toBe(`동시증여 건 1: ${MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE}`);
    expect(zodIssues(body(stale))).toEqual([
      { path: "simultaneousGiftForms.0.deductionInput.marriageExemption", message: MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE },
    ]);
  });

  it("⑫ 직접 호출에서 날짜가 다르면 차단", () => {
    const ok = body(form("2023-06-01", "father", { simultaneousGiftForms: [sub("", "grandparent")] }));
    expect(zodIssues(ok)).toEqual([]);
    ok.simultaneousGiftForms[0].giftDate = "2023-06-02";
    expect(zodIssues(ok).map((i) => i.path)).toEqual(["simultaneousGiftForms.0.giftDate"]);
  });

  it("추가 건의 배우자 칸(2005)도 같은 술어", () => {
    const f = form("2005-06-01", "father", { simultaneousGiftForms: [sub("", "spouse")] });
    expect(validateStep(3, f)).toBe(`동시증여 건 1: ${SPOUSE_BEFORE_2003_MISSING_MESSAGE}`);
    expect(zodIssues(body(f)).map((i) => i.path)).toEqual(["simultaneousGiftForms.0.deductionInput.spouseDeductedBefore2003"]);
  });
});

describe("[GDY-Q6] 성년 연령 — 2013.7.1. 전 20세", () => {
  const RRN = "940101-1"; // 1994.1.1. 생

  it("만 19세: 2013.6.30. 은 미성년, 2013.7.1. 은 성년 (④ 자동판정·상속 사전증여 판정)", () => {
    expect(computeAutoMinor(RRN, "2013-06-30")).toBe(true);
    expect(computeAutoMinor(RRN, "2013-07-01")).toBe(false);
    expect(isDoneeMinorAtGift({ giftDate: "2013-06-30", birthDate: "1994-01-01" })).toBe(true);
    expect(isDoneeMinorAtGift({ giftDate: "2013-07-01", birthDate: "1994-01-01" })).toBe(false);
  });

  it("④ → 엔진: 2013.6.30. 19세 수증자는 공제 1,500만 · 7.1. 은 3천만", () => {
    const run = (date: string) => calcGiftTax(buildGiftTaxInput(form(date, "father", { doneeResidentNumber: RRN }))).totalDeduction;
    expect(run("2013-06-30")).toBe(15_000_000);
    expect(run("2013-07-01")).toBe(30_000_000);
  });
});

describe("[GDY-parity] ⑧ ↔ ⑫ — 날짜·관계·값 격자", () => {
  const DATES = ["1999-12-31", "2000-01-01", "2002-12-31", "2003-01-01", "2007-12-31", "2008-01-01", "2013-12-31", "2023-12-31", "2024-01-01"];
  const DONORS: GiftDonorRelation[] = ["father", "spouse", "lineal_descendant", "other_relative"];
  const grid = DATES.flatMap((date) =>
    DONORS.flatMap((donor) =>
      ["", "0", "100,000,000"].flatMap((marriage) =>
        ["", "0", "400,000,000", "600,000,000"].flatMap((spouseBefore) =>
          ["", "50,000,000"].map((priorUsedMb) => ({ date, donor, marriage, spouseBefore, priorUsedMb })),
        ),
      ),
    ),
  );

  it(`${grid.length}칸에서 차단 여부가 같다`, () => {
    const mismatches = grid.filter((c) => {
      const f = form(c.date, c.donor, {
        marriageExemption: c.marriage,
        spouseDeductedBefore2003: c.spouseBefore,
        priorUsedMarriageBirthDeduction: c.priorUsedMb,
      });
      return (fe8(f) === null) !== (zodIssues(body(f)).length === 0);
    });
    expect(mismatches).toEqual([]);
  });

  it("격자는 차단·통과를 모두 담는다 (구별력)", () => {
    const blocked = grid.filter((c) => fe8(form(c.date, c.donor, { marriageExemption: c.marriage, spouseDeductedBefore2003: c.spouseBefore })) !== null);
    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked.length).toBeLessThan(grid.length);
  });
});
