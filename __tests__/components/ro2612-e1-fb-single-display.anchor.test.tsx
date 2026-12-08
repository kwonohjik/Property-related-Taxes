/**
 * anchor RO2612 r2-transfer-changed-03·04 — 단건 가업상속공제 자산(「소득세법」 §97의2④) 표시.
 *
 * §97의2④ 단서: 취득가액 = 1. 피상속인의 취득가액 × 가업상속공제적용률 + 2. 상속개시일 현재 해당 자산가액 × (1 − 적용률).
 * 엔진은 피상속인 자본적지출을 1호 항에 더한다(`family-business-imputed-acquisition.ts` decedentBase = 취득가액 + 자본적지출).
 *
 * 손계산(피상속인 5억 · 평가액 15억 · 적용률 7/10 · 양도 18억 · 양도비 3천만 · 지분 100%):
 *   자본적지출 없음 → 의제 = 500,000,000 × 70% + 1,500,000,000 × 30% = 350,000,000 + 450,000,000 = 800,000,000
 *   자본적지출 1억  → 의제 = (500,000,000 + 100,000,000) × 70% + 450,000,000 = 420,000,000 + 450,000,000 = 870,000,000
 *
 * 04: 명세서 취득가액 행이 의제 취득가액을 「(실제 거래가액)」으로 적었다 — 실제 매매 거래가액이 아니라 법정 산식 합성 금액이다.
 * 03: 카드 머리 산식·부분별 장특 표 캡션이 자본적지출을 빼고 적어 같은 카드의 값(870,000,000 · 적용분 420,000,000)과 어긋났다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { FamilyBusinessImputedComparisonCard } from "@/components/calc/results/transfer/FamilyBusinessImputedComparisonCard";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeMockRates, baseTransferInput } from "@/__tests__/tax-engine/_helpers/mock-rates";
import type { TransferTaxInput, TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";

afterEach(cleanup);
const R = makeMockRates();

function run(capex?: number): TransferTaxResult {
  return calculateTransferTax(baseTransferInput({
    propertyType: "land", transferPrice: 1_800_000_000, acquisitionPrice: 1_500_000_000,
    acquisitionDate: new Date("2022-04-10"), transferDate: new Date("2026-10-15"), acquisitionCause: "inheritance",
    decedentAcquisitionDate: new Date("2012-03-08"), isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0,
    expenses: 0, transferExpense: 30_000_000, reductions: [], annualBasicDeductionUsed: 0,
    familyBusinessInheritance: {
      decedentAcquisitionPrice: 500_000_000, inheritanceMarketValue: 1_500_000_000, fbDeductionAppliedRate: 0.7, inheritanceDate: "2022-04-10",
      fbRateBasis: { kind: "deduction_ratio", deductionAmount: 700_000_000, businessEstateValue: 1_000_000_000 },
      ...(capex ? { decedentCapitalExpenditure: capex } : {}),
    },
  } as Partial<TransferTaxInput>), R);
}

function flatten(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(flatten).join("");
  const n = node as { type?: unknown; props?: Record<string, unknown> };
  if (typeof n.type === "function") {
    const p = n.props ?? {};
    if ("top" in p) return `(${String(p.top)})/(${String(p.bottom)})`;
    return flatten((n.type as (x: unknown) => unknown)(p));
  }
  return n.props ? flatten(n.props.children) : "";
}

function stmtAcq(r: TransferTaxResult) {
  const asset = { ...makeDefaultAsset(1), acquisitionCause: "inheritance" } as unknown as TransferFormData["assets"][number];
  const fd = { transferDate: "2026-10-15", filingDate: "2026-12-31", contractTotalPrice: "1800000000", assets: [asset] } as unknown as TransferFormData;
  const it = buildStatementItems(r, fd, asset, undefined, 1_800_000_000).get("acquisitionPrice");
  return { value: it?.value, formula: flatten(it?.formula), legalBasis: it?.legalBasis };
}

describe("RO2612 r2-transfer-changed-04 — 명세서 취득가액 산식은 §97의2④ 의제 취득가액이다", () => {
  it("자본적지출 없음 — 의제 800,000,000 = 피상속인 취득가액 × 70% + 평가액 × 30%", () => {
    const r = run();
    expect(r.familyBusinessDetail?.imputedAcquisitionPrice).toBe(800_000_000);
    const s = stmtAcq(r);
    expect(s.value).toBe(800_000_000);
    expect(s.formula).not.toContain("실제 거래가액");
    expect(s.formula).toContain("의제 취득가액 800,000,000");
    expect(s.formula).toContain("피상속인 취득가액 500,000,000 × 70.00%");
    expect(s.formula).toContain("상속개시일 평가액 1,500,000,000 × 30.00%");
    expect(s.formula).toContain("§97조의2 ④");
    expect(String(s.legalBasis)).toContain("§97조의2 ④");
  });

  it("자본적지출 1억 — (피상속인 취득가액 + 자본적지출) × 70% + 평가액 × 30% = 870,000,000", () => {
    const r = run(100_000_000);
    expect(r.familyBusinessDetail?.imputedAcquisitionPrice).toBe(870_000_000);
    const s = stmtAcq(r);
    expect(s.value).toBe(870_000_000);
    expect(s.formula).toContain("(피상속인 취득가액 500,000,000 + 자본적지출 100,000,000) × 70.00%");
  });

  it("감가상각비(§97③) 5천만 — 감가상각은 등식 밖: 의제 800,000,000(= …) − 감가상각비 50,000,000 = 750,000,000", () => {
    // 리뷰 지적: 종전 산식 꼬리에 「− 감가상각비」를 붙여 「의제 800,000,000 = … − 감가상각비 50,000,000」(우변 750,000,000)이 됐다.
    const r = calculateTransferTax(baseTransferInput({
      propertyType: "building", transferPrice: 1_800_000_000, acquisitionPrice: 1_500_000_000,
      acquisitionDate: new Date("2022-04-10"), transferDate: new Date("2026-10-15"), acquisitionCause: "inheritance",
      decedentAcquisitionDate: new Date("2012-03-08"), isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0,
      expenses: 0, transferExpense: 30_000_000, reductions: [], annualBasicDeductionUsed: 0, depreciationAmount: 50_000_000,
      familyBusinessInheritance: {
        decedentAcquisitionPrice: 500_000_000, inheritanceMarketValue: 1_500_000_000, fbDeductionAppliedRate: 0.7, inheritanceDate: "2022-04-10",
        fbRateBasis: { kind: "deduction_ratio", deductionAmount: 700_000_000, businessEstateValue: 1_000_000_000 },
      },
    } as Partial<TransferTaxInput>), R);
    expect(r.familyBusinessDetail?.imputedAcquisitionPrice).toBe(800_000_000);
    expect(r.depreciationAmount).toBe(50_000_000);
    const s = stmtAcq(r);
    expect(s.value).toBe(750_000_000);
    expect(s.formula).toContain(
      "의제 취득가액 800,000,000(= 피상속인 취득가액 500,000,000 × 70.00% + 상속개시일 평가액 1,500,000,000 × 30.00%) − 감가상각비 50,000,000 = 750,000,000",
    );
    expect(s.formula).not.toContain("의제 취득가액 800,000,000 =");
  });

  it("대조군 — 가업상속 아닌 일반 상속은 종전 문구(시행령 §163⑨ 평가액 = 실지거래가액 간주)", () => {
    const r = calculateTransferTax(baseTransferInput({
      propertyType: "land", transferPrice: 1_800_000_000, acquisitionPrice: 1_500_000_000,
      acquisitionDate: new Date("2022-04-10"), transferDate: new Date("2026-10-15"), acquisitionCause: "inheritance",
      decedentAcquisitionDate: new Date("2012-03-08"), isOneHousehold: false, householdHousingCount: 0,
      expenses: 0, transferExpense: 30_000_000, reductions: [], annualBasicDeductionUsed: 0,
    } as Partial<TransferTaxInput>), R);
    expect(r.familyBusinessDetail).toBeUndefined();
    expect(stmtAcq(r).formula).not.toContain("의제 취득가액");
  });
});

describe("RO2612 r2-transfer-changed-03 — 카드 머리 산식·부분별 장특 표 캡션이 자본적지출을 포함한다", () => {
  it("자본적지출 있으면 머리·캡션 모두 「(피상속인 원취득가액 + 자본적지출) × 적용률」", () => {
    const r = run(100_000_000);
    const { container } = render(
      <FamilyBusinessImputedComparisonCard detail={r.familyBusinessDetail!} fbLthdDetail={r.fbLthdDetail} longTermHoldingDeduction={r.longTermHoldingDeduction} />,
    );
    const t = container.textContent ?? "";
    expect(t).toContain("의제 취득가액 = (피상속인 원취득가액 + 자본적지출) × 70.00% + 상속개시일 평가액 × 30.00%");
    expect(container.querySelector('[data-testid="fb-lthd-applied-term"]')?.textContent).toBe("420,000,000");
    expect(t).toContain("적용분 = (피상속인 취득가액 + 자본적지출) × 적용률");
  });

  it("대조군 — 자본적지출 없으면 종전 문구", () => {
    const r = run();
    const { container } = render(
      <FamilyBusinessImputedComparisonCard detail={r.familyBusinessDetail!} fbLthdDetail={r.fbLthdDetail} longTermHoldingDeduction={r.longTermHoldingDeduction} />,
    );
    const t = container.textContent ?? "";
    expect(t).toContain("의제 취득가액 = 피상속인 원취득가액 × 70.00% + 상속개시일 평가액 × 30.00%");
    expect(t).toContain("적용분 = 피상속인 취득가액 × 적용률");
    expect(t).not.toContain("+ 자본적지출) × 적용률");
  });
});
