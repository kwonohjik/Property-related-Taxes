/**
 * 상증법 §25② 상속세 과세최저한 — 상속개시일 기준.
 *   · 현행 §25②: 「과세표준이 50만원 미만이면 상속세를 부과하지 아니한다.」
 *   · 2003.1.1. 시행본(MST 51829) §25②: 「과세표준이 20만원 미만인 때에는 상속세를 부과하지 아니한다.」
 *   · 법률 제7010호(2003.12.30. 공포·2004.1.1. 시행) 부칙 §2: 「이 법은 이 법 시행후 상속이 개시되거나 증여하는 분부터 적용한다.」
 *   ⇒ 2004-01-01 이후 개시분 50만원 · 그 전 20만원. (KoreanLaw MCP 2026-12-20 확인)
 *
 * 공통 입력: 거주자 · 현금 · 장례비 미입력(최소 500만원 공제) · 일괄공제 5억 → 과세표준(최저한 적용 전) = 현금 − 505,000,000.
 *   (zz-probe 실측: 현금 10억 → 과세가액 995,000,000 · 공제 500,000,000 · 과세표준 495,000,000 — 2026·2003 개시 동일)
 */
import { describe, expect, it } from "vitest";

import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const C1: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };
const C2: Heir = { id: "c2", relation: "child", name: "자녀2", birthDate: "1972-01-01", isHeir: true };
const FIXED = 505_000_000; // 장례비 최소 500만원 + 일괄공제 5억

function inp(deathDate: string, raw: number, heirs: Heir[] = [C1], items?: EstateItem[]): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate,
    estateItems: items ?? [{ id: "e1", category: "cash", name: "현금", marketValue: FIXED + raw }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate },
    creditInput: { isFiledOnTime: true },
  };
}

const taxBaseStep = (r: ReturnType<typeof calcInheritanceTax>) => r.breakdown.find((b) => b.label === "과세표준");

describe("[TBM-INH] §25② 과세최저한 — 2004-01-01 이후 개시분 50만원", () => {
  it("TBM-INH-1 과세표준 499,999 → 0 · 산출세액 0 · 결정세액 0 · 산출근거 주석", () => {
    const r = calcInheritanceTax(inp("2026-05-21", 499_999));
    expect(r.taxableEstateValue - r.totalDeduction).toBe(499_999); // 전제
    expect(r.taxBase).toBe(0);
    expect(r.computedTax).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(r.totalTaxCredit).toBe(0);
    expect(r.creditDetail.filingCredit).toBe(0);
    expect(r.belowTaxBaseMinimum).toEqual({ rawTaxBase: 499_999, minimum: 500_000 });
    expect(taxBaseStep(r)?.amount).toBe(0);
    expect(taxBaseStep(r)?.note).toBe("50만원 미만(499,999) — 과세 없음");
    expect(r.appliedLaws).toContain("상증법 §25②");
  });

  it("TBM-INH-2 과세표준 정확히 500,000 → 과세(「미만」만 제외) · 산출세액 50,000", () => {
    const r = calcInheritanceTax(inp("2026-05-21", 500_000));
    expect(r.taxBase).toBe(500_000);
    expect(r.computedTax).toBe(50_000);
    expect(r.finalTax).toBeGreaterThan(0);
    expect(r.belowTaxBaseMinimum).toBeUndefined();
    expect(taxBaseStep(r)?.note).toBeUndefined();
  });

  it("TBM-INH-3 과세표준 0 → 그대로 0 · 과세최저한 echo·주석 없음", () => {
    const r = calcInheritanceTax(inp("2026-05-21", 0));
    expect(r.taxBase).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(r.belowTaxBaseMinimum).toBeUndefined();
    expect(taxBaseStep(r)?.note).toBeUndefined();
  });
});

