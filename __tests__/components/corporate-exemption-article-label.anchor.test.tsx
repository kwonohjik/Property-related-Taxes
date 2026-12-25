/**
 * 영리법인 유증 면제의 근거 표기 — 화면 과세 요약 · PDF 계산 내역 · 상속인별 집계표 ⑩d가 상속개시일로 같은 조문을 쓴다.
 *   2015.12.31. 이전 개시분 = 구 상증법 §3① 단서 · 2016.1.1. 이후 = §3의2②.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { InheritanceTaxSummaryCard } from "@/components/calc/results/inheritance/InheritanceTaxSummaryCard";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const heirs: Heir[] = [
  { id: "gap", relation: "child", name: "갑", birthDate: "1968-05-05", isHeir: true },
  {
    id: "corp",
    relation: "corporate",
    name: "(주)대한",
    isHeir: false,
    isForProfit: true,
    shareholders: [{ id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.3 }],
  },
];
const run = (deathDate: string) =>
  calcInheritanceTax({
    decedentType: "resident",
    deathDate,
    estateItems: [
      {
        id: "e1",
        category: "real_estate_land",
        name: "토지",
        marketValue: 2_000_000_000,
        heirAllocations: [{ heirId: "corp", amount: 2_000_000_000 }],
      },
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate, legateeAmountNonHeir: 2_000_000_000 },
    creditInput: { isFiledOnTime: true },
  });

describe("영리법인 면제 근거 표기 — 화면 = PDF", () => {
  it.each([
    ["2013-06-01", "구 §3① 단서", ""],
    ["2015-06-01", "구 §3① 단서", ", 구 상증령 §2의2① 비율"],
    ["2026-06-01", "§3의2②", ", 상증령 §3① 비율"],
  ])("%s → 「영리법인 면제 (%s)」", (d, article, ratio) => {
    const result = run(d);
    const label = `영리법인 면제 (${article})`;
    expect(buildInheritanceSummaryRows(result).filter((r) => r.label.startsWith("영리법인 면제"))).toEqual([
      { label, amount: 638_000_000, sign: "-" }, // 1,995,000,000 × 40% − 160,000,000
    ]);
    render(<InheritanceTaxSummaryCard result={result} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(buildSummaryTable(result, heirs).rows.find((r) => r.rowId === "row-10d-corpBequest")?.label).toBe(
      `영리법인 유증분 면제세액 (${article}${ratio})`,
    );
  });
});
