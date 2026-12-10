/**
 * §63②3호 상장법인 증자 신주(미상장) 평가 anchor — 시행규칙 §18② 배당차액 산식
 *
 * 령 §57③: 1주당 = (상장 동일 법인 §63①1호가목 평가액: 전후 2개월 평균) − 배당차액(규칙 §18②).
 * 규칙 §18②: 배당차액 = 액면 × 직전기 배당률 × (신주발행일이 속하는 사업연도개시일부터 배당기산일 전일까지 일수 ÷ 365).
 * 단서: 정관상 배당기산일을 기존 상장주식과 동일하게 정하면 배당차액 제외(=0). (집행기준 63-57-2 동일)
 * 끝수: 별지 체인대로 ⑫(액면×⑪)·⑮(⑫×⑭÷365) 각각 원 미만 절사 — 법령에 끝수 규정이 없어 확인 필요.
 *
 * 손계산 값은 node로 확인: floor(250×181/365)=123, floor(250×182/365)=124, floor(7×100/365)=1, floor(750/365)=2.
 */
import { describe, it, expect } from "vitest";
import {
  applyCapitalIncreaseShareValuation,
  calcDividendDifferenceSection18_2,
} from "@/lib/tax-engine/property-valuation/dividend-difference-section-63-2-3";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation/listed-stock";
import {
  computeStockValuation,
  resolveEstateItemValue,
} from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { getValuatedAmount } from "@/lib/calc/inheritance-deduction-suggest";
import { isSection22MajorShareholderExcluded } from "@/lib/calc/financial-deduction-resolver";
import { deriveFamilyBusinessValue } from "@/lib/tax-engine/deductions/family-business";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

function listedItem(overrides: Partial<EstateItem>): EstateItem {
  return {
    id: "ls-1",
    category: "listed_stock",
    name: "상장법인 증자 신주",
    listedStockAvgPrice: 50_000,
    listedStockShares: 100,
    ...overrides,
  } as EstateItem;
}

/** 액면 5,000 · 직전기 배당률 5% · 개시일 2022-01-01 · 배당기산일 2022-07-01 → ⑫ 250 · ⑭ 181 · ⑮ 123 */
const NEW_SHARE_A: Partial<EstateItem> = {
  isCapitalIncreaseUnlistedShare: true,
  faceValuePerShare: 5_000,
  priorDividendRate: 0.05,
  dividendFiscalYearStartDate: "2022-01-01",
  dividendBaseDate: "2022-07-01",
};