describe("[TBM-INH] §25② 연혁 — 2003-12-31 개시분 20만원 · 2004-01-01 개시분 50만원", () => {
  it("TBM-INH-4 2003-12-31 · 199,999 → 0 · 주석 「20만원 미만」", () => {
    const r = calcInheritanceTax(inp("2003-12-31", 199_999));
    expect(r.taxBase).toBe(0);
    expect(r.computedTax).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(taxBaseStep(r)?.note).toBe("20만원 미만(199,999) — 과세 없음");
  });

  it("TBM-INH-5 2003-12-31 · 200,000 → 과세(산출세액 20,000)", () => {
    const r = calcInheritanceTax(inp("2003-12-31", 200_000));
    expect(r.taxBase).toBe(200_000);
    expect(r.computedTax).toBe(20_000);
    expect(r.belowTaxBaseMinimum).toBeUndefined();
  });

  it("TBM-INH-6 2003-12-31 · 499,999 → 과세(산출세액 49,999)", () => {
    const r = calcInheritanceTax(inp("2003-12-31", 499_999));
    expect(r.taxBase).toBe(499_999);
    expect(r.computedTax).toBe(49_999);
    expect(r.finalTax).toBeGreaterThan(0);
  });

  it("TBM-INH-7 2004-01-01 · 499,999 → 0", () => {
    const r = calcInheritanceTax(inp("2004-01-01", 499_999));
    expect(r.taxBase).toBe(0);
    expect(r.computedTax).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(r.belowTaxBaseMinimum).toEqual({ rawTaxBase: 499_999, minimum: 500_000 });
  });
});

describe("[TBM-INH] 하류 — 배부표·세대생략 할증·신고세액공제·표시", () => {
  it("TBM-INH-8 상속인 2명(배부표 경로) · 499,999 → Σ상속인별 결정세액 0 = 결정세액 0", () => {
    const r = calcInheritanceTax(inp("2026-05-21", 499_999, [C1, C2]));
    const a = r.heirAllocationResult!;
    expect(a).toBeDefined();
    expect(r.finalTax).toBe(0);
    const per = Object.values(a.perHeir);
    expect(per.length).toBe(2);
    expect(per.reduce((s, p) => s + p.finalTax, 0)).toBe(0);
    for (const p of per) {
      expect(p.computedTaxShare).toBe(0);
      expect(p.taxBaseShare).toBeGreaterThanOrEqual(0);
    }
  });

  it("TBM-INH-9 세대생략 수유자 · 499,999 → 할증 0 · 신고세액공제 0 · 결정세액 0", () => {
    const G = {
      id: "g", relation: "legatee", name: "손자", birthDate: "1995-01-01", isHeir: false, isGenerationSkipBeneficiary: true,
    } as unknown as Heir;
    const items = [
      { id: "a", category: "real_estate_apartment", name: "아파트", marketValue: FIXED, heirAllocations: [{ heirId: "c1", amount: FIXED }] },
      { id: "b", category: "cash", name: "현금", marketValue: 499_999, heirAllocations: [{ heirId: "g", amount: 499_999 }] },
    ] as EstateItem[];
    const r = calcInheritanceTax(inp("2026-05-21", 0, [C1, G], items));
    expect(r.taxableEstateValue - r.totalDeduction).toBe(499_999); // 전제(§24 한도 = 과세가액 − 유증 499,999 = 5억)
    expect(r.taxBase).toBe(0);
    expect(r.generationSkipSurcharge).toBe(0);
    expect(r.creditDetail.filingCredit).toBe(0);
    expect(r.finalTax).toBe(0);
    const per = Object.values(r.heirAllocationResult?.perHeir ?? {});
    expect(per.reduce((s, p) => s + p.finalTax, 0)).toBe(0);
  });

  it("TBM-INH-10 결과 요약(PDF 계산 내역) 과세표준 행에 과세최저한 안내", () => {
    const r = calcInheritanceTax(inp("2026-05-21", 499_999));
    const row = buildInheritanceSummaryRows(r).find((x) => x.label.startsWith("과세표준"));
    expect(row?.amount).toBe(0);
    expect(row?.label).toBe("과세표준 (상증법 §25② 과세최저한 50만원 미만(499,999) — 과세 없음)");
  });

  it("TBM-INH-11 별지9호 ㉑ 과세표준 0 · 신고서 항목 주석에 과세최저한 안내", () => {
    const r = calcInheritanceTax(inp("2026-05-21", 499_999));
    const f = buildFilingForm9Data(r, [C1], "2026-05-21");
    const row21 = f.leftRows.find((x) => x.number === "㉑");
    expect(row21?.amount).toBe(0);
    expect(row21?.note).toBe("상증법 §25② 과세최저한 50만원 미만(499,999) — 과세 없음");
  });
});
