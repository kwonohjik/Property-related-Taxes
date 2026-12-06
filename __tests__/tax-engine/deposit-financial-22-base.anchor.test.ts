import { describe, it, expect } from "vitest";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { calcFinancialDeduction } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import { buildPhaseDFinancialRows } from "@/lib/tax-engine/inheritance-tax-financial-rows";
import { evaluateFinancial } from "@/lib/tax-engine/property-valuation-financial";
import { injectSavingsAccrualIfAuto } from "@/lib/tax-engine/property-valuation-deposit";
import { parseISO } from "@/lib/tax-engine/utc-date";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

// ============================================================
// §63④ 정밀평가 예금의 §22 금융재산상속공제 기준액
// 출처: 상증기준 63-58의 2-10 정기예금 계산사례
//   예금기간 2007.7.1.~2009.6.30. · 평가기준일 2008.5.1. · 10억 · 연 5% · 원천징수 14%
//   교재 평가액 1,035,346,575 (지방소득세 반올림) / 엔진 1,035,346,576 (원 미만 절사)
// 결함(수정 전): 정밀평가 모드는 잔액 칸(marketValue)이 비어 §22 기준액 0 → 공제 0원.
// ============================================================

const DATE = "2008-05-01";

const base: EstateItem = {
  id: "dep-1",
  category: "financial",
  name: "정기예금",
  savingsPrincipal: 1_000_000_000,
  savingsAnnualRate: 5,
  savingsStartDate: "2007-07-01",
  savingsWithholdingRate: 14,
  savingsIncludeLocalTax: true,
} as EstateItem;

const auto = { ...base, savingsValuationMode: "auto" } as EstateItem;
const manual = {
  ...base,
  savingsValuationMode: "manual",
  savingsAccruedInterest: 41_780_822,
  savingsWithholdingTax: 6_434_247, // 교재 ㉢
} as EstateItem;

describe("§63④ 정밀평가 예금 — §22 기준액 (상증기준 63-58의 2-10)", () => {
  it("auto(주입 전): 평가기준일로 직접 계산 → 1,035,346,576", () => {
    expect(resolveEstateItemValue(auto, DATE)).toBe(1_035_346_576);
  });

  it("manual: 예입원금 + 미수이자 − 원천징수세액 → 1,035,346,575", () => {
    expect(resolveEstateItemValue(manual, DATE)).toBe(1_035_346_575);
  });

  it("auto(주입 후): 엔진 evaluateFinancial과 같은 값", () => {
    const injected = {
      ...auto,
      savingsAccruedInterest: 41_780_822,
      savingsWithholdingTax: 6_434_246,
    } as EstateItem;
    expect(resolveEstateItemValue(injected, DATE)).toBe(
      evaluateFinancial(injected).valuatedAmount,
    );
    expect(resolveEstateItemValue(injected, DATE)).toBe(1_035_346_576);
  });

  it("auto: 직접 입력 모드에서 남은 미수이자·원천징수세액은 쓰지 않고 재계산 (엔진 주입과 같음)", () => {
    const stale = {
      ...auto,
      savingsAccruedInterest: 1_000_000,
      savingsWithholdingTax: 100_000,
    } as EstateItem;
    expect(resolveEstateItemValue(stale, DATE)).toBe(1_035_346_576);
    expect(computeEffectiveValuation(stale, DATE)).toBe(1_035_346_576);
    expect(resolveEstateItemValue(stale, DATE)).toBe(
      evaluateFinancial(injectSavingsAccrualIfAuto(stale, parseISO(DATE))).valuatedAmount,
    );
  });

  it("auto, 평가기준일 없음: 예입원금 (엔진 M-3 fallback과 같음)", () => {
    expect(resolveEstateItemValue(auto)).toBe(1_000_000_000);
  });

  it("정밀평가 모드에서는 잔액 칸에 남은 값을 쓰지 않는다", () => {
    const stale = { ...auto, marketValue: 900_000_000 } as EstateItem;
    expect(resolveEstateItemValue(stale, DATE)).toBe(1_035_346_576);
  });

  it("잔액 모드는 종전대로 잔액", () => {
    const balance = { ...base, savingsValuationMode: "balance", marketValue: 900_000_000 } as EstateItem;
    expect(resolveEstateItemValue(balance, DATE)).toBe(900_000_000);
  });

  it("화면 평가액(computeEffectiveValuation)과 §22 기준액이 같다", () => {
    for (const item of [auto, manual]) {
      expect(resolveEstateItemValue(item, DATE)).toBe(computeEffectiveValuation(item, DATE));
    }
  });

  it("§22 자동 제안 → 순금융재산 1,035,346,575 → 금융재산상속공제 2억원", () => {
    const s = suggestNetFinancialAssets([manual], [], DATE);
    expect(s.value).toBe(1_035_346_575);
    expect(calcFinancialDeduction(s.value).deduction).toBe(200_000_000);
  });

  it("엔진 §22 내역 rows에 예금 행이 나온다", () => {
    const rows = buildPhaseDFinancialRows([auto], [], [], DATE);
    expect(rows).toEqual([{ label: "예금", amount: 1_035_346_576 }]);
  });
});
