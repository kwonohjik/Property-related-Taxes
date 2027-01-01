/**
 * 상속세 「계산 단계」의 근거 조문·건수 표기 (2027-01-01 사양 14·16·17) — 세액은 바뀌지 않는다.
 *
 *  14 영리법인 면제를 뺀 한도는 §30③ 문언에 없는 계산이다 → 그 줄 근거와 적용 조문은 §30
 *  16 2003~2019년 개시분은 합계 한 줄로 계산하지만 문구의 건수는 입력한 재상속 재산 건수
 *  17 첫 줄 「산출세액 (할증 포함)」 근거는 §26(할증이 있으면 §27 도)
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const H = {
  a: { id: "a", relation: "child", name: "아들", birthDate: "1975-01-01" },
  g: { id: "g", relation: "legatee", name: "손녀", birthDate: "2000-01-01", isHeir: false, isGenerationSkipBeneficiary: true },
  co: { id: "co", relation: "corporate", name: "법인", isHeir: false, isForProfit: true },
} as unknown as Record<string, Heir>;

function run(split: Record<string, number>, credit: object = {}, deathDate = "2026-05-01") {
  const heirs = Object.keys(split).map((k) => H[k]);
  return calcInheritanceTax({
    decedentType: "resident", deathDate, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: [{
      id: "c", category: "cash", name: "현금", marketValue: Object.values(split).reduce((s, v) => s + v, 0),
      heirAllocations: Object.entries(split).map(([heirId, amount]) => ({ heirId, amount })),
    }],
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs },
    creditInput: { priorGifts: [], isFiledOnTime: true, ...credit },
  } as unknown as InheritanceTaxInput);
}

const prior = (date: string, taxPaid: number) => ({
  shortTermReinheritPriorDeathDate: date, shortTermReinheritTaxPaid: taxPaid,
});
const LIMIT_REF = "상증법 §30③";

describe("14 — 단기재상속 한도 줄의 근거", () => {
  it("영리법인 면제를 뺀 한도(면제 701,168,614 · 공제 138,831,386) → §30, §30③ 없음", () => {
    const r = run({ a: 5e8, co: 25e8 }, prior("2025-08-01", 9e8));
    expect([r.corporateExemption?.amount, r.creditDetail.shortTermReinheritCredit]).toEqual([701_168_614, 138_831_386]);
    const step = r.creditDetail.breakdown.find((b) => b.label.startsWith("공제 한도 적용"))!;
    expect(step.lawRef).toBe("상증법 §30");
    expect(r.creditDetail.appliedLaws).toContain("상증법 §30");
    expect(r.creditDetail.appliedLaws).not.toContain(LIMIT_REF);
    expect(r.appliedLaws).not.toContain(LIMIT_REF);
  });

  it("면제가 없으면 종전대로 §30③", () => {
    const r = run({ a: 30e8 }, { ...prior("2025-08-01", 9e8), foreignTaxPaid: 1e8, foreignInheritanceTaxBase: 10e8 });
    const step = r.creditDetail.breakdown.find((b) => b.label.startsWith("상증법 §30③ 한도 적용"))!;
    expect(step.lawRef).toBe(LIMIT_REF);
    expect(r.creditDetail.appliedLaws).toContain(LIMIT_REF);
  });
});

describe("16 — 재상속 재산 건수", () => {
  const assets = {
    ...prior("2016-10-01", 2e8),
    shortTermReinheritPriorEstateValue: 10e8,
    shortTermReinheritPriorTaxEquivalent: 1e8,
    shortTermReinheritAssets: [{ name: "토지", priorValue: 6e8 }, { name: "예금", priorValue: 4e8 }],
  };
  const label = (deathDate: string) =>
    run({ a: 20e8 }, assets, deathDate).creditDetail.breakdown.find((b) => b.label.startsWith("재상속분 안분"))!.label;

  it.each(["2016-12-01", "2018-06-01", "2019-12-31", "2020-01-01"])("%s 개시 · 재산 2건 → 「재산 2건」", (deathDate) => {
    expect(label(deathDate)).toContain("(재산 2건,");
  });
});

describe("17 — 첫 줄 「산출세액 (할증 포함)」 근거", () => {
  const first = (r: ReturnType<typeof run>) => r.creditDetail.breakdown[0];

  it("할증 없음 838,000,000 → §26", () => {
    expect(first(run({ a: 30e8 }))).toEqual({ label: "산출세액 (할증 포함)", amount: 838_000_000, lawRef: "상증법 §26" });
  });

  it("세대생략 할증 있음 → §26 · §27", () => {
    const r = run({ a: 20e8, g: 10e8 });
    expect(r.generationSkipSurcharge).toBeGreaterThan(0);
    expect(first(r)).toEqual({
      label: "산출세액 (할증 포함)", amount: 838_000_000 + r.generationSkipSurcharge, lawRef: "상증법 §26 · 상증법 §27",
    });
  });
});