describe("시행규칙 §18② 배당차액 산식 (calcDividendDifferenceSection18_2)", () => {
  const base = { faceValuePerShare: 5_000, priorDividendRate: 0.05 };

  it("A: 5,000 × 5% × 181/365 → ⑫ 250 · ⑭ 181 · ⑮ 123 (250×181=45,250÷365=123.97)", () => {
    const r = calcDividendDifferenceSection18_2({ ...base, dividendFiscalYearStartDate: "2022-01-01", dividendBaseDate: "2022-07-01" });
    expect(r).toEqual({ ok: true, priorDividendAmount: 250, days: 181, dividendDifference: 123 });
  });

  it("B: 윤년 — 2024-01-01~2024-07-01 = 182일, 분모는 365 고정 → ⑮ 124", () => {
    const r = calcDividendDifferenceSection18_2({ ...base, dividendFiscalYearStartDate: "2024-01-01", dividendBaseDate: "2024-07-01" });
    expect(r).toEqual({ ok: true, priorDividendAmount: 250, days: 182, dividendDifference: 124 });
  });

  it("C: ⑫ 소수 절사 — 액면 100 × 7.5% = 7.5 → ⑫ 7 · ⑮ floor(7×100/365)=1 (1회 절사식이면 2)", () => {
    const r = calcDividendDifferenceSection18_2({
      faceValuePerShare: 100,
      priorDividendRate: 0.075,
      dividendFiscalYearStartDate: "2022-01-01",
      dividendBaseDate: "2022-04-11",
    });
    expect(r).toEqual({ ok: true, priorDividendAmount: 7, days: 100, dividendDifference: 1 });
  });

  it("C2: 액면 100 × 29% — double 곱(28.999…)이 아니라 ⑫ 29", () => {
    const r = calcDividendDifferenceSection18_2({
      faceValuePerShare: 100,
      priorDividendRate: 0.29,
      dividendFiscalYearStartDate: "2022-01-01",
      dividendBaseDate: "2022-01-02",
    });
    expect(r).toMatchObject({ ok: true, priorDividendAmount: 29 });
  });

  it("D: 직전기 배당률 0(무배당) → ⑫ 0 · ⑮ 0 — 0은 유효값", () => {
    const r = calcDividendDifferenceSection18_2({ faceValuePerShare: 5_000, priorDividendRate: 0, dividendFiscalYearStartDate: "2022-01-01", dividendBaseDate: "2022-07-01" });
    expect(r).toEqual({ ok: true, priorDividendAmount: 0, days: 181, dividendDifference: 0 });
  });

  it("E: 개시일 = 배당기산일 → 일수 0 · ⑮ 0", () => {
    const r = calcDividendDifferenceSection18_2({ ...base, dividendFiscalYearStartDate: "2022-07-01", dividendBaseDate: "2022-07-01" });
    expect(r).toEqual({ ok: true, priorDividendAmount: 250, days: 0, dividendDifference: 0 });
  });

  it("F: 경계 366일(윤년 사업연도 말일 납입 → 다음 해 1.1. 기산) 허용 · ⑮ floor(250×366/365)=250", () => {
    const r = calcDividendDifferenceSection18_2({ ...base, dividendFiscalYearStartDate: "2024-01-01", dividendBaseDate: "2025-01-01" });
    expect(r).toEqual({ ok: true, priorDividendAmount: 250, days: 366, dividendDifference: 250 });
  });

  it("단서(§18② 단서): 배당기산일 동일 → ⑮ 0·일수 0 — 사업연도개시일·배당기산일 없이도 통과, ⑫는 표시용으로 산출", () => {
    const r = calcDividendDifferenceSection18_2({ ...base, dividendBaseDateSameAsListed: true });
    expect(r).toEqual({ ok: true, priorDividendAmount: 250, days: 0, dividendDifference: 0 });
  });

  it("누락·모순은 자동 보정 없이 거부 — 칸을 가리킨다", () => {
    const ok = { ...base, dividendFiscalYearStartDate: "2022-01-01", dividendBaseDate: "2022-07-01" };
    expect(calcDividendDifferenceSection18_2({ ...ok, faceValuePerShare: undefined })).toMatchObject({ ok: false, field: "faceValuePerShare" });
    expect(calcDividendDifferenceSection18_2({ ...ok, faceValuePerShare: 0 })).toMatchObject({ ok: false, field: "faceValuePerShare" });
    expect(calcDividendDifferenceSection18_2({ ...ok, priorDividendRate: undefined })).toMatchObject({ ok: false, field: "priorDividendRate" });
    expect(calcDividendDifferenceSection18_2({ ...ok, dividendFiscalYearStartDate: undefined })).toMatchObject({ ok: false, field: "dividendFiscalYearStartDate" });
    expect(calcDividendDifferenceSection18_2({ ...ok, dividendBaseDate: undefined })).toMatchObject({ ok: false, field: "dividendBaseDate" });
  });

  it("개시일 > 배당기산일 · 일수 367 → 거부", () => {
    const ok = { ...base, dividendFiscalYearStartDate: "2022-07-02", dividendBaseDate: "2022-07-01" };
    expect(calcDividendDifferenceSection18_2(ok)).toMatchObject({ ok: false, field: "dividendFiscalYearStartDate" });
    const over = { ...base, dividendFiscalYearStartDate: "2024-01-01", dividendBaseDate: "2025-01-02" };
    expect(calcDividendDifferenceSection18_2(over)).toMatchObject({ ok: false, field: "dividendFiscalYearStartDate" });
  });
});

describe("§63②3호 1주당 평가액 (applyCapitalIncreaseShareValuation)", () => {
  it("가목 50,000 − 배당차액 123 = 49,877", () => {
    expect(applyCapitalIncreaseShareValuation(50_000, 123)).toBe(49_877);
  });
  it("음수 경계 — 배당차액 > 가목 평가액 → 0", () => {
    expect(applyCapitalIncreaseShareValuation(50_000, 60_000)).toBe(0);
  });
});

