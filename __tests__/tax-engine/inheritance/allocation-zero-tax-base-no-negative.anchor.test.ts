/**
 * 상속인별 배부 — 과세표준 0원이면 간접배부 분자·산출세액상당액 분모도 0 (음수로 내려가지 않는다).
 *
 * 종전(2026-12-13 실측): 상속재산 1억 + 영리법인 사전증여 3억 → 과세가액 3.95억 ≤ 5억이라 §24 단서로 가산 증여재산을
 * 종합한도에서 빼지 않아 상속공제가 3.95억 전부를 덮고 과세표준 0원. 그런데 분자 = 0 − 3억 = −300,000,000,
 * 산출세액상당액 분모 = −300,000,000, 상속인 자연인 행 과세표준상당액도 −300,000,000으로 표시됐다(세액은 0원).
 *
 * 과세표준이 양수인데 음수가 되는 경우(창업자금 특례 등)는 사용자 결정대로 문언 계산 + 고지를 유지한다 —
 * special-prior-gift-24-3-exclusion.anchor.test.ts 「가목 음수」 describe가 그대로 고정한다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import type { InheritanceTaxInput, Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };
const MSA: Heir = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] };

const CORP_GIFT: PriorGift = {
  giftDate: "2024-05-21",
  giftAmount: 300_000_000,
  giftTaxPaid: 0,
  isHeir: false,
  beneficiaryType: "corporate",
  doneeId: "msa",
  corporateGiftComputedTax: 40_000_000,
};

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
    creditInput: { isFiledOnTime: true },
  };
}

describe("과세표준 0원 — 배부 분자·분모가 음수로 내려가지 않는다", () => {
  const r = calcInheritanceTax(inp(100_000_000, [CORP_GIFT], [CHILD, MSA]));
  const a = r.heirAllocationResult!;

  it("전제: 과세표준 0원·세액 0원 (§24 단서로 공제가 과세가액 전부를 덮음)", () => {
    expect(r.taxBase).toBe(0);
    expect(r.finalTax).toBe(0);
  });

  it("간접배부 분자 0 · 산출세액상당액 분모 0 (종전 −300,000,000)", () => {
    expect(a.indirectNumerator).toBe(0);
    expect(a.computedTaxShareDenominator).toBe(0);
  });

  it("breakdown 「간접배부 분자」 줄도 0", () => {
    const step = r.breakdown.find((s) => s.label.startsWith("간접배부 분자"));
    expect(step?.amount).toBe(0);
  });

  it("상속인 행 과세표준상당액·간접배부분이 음수가 아니다", () => {
    const row = a.perHeir["c1"];
    expect(row.indirectTaxBaseShare).toBe(0);
    expect(row.taxBaseShare).toBe(0);
    expect(row.computedTaxShare).toBe(0);
  });

  it("고지 「negative-indirect-note」가 뜨지 않는다 (배분이 비정상이라는 경고가 불필요)", () => {
    const keys = buildAllocationNotices(buildSummaryTable(r, [CHILD, MSA]), r.finalTax).map((n) => n.key);
    expect(keys).not.toContain("negative-indirect-note");
  });
});

describe("회귀 — 과세표준이 양수면 종전 그대로", () => {
  it("상속재산 20억 + 영리법인 증여 3억: 분자 1,495,000,000 · 분모 1,495,000,000 (2026-12-13 실측)", () => {
    const r = calcInheritanceTax(inp(2_000_000_000, [CORP_GIFT], [CHILD, MSA]));
    expect(r.taxBase).toBe(1_795_000_000);
    expect(r.heirAllocationResult!.indirectNumerator).toBe(1_495_000_000);
    expect(r.heirAllocationResult!.computedTaxShareDenominator).toBe(1_495_000_000);
  });
});
