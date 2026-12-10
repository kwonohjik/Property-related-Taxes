/**
 * anchor: 상속·증여 12-07 형제 리뷰 — 세액 3건 (IB-1·IB-3·IB-4)
 *
 * IB-1 §22 금융재산공제 자동 기준액·결과 분해·부표5·상세 카드가 `resolveEstateItemValue`(시가류 칸 우선순위)로 가액을 셌다 —
 *      대여금·전환사채·전세보증금·신탁수익권의 종류별 평가기를 몰라 §22를 켜도 0원(또는 남은 옛 시가 칸 값).
 *      카드·서버와 같은 엔진 권위 평가액(`resolveEngineValuatedAmount`)으로.
 * IB-3 §27② 미성년 20억 초과 40% — 법률 제13557호 부칙 §2(2016.1.1. 이후 상속개시분부터). 그 전은 30%.
 * IB-4 2000.1.1. 전 상속개시를 현행 §26 세율로 계산했다 — 1997.1.1.~1999.12.31.은 종전 표(50억 초과 45%,
 *      법률 제6048호 부칙 §2)로 계산하고, 상증법 시행(1997.1.1.) 전 상속개시는 ⑧·⑫·1단계에서 막는다(사용자 결정 2026-12-07).
 */
import { describe, it, expect } from "vitest";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { buildPhaseDFinancialRows } from "@/lib/tax-engine/inheritance-tax-financial-rows";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { INHERITANCE_TAX_MIN_DATE } from "@/lib/calc/inheritance-required-inputs";
import { EXAMPLE_INPUT } from "./fixtures/comprehensive-case-pdf.fixture";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const D = "2025-03-01";
const asItem = (x: Record<string, unknown>) => x as unknown as EstateItem;
const receivable = asItem({
  id: "r1", name: "대여금", category: "receivable", receivableMode: "simple",
  receivablePrincipal: 300_000_000, receivableAccruedInterest: 5_000_000, isFinancialAssetForDeduction: true,
});
const cb = asItem({
  id: "c1", name: "CB", category: "convertible_bond", cbTradedOnExchange: true, cbHasTradeRecord: true,
  cbExchange2mAvg: 200_000_000, cbExchangeLatestPrice: 210_000_000, isFinancialAssetForDeduction: true,
});
const deposit = asItem({ id: "f1", name: "예금", category: "financial", marketValue: 100_000_000 });
const leaseDeposit = asItem({ id: "d1", name: "전세보증금", category: "deposit", leaseDeposit: 300_000_000, isFinancialAssetForDeduction: true });
const cashTrust = asItem({
  id: "t", name: "금전신탁 수익권", category: "trust_benefit", deemedCategory: "trust", trustType: "cash_trust",
  trustBeneficiaryType: "same", trustAssets: [{ kind: "cash", value: 400_000_000 }],
});

describe("IB-1 §22 순금융재산 — 카드 평가액과 같은 값", () => {
  it.each([
    ["대여금", receivable, 305_000_000],
    ["전환사채", cb, 210_000_000],
    ["전세보증금", leaseDeposit, 300_000_000],
    ["금전신탁 수익권", cashTrust, 400_000_000],
  ])("%s — 자동 기준액 = 카드 평가액 (종전 0원)", (_l, item, expected) => {
    expect(computeEffectiveValuation(item, D)).toBe(expected);
    expect(suggestNetFinancialAssets([item], [], D).value).toBe(expected);
  });

  it("대여금·전환사채·예금 합산 — 615,000,000 (종전 100,000,000) · 결과 분해 rows 합도 같다", () => {
    expect(suggestNetFinancialAssets([receivable, cb, deposit], [], D).value).toBe(615_000_000);
    const rows = buildPhaseDFinancialRows([receivable, cb, deposit], [], [], D);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(615_000_000);
  });

  it("대여금에 남은 옛 시가 칸(50,000,000)은 쓰지 않는다 — 305,000,000", () => {
    const stale = asItem({ ...(receivable as unknown as Record<string, unknown>), marketValue: 50_000_000 });
    expect(suggestNetFinancialAssets([stale], [], D).value).toBe(305_000_000);
  });

  it("짝 — 예금만 있으면 종전과 같다", () => {
    expect(suggestNetFinancialAssets([deposit], [], D).value).toBe(100_000_000);
  });
});

