/**
 * anchor: 상속·증여 12-07 형제 리뷰 — 세액 3건 (IB-1·IB-3·IB-4)
 *
 * IB-1 §22 금융재산공제 자동 기준액·결과 분해·부표5·상세 카드가 `resolveEstateItemValue`(시가류 칸 우선순위)로 가액을 셌다 —
 *      대여금·전환사채·전세보증금·신탁수익권의 종류별 평가기를 몰라 §22를 켜도 0원(또는 남은 옛 시가 칸 값).
 *      카드·서버와 같은 엔진 권위 평가액(`resolveEngineValuatedAmount`)으로.
 * IB-3 §27② 미성년 20억 초과 40% — 법률 제13557호 부칙 §2(2016.1.1. 이후 상속개시분부터). 그 전은 30%.
 * IB-4 2000.1.1. 전 상속개시를 현행 §26 세율로 계산했다 — 증여(`GIFT_TAX_MIN_DATE`)와 같은 하한으로 ⑧·⑫·1단계에서 막는다.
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

describe("IB-4 상속개시일 하한 2000.1.1. — ⑧·⑫ 같은 술어", () => {
  const input = (deathDate: string) =>
    inheritanceInput(deathDate, {
      heirs: [{ id: "c", relation: "child", name: "자녀", birthDate: "1960-01-01", isHeir: true }],
      estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 8_000_000_000 }],
    });

  it("1999-06-01 — ⑧·⑫ 차단 (종전: 현행 세율로 1,947,272,726 산출)", () => {
    expect(validateInheritanceTaxInput(input("1999-06-01"))).toContain("2000.1.1. 전인 상속세 계산은 지원하지 않습니다");
    const z = inheritanceTaxInputSchema.safeParse(input("1999-06-01"));
    expect(z.success).toBe(false);
    expect(z.success ? [] : z.error.issues.map((i) => i.path.join("."))).toContain("deathDate");
  });

  it("짝 — 하한 당일(2000-01-01)·2000-06-01은 통과", () => {
    for (const d of [INHERITANCE_TAX_MIN_DATE, "2000-06-01"]) {
      expect(validateInheritanceTaxInput(input(d))).toBeNull();
      expect(inheritanceTaxInputSchema.safeParse(input(d)).success).toBe(true);
    }
  });
});
