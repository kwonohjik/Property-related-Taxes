/**
 * 영리법인 유증 §3의2② — 배부표(⑩c/⑩d·*3)·별지 9호(㉙·㉞·㉟·㊳) 표시 anchor.
 *
 * 계획서 docs/00-pm/inheritance-corporate-bequest-exemption.plan.md PR-2.
 * 서식 대조(KoreanLaw 2026-11-30, 별지 9호 2024.3.22. 개정본): 「유증 등 재산가액」·「면제세액」은 번호 없는 줄,
 *   ㉟ = 면제분 납부세액(합계액), 납부할 세액 = ㉔ + ㉕ − ㉖ − ㉗ + ㉟ (+ 가산세).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-06-01";
const heirs: Heir[] = [
  { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true },
  {
    id: "daehan",
    relation: "corporate",
    name: "(주)대한",
    isHeir: false,
    isForProfit: true,
    shareholders: [
      { id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 },
      { id: "eul", relation: "lineal_descendant_of_heir", name: "을", shareRatio: 0.3 },
    ],
  },
];
const input: InheritanceTaxInput = {
  decedentType: "resident",
  deathDate: DEATH,
  estateItems: [
    {
      id: "e1",
      category: "real_estate_land",
      name: "토지",
      marketValue: 500_000_000,
      heirAllocations: [{ heirId: "daehan", amount: 500_000_000 }],
    },
  ],
  funeralExpense: 0,
  funeralIncludesBongan: false,
  debts: 0,
  preGiftsWithin10Years: [],
  heirs,
  deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: 500_000_000 },
  creditInput: { isFiledOnTime: true },
};
const result = calcInheritanceTax(input);

describe("배부표 — 유증분 면제는 증여세액공제(⑩c)가 아니다", () => {
  const table = buildSummaryTable(result, heirs);
  const row = (id: string) => table.rows.find((r) => r.rowId === id);
  it("⑩c 합계 0 · ⑩d 89,000,000 (영리법인 열)", () => {
    expect(row("row-10c-corpCredit")?.total ?? 0).toBe(0);
    expect(row("row-10d-corpBequest")?.total).toBe(89_000_000);
    expect(row("row-10d-corpBequest")?.perHeir["daehan"]).toBe(89_000_000);
  });
  it("*3 상속인등 과세표준상당액 = Σ납부의무자 열 (영리법인 유증분 제외)", () => {
    const r = row("row-s3-afterCorpGifts");
    const sum = Object.values(r?.perHeir ?? {}).reduce<number>((s, v) => s + (v ?? 0), 0);
    expect(r?.total ?? 0).toBe(sum);
  });
});

describe("별지 9호 — 영리법인 면제 블록", () => {
  const f = buildFilingForm9Data(result, heirs, DEATH);
  it("㉙ 0 · ㉞ 89,000,000 · ㉔ − ㉗ = 결정세액 0", () => {
    expect(f.values["㉙"]).toBe(0);
    expect(f.values["㉞"]).toBe(89_000_000);
    expect(f.values["㉔"] - f.values["㉗"]).toBe(result.finalTax);
  });
  it("유증 등 재산가액 5억 · ㉟ 면제분 납부세액 27,300,000 · ㊳ = ㉔ − ㉗ + ㉟", () => {
    expect(f.corporateBequestValue).toBe(500_000_000);
    expect(f.values["㉟"]).toBe(27_300_000);
    expect(f.values["㊳"]).toBe(f.values["㉔"] - f.values["㉗"] + f.values["㉟"]);
  });
});
