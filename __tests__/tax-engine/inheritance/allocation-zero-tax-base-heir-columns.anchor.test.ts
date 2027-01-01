/**
 * 상속인별 배부 — 상속세 과세표준이 0원이면 상속인별 ⑥ 과세표준 칸(㉠ 직접배부·㉡ 간접배부·㉢ 과세표준상당액·*3)도 0원.
 *
 * 결함(2026-12-20 사용자 수정 지시): 과세표준(result.taxBase)이 0인데 상속인·영리법인·비상속인에게 사전증여가 있으면
 *   집계표 ㉢ 합계(= 과세표준 0)·*3 합계(0)는 0인데 상속인 열에는 증여 과세표준이 그대로 남았다(Σ열 ≠ 합계).
 *   과세표준 0이 되는 경로: (1) §25② 과세최저한(50만원 미만) (2) §24 단서(과세가액 5억원 이하 — 가산 증여재산을
 *   종합한도에서 빼지 않아 공제가 과세가액 전부를 덮음).
 * 사용자 결정(선택지 a): 배부할 과세표준이 없으므로 상속인별 ㉠·㉢(·*3)을 0으로 한다 — Σ열 = 합계(0).
 *   증여 과세표준 자체는 perHeir.priorGiftTaxBase echo로 보존한다(증여세액공제 카드 「증여재산 과세표준」).
 *   음수 간접배부로 맞추는 방식은 2026-12-13 결정(allocation-zero-tax-base-no-negative.anchor)으로 금지.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import { INH } from "@/lib/tax-engine/legal-codes";
import type { InheritanceTaxInput, Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const C1: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };
const C2: Heir = { id: "c2", relation: "child", name: "자녀2", birthDate: "1972-01-01", isHeir: true };
const MSA: Heir = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] };
const DIL: Heir = { id: "d", name: "며느리", relation: "other", birthDate: "1977-01-01", gender: "female", isHeir: false };

function inp(cash: number, gifts: PriorGift[], heirs: Heir[]): InheritanceTaxInput {
  const death = "2026-05-21";
  return {
    decedentType: "resident",
    deathDate: death,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: cash }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, deathDate: death },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}

const heirGift = (o: Partial<PriorGift>): PriorGift => ({
  giftDate: "2022-01-10",
  giftAmount: 50_300_000,
  giftTaxPaid: 0,
  isHeir: true,
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  doneeId: "c1",
  ...o,
});

const ROWS = ["row-6a-direct", "row-6b-indirect", "row-6c-total", "row-s3-afterCorpGifts"] as const;

function expectColumnsMatchTotals(r: ReturnType<typeof calcInheritanceTax>, heirs: Heir[]) {
  const table = buildSummaryTable(r, heirs);
  for (const rowId of ROWS) {
    const row = table.rows.find((x) => x.rowId === rowId);
    expect(row, rowId).toBeDefined();
    const cells = Object.values(row!.perHeir).map((v) => v ?? 0);
    for (const v of cells) expect(v, `${rowId} 열 음수`).toBeGreaterThanOrEqual(0);
    const sum = cells.reduce((s, v) => s + v, 0);
    expect(sum, `${rowId} Σ열 = 합계`).toBe(row!.total ?? 0);
  }
  // *5 부담비율 — 분모 0이면 상속인 열이 모두 0이므로 합계도 0(종전 1.0 고정)
  const s5 = table.rows.find((x) => x.rowId === "row-s5-burdenRatio");
  expect(s5?.total).toBe(0);
  for (const v of Object.values(s5!.perHeir)) expect(v ?? 0).toBe(0);
  const perHeir = Object.values(r.heirAllocationResult!.perHeir);
  for (const p of perHeir) {
    expect(p.directTaxBaseShare).toBe(0);
    expect(p.indirectTaxBaseShare).toBe(0);
    expect(p.taxBaseShare).toBe(0);
    expect(p.finalTax).toBe(0);
  }
  expect(r.finalTax).toBe(0);
  expect(perHeir.reduce((s, p) => s + p.finalTax, 0)).toBe(0);
}

describe("과세표준 0원 × 사전증여 — 상속인별 ⑥ 칸 Σ열 = 합계(0)", () => {
  it("(1) §25② 과세최저한 — 현금 455,000,000 + 자녀1 증여 50,300,000(증여 과세표준 300,000)", () => {
    const heirs = [C1, C2];
    const r = calcInheritanceTax(inp(455_000_000, [heirGift({})], heirs));
    expect(r.taxBase).toBe(0);
    expect(r.belowTaxBaseMinimum).toBeDefined();
    expectColumnsMatchTotals(r, heirs);
    // 증여 과세표준은 별도 echo로 보존
    expect(r.heirAllocationResult!.perHeir["c1"].priorGiftTaxBase).toBe(300_000);
    expect(r.heirAllocationResult!.perHeir["c2"].priorGiftTaxBase).toBeUndefined();
    // ⑫b 한도·⑫c는 종전과 같은 0 (배부할 산출세액 없음)
    expect(r.heirAllocationResult!.perHeir["c1"].priorGiftCreditLimit).toBe(0);
    expect(r.heirAllocationResult!.perHeir["c1"].priorGiftCredit).toBe(0);
    // 집계표 고지 — 증여 과세표준 합계 300,000을 밝힌다
    const notices = buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax);
    const note = notices.find((n) => n.key === "zero-tax-base-gift-note");
    expect(note?.text).toContain("300,000원");
    // 법문(상증령 §3①1호)과 다르게 표시한 사유와 근거 조문을 밝힌다(형제 고지 negative-indirect-note와 같은 관례)
    expect(note?.text).toContain(`${INH.TAXPAYER_SHARE_RATIO}1호`);
    expect(note?.text).toContain("법문과 달리");
  });

  it("과세표준 0원 · 사전증여 없음 — 고지 없음", () => {
    const heirs = [C1, C2];
    const r = calcInheritanceTax(inp(455_000_000, [], heirs));
    expect(r.taxBase).toBe(0);
    const keys = buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax).map((n) => n.key);
    expect(keys).not.toContain("zero-tax-base-gift-note");
  });

  it("(2) §24 단서 — 현금 100,000,000 + 자녀1 증여 200,000,000", () => {
    const heirs = [C1, C2];
    const r = calcInheritanceTax(inp(100_000_000, [heirGift({ giftAmount: 200_000_000, giftDate: "2024-05-21" })], heirs));
    expect(r.taxBase).toBe(0);
    expectColumnsMatchTotals(r, heirs);
    expect(r.heirAllocationResult!.perHeir["c1"].priorGiftTaxBase).toBe(150_000_000);
  });

  it("(3) §24 단서 — 현금 100,000,000 + 영리법인 증여 300,000,000", () => {
    const heirs = [C1, MSA];
    const corpGift: PriorGift = {
      giftDate: "2024-05-21",
      giftAmount: 300_000_000,
      giftTaxPaid: 0,
      isHeir: false,
      beneficiaryType: "corporate",
      doneeId: "msa",
      corporateGiftComputedTax: 40_000_000,
    };
    const r = calcInheritanceTax(inp(100_000_000, [corpGift], heirs));
    expect(r.taxBase).toBe(0);
    expectColumnsMatchTotals(r, heirs);
    expect(r.heirAllocationResult!.perHeir["msa"].priorGiftTaxBase).toBe(300_000_000);
  });

  it("(4) §24 단서 — 현금 100,000,000 + 비상속인 자연인(카드) 증여 100,000,000", () => {
    const heirs = [C1, DIL];
    const g: PriorGift = {
      giftDate: "2024-03-01",
      giftAmount: 100_000_000,
      giftTaxPaid: 0,
      isHeir: false,
      beneficiaryType: "legatee",
      doneeRelation: "other_relative",
      doneeId: "d",
    };
    const r = calcInheritanceTax(inp(100_000_000, [g], heirs));
    expect(r.taxBase).toBe(0);
    expectColumnsMatchTotals(r, heirs);
    expect(r.heirAllocationResult!.perHeir["d"].priorGiftTaxBase).toBeGreaterThan(0);
  });

  it("(5) §24 단서 — 현금 100,000,000 + 수증자 미선택 비상속인 증여 100,000,000 — ㉠ 합계에 더하지 않는다", () => {
    const heirs = [C1];
    const g: PriorGift = {
      giftDate: "2024-03-01",
      giftAmount: 100_000_000,
      giftTaxPaid: 0,
      isHeir: false,
      beneficiaryType: "legatee",
      doneeRelation: "other_relative",
      manualDoneeName: "며느리",
    };
    const r = calcInheritanceTax(inp(100_000_000, [g], heirs));
    expect(r.taxBase).toBe(0);
    expect(r.heirAllocationResult!.manualNonHeirGifts).toBeDefined();
    expectColumnsMatchTotals(r, heirs);
    const table = buildSummaryTable(r, heirs);
    // ㉠ 중 수증자 미선택 비상속인 증여 행도 0 — ㉠ 합계(0)의 내역이므로
    const manualRow = table.rows.find((x) => x.rowId === "row-6a-manualNonHeir");
    expect(manualRow?.total ?? 0).toBe(0);
    // ⑩ 쪽 echo(증여 과세표준 합)는 그대로
    expect(r.heirAllocationResult!.manualNonHeirGifts!.giftTaxBase).toBe(90_000_000);
    expect(table.zeroTaxBaseGiftTaxBase).toBe(90_000_000);
  });
});

describe("*5 합계 — 과세표준 양수 · 분모 0 (영리법인 증여 과세표준 = 과세표준)", () => {
  it("현금 400,000,000 + 영리법인 증여 300,000,000 → *5 합계 0 · 상속인 열 0 · 받은 재산 비율 배부 고지", () => {
    const heirs = [C1, MSA];
    const corpGift: PriorGift = {
      giftDate: "2024-05-21",
      giftAmount: 300_000_000,
      giftTaxPaid: 0,
      isHeir: false,
      beneficiaryType: "corporate",
      doneeId: "msa",
      corporateGiftComputedTax: 40_000_000,
    };
    const r = calcInheritanceTax(inp(400_000_000, [corpGift], heirs));
    expect(r.taxBase).toBe(300_000_000);
    expect(r.heirAllocationResult!.computedTaxShareDenominator).toBe(0);
    const table = buildSummaryTable(r, heirs);
    const s5 = table.rows.find((x) => x.rowId === "row-s5-burdenRatio");
    expect(s5?.total).toBe(0);
    expect(s5?.perHeir["c1"]).toBe(0);
    const keys = buildAllocationNotices(table, r.finalTax).map((n) => n.key);
    // ⑪은 받은 순재산 비율로 배부(사용자 결정 2027-01-01) — *5(령 §3① 비율)는 여전히 0
    expect(keys).toContain("unrated-tax-by-received-note");
  });
});

describe("회귀 — 과세표준이 양수면 종전 그대로(직접배부 = 증여 과세표준, priorGiftTaxBase echo 없음)", () => {
  it("현금 455,500,000 + 자녀1 증여 50,300,000 → 과세표준 양수 · c1 직접배부 300,000", () => {
    const heirs = [C1, C2];
    const r = calcInheritanceTax(inp(455_500_000, [heirGift({})], heirs));
    expect(r.taxBase).toBeGreaterThan(0);
    const c1 = r.heirAllocationResult!.perHeir["c1"];
    expect(c1.directTaxBaseShare).toBe(300_000);
    expect(c1.priorGiftTaxBase).toBeUndefined();
    expect(buildSummaryTable(r, heirs).zeroTaxBaseGiftTaxBase).toBeNull();
    // *5 합계는 분모가 있으면 1.0 (상속인별 비율은 4자리 절사라 Σ열과 다를 수 있다)
    const s5 = buildSummaryTable(r, heirs).rows.find((x) => x.rowId === "row-s5-burdenRatio");
    expect(s5?.total).toBe(1);
  });
});