function inheritanceInput(deathDate: string, over: Record<string, unknown> = {}) {
  return {
    ...EXAMPLE_INPUT, deathDate,
    preGiftsWithin10Years: [], debtItems: [], presumedItems: [], exemptions: [],
    // 세액공제 목록도 비운다 — EXAMPLE_INPUT의 2021년 사전증여 행이 1997·1999 개시일 입력에 남으면 「개시일 뒤 증여」로
    // ⑧·⑫가 막는다(RO2612 별건 2). 이 파일의 세액 단언은 사전증여 없는 입력 전제라 기대값은 그대로다.
    creditInput: { ...EXAMPLE_INPUT.creditInput, priorGifts: [] },
    deductionInput: { ...EXAMPLE_INPUT.deductionInput, spouseActualAmount: undefined, cohabitHouseStdPrice: 0, netFinancialAssets: 0 },
    ...over,
  } as unknown as Parameters<typeof calcInheritanceTax>[0];
}

describe("IB-3 §27② 세대생략 40% — 2016.1.1. 이후 상속개시분부터", () => {
  const run = (deathDate: string) =>
    calcInheritanceTax(inheritanceInput(deathDate, {
      heirs: [
        { id: "c", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true },
        { id: "g", relation: "legatee", name: "손자", birthDate: "2005-01-01", isHeir: false, isGenerationSkipBeneficiary: true },
      ],
      estateItems: [{
        id: "e", category: "financial", name: "예금", marketValue: 3_500_000_000,
        heirAllocations: [{ heirId: "c", amount: 1_000_000_000 }, { heirId: "g", amount: 2_500_000_000 }],
      }],
    }));

  it("2015-06-01 — 미성년 25억이어도 30% · 55,091,689 (종전 40% 73,455,585)", () => {
    const r = run("2015-06-01");
    expect(r.generationSkipSurcharge).toBe(55_091_689);
    expect(r.generationSkipDetail?.rows[0].rate).toBe(0.3);
  });

  it("짝 — 2016-06-01은 40% · 73,455,585", () => {
    const r = run("2016-06-01");
    expect(r.generationSkipSurcharge).toBe(73_455_585);
    expect(r.generationSkipDetail?.rows[0].rate).toBe(0.4);
  });
});

describe("IB-4 §26 세율 연혁 — 2000.1.1. 전은 종전 표 · 1997.1.1. 전은 차단", () => {
  const input = (deathDate: string, cash = 8_000_000_000) =>
    inheritanceInput(deathDate, {
      heirs: [{ id: "c", relation: "child", name: "자녀", birthDate: "1960-01-01", isHeir: true }],
      estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: cash }],
    });

  it("1999-06-01 현금 80억(과세표준 4,814,545,452) — 1,765,818,180 (종전: 현행 표 30억 초과 50%로 1,947,272,726)", () => {
    const r = calcInheritanceTax(input("1999-06-01"));
    expect(r.taxBase).toBe(4_814_545_452);
    expect(r.computedTax).toBe(1_765_818_180);
    expect(r.computedTaxAppliedRate).toBe(0.4);
  });

  it("1999-06-01 현금 120억(과세표준 7,995,000,000) — 50억 초과 45% · 3,187,750,000", () => {
    const r = calcInheritanceTax(input("1999-06-01", 12_000_000_000));
    expect(r.computedTax).toBe(3_187_750_000);
    expect(r.computedTaxAppliedRate).toBe(0.45);
    expect(r.computedTaxProgressiveDeduction).toBe(410_000_000);
  });

  it("짝 — 2000-01-01은 현행 표 · 80억 1,947,272,726 · 120억 3,537,500,000", () => {
    expect(calcInheritanceTax(input("2000-01-01")).computedTax).toBe(1_947_272_726);
    const r = calcInheritanceTax(input("2000-01-01", 12_000_000_000));
    expect(r.computedTax).toBe(3_537_500_000);
    expect(r.computedTaxAppliedRate).toBe(0.5);
  });

  it("1996-12-31 — ⑧·⑫ 차단 (상증법 시행 전)", () => {
    expect(validateInheritanceTaxInput(input("1996-12-31"))).toContain("1997.1.1. 전인 상속세 계산은 지원하지 않습니다");
    const z = inheritanceTaxInputSchema.safeParse(input("1996-12-31"));
    expect(z.success).toBe(false);
    expect(z.success ? [] : z.error.issues.map((i) => i.path.join("."))).toContain("deathDate");
  });

  it("짝 — 하한 당일(1997-01-01)·1999-06-01은 통과", () => {
    for (const d of [INHERITANCE_TAX_MIN_DATE, "1999-06-01"]) {
      expect(validateInheritanceTaxInput(input(d))).toBeNull();
      expect(inheritanceTaxInputSchema.safeParse(input(d)).success).toBe(true);
    }
  });
});