describe("§63②3호 computeStockValuation 전파", () => {
  it("L3-3: 신주 ON·avg 50,000·100주·⑮ 123 → 4,987,700 (OFF → 5,000,000)", () => {
    expect(computeStockValuation(listedItem(NEW_SHARE_A))).toBe(4_987_700);
    expect(computeStockValuation(listedItem({}))).toBe(5_000_000);
  });

  it("L3-4: 단일 진실 동치 — resolveEstateItemValue ≡ getValuatedAmount ≡ computeStockValuation", () => {
    const item = listedItem(NEW_SHARE_A);
    expect(resolveEstateItemValue(item)).toBe(4_987_700);
    expect(getValuatedAmount(item)).toBe(4_987_700);
    expect(computeStockValuation(item)).toBe(4_987_700);
  });

  it("L3-6: 신주 ON인데 산식 입력 누락 → 가목 평가액으로 떨어지지 않고 0 (⑧·⑫가 막는 입력)", () => {
    expect(computeStockValuation(listedItem({ isCapitalIncreaseUnlistedShare: true }))).toBe(0);
    expect(computeStockValuation(listedItem({ ...NEW_SHARE_A, dividendFiscalYearStartDate: undefined }))).toBe(0);
  });

  it("L3-6b: 단서 ON → 배당차액 없이 가목 평가액 (사업연도개시일·배당기산일 불필요)", () => {
    const item = listedItem({
      isCapitalIncreaseUnlistedShare: true,
      faceValuePerShare: 5_000,
      priorDividendRate: 0.05,
      dividendBaseDateSameAsListed: true,
    });
    expect(computeStockValuation(item)).toBe(5_000_000);
  });

  it("L3-7: §63③ 할증 미적용(선재 불변) — isSection22MajorShareholder=true여도 ×1.2 없음", () => {
    const item = listedItem({ ...NEW_SHARE_A, isSection22MajorShareholder: true });
    expect(computeStockValuation(item)).toBe(4_987_700);
    expect(isSection22MajorShareholderExcluded(item)).toBe(true);
  });

  it("L3-8: 가업상속공제 전파 — deriveFamilyBusinessValue가 차감 후 값 산입", () => {
    const item = listedItem({ ...NEW_SHARE_A, familyBusinessCategory: "corporate_stock" });
    expect(deriveFamilyBusinessValue([item])).toBe(4_987_700);
  });

  it("회귀: 신주 아닌 listed_stock 기존 동작 불변 (floor(avg)×shares)", () => {
    expect(computeStockValuation(listedItem({}))).toBe(5_000_000);
    expect(computeStockValuation(listedItem({ listedStockAvgPrice: 0 }))).toBe(0);
  });
});

describe("별지 갑지 ⑫·⑭·⑮ echo (evaluateListedStock) — ⑭는 평가기준일이 아니라 사업연도개시일 기준", () => {
  it("평가기준일을 바꿔도 ⑭·⑮ 불변 (구 정의 `평가기준일 − 배당기산일`이면 달라진다)", () => {
    const a = evaluateListedStock(listedItem(NEW_SHARE_A), { valuationDate: "2022-09-30" });
    const b = evaluateListedStock(listedItem(NEW_SHARE_A), { valuationDate: "2022-12-31" });
    for (const r of [a, b]) {
      expect(r.besshiData?.page1Values.priorDividendAmount).toBe(250);
      expect(r.besshiData?.page1Values.daysUntilDividendBase).toBe(181);
      expect(r.besshiData?.page1Values.dividendDifference).toBe(123);
      expect(r.besshiData?.page1Values.perShareValue).toBe(49_877);
    }
  });

  it("산식 입력 누락이면 throw — 가목 평가액으로 조용히 떨어지지 않는다", () => {
    expect(() =>
      evaluateListedStock(listedItem({ ...NEW_SHARE_A, dividendFiscalYearStartDate: undefined }), { valuationDate: "2022-09-30" }),
    ).toThrow(/사업연도개시일/);
  });
});
