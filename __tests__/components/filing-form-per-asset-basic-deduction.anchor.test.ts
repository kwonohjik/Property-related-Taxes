/**
 * anchor: 신고서 양식(다건·지분 분할) — 기본공제·과세표준을 **자산 열마다** 싣는다.
 *
 * ## 결함 (2026-12-22 사용자 지적)
 *
 * 목동 아파트 지분 60%(상속 2008) + 40%(매매 2024) 같은 날 양도. 엔진은 기본공제 250만원을 60% 세율 지분에
 * 배정했는데(`allocatedBasicDeduction` · 같은 날 양도 = 납세자 유리 순서), 신고서 표가 기본공제·과세표준을
 * 「합산-only」로 비워(자산 셀 `-`) **어느 지분에서 빠졌는지 보이지 않았다**. 바로 아래 산출세액은 자산별로 떠서
 * 30,282,353 × 15% − 1,260,000 = 3,282,352 · (63,200,000 − 2,500,000) × 60% = 36,420,000 의 근거가 표에 없었다.
 *
 * 값: 엔진 실측(`/api/calc/transfer` 응답 `aggregated.properties[].allocatedBasicDeduction`·`taxBaseShare`).
 */
import { describe, it, expect } from "vitest";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";

const breakdown = (propertyId: string, income: number, basic: number | undefined, base: number | undefined, refTax: number) =>
  ({
    propertyId,
    propertyLabel: propertyId,
    transferPrice: 0,
    acquisitionPrice: 0,
    necessaryExpense: 0,
    capitalExpenditureForDisplay: 0,
    transferGain: income,
    isExempt: false,
    income,
    incomeAfterOffset: income,
    longTermHoldingDeduction: 0,
    ...(basic === undefined ? {} : { allocatedBasicDeduction: basic }),
    ...(base === undefined ? {} : { taxBaseShare: base }),
    refCalculatedTax: refTax,
    refDeterminedTax: refTax,
  }) as unknown as PerPropertyBreakdown;

const aggregated = {
  totalIncomeAfterOffset: 93_482_353,
  basicDeduction: 2_500_000,
  taxBase: 90_982_353,
  calculatedTax: 39_702_352,
  reductionAmount: 0,
  determinedTax: 39_702_352,
  penaltyTax: 0,
  localIncomeTax: 3_970_235,
  priorPaidTax: 0,
  settlementAdditionalPayable: 0,
  priorPaidLocalTax: 0,
  settlementLocalPayable: 0,
} as unknown as AggregateMeta["aggregated"];

function form(kind: "housing" | "general_building") {
  const f = createDefaultTransferFormData();
  f.transferDate = "2026-02-16";
  f.assets[0] = { ...f.assets[0], assetKind: kind, acquisitionDate: "2008-05-05" };
  return f;
}

function cell(rows: ReturnType<typeof buildAggregateRows>, label: string, col: string) {
  const r = rows.find((x) => x.label === label);
  return r?.values[col as keyof typeof r.values] ?? null;
}

describe("PB-1 지분 60%·40% — 기본공제는 40% 지분 열에, 과세표준은 지분마다", () => {
  const meta: AggregateMeta = {
    properties: [breakdown("primary", 30_282_353, 0, 30_282_353, 3_282_352), breakdown("s2", 63_200_000, 2_500_000, 60_700_000, 36_420_000)],
    aggregated,
  };
  const rows = buildAggregateRows({} as unknown as TransferTaxResult, meta, form("housing"));

  it("기본공제 — 60% 지분 0 · 40% 지분 2,500,000 · 합계 2,500,000", () => {
    expect(cell(rows, "기본공제", "primary")).toBe(0);
    expect(cell(rows, "기본공제", "s2")).toBe(2_500_000);
    expect(cell(rows, "기본공제", "total")).toBe(2_500_000);
  });

  it("과세표준 — 30,282,353 · 60,700,000 · 합계 90,982,353 (자산 합 = 합계)", () => {
    expect(cell(rows, "과세표준", "primary")).toBe(30_282_353);
    expect(cell(rows, "과세표준", "s2")).toBe(60_700_000);
    expect(cell(rows, "과세표준", "total")).toBe(90_982_353);
  });
});

describe("PB-2 범위 가드", () => {
  it("일반건물 계산 파트 열은 종전대로 비운다", () => {
    const meta: AggregateMeta = {
      properties: [breakdown("land", 40_000_000, 2_500_000, 37_500_000, 5_000_000), breakdown("building1", 10_000_000, 0, 10_000_000, 1_000_000)],
      aggregated,
    };
    const rows = buildAggregateRows({} as unknown as TransferTaxResult, meta, form("general_building"));
    expect(cell(rows, "기본공제", "land")).toBeNull();
    expect(cell(rows, "과세표준", "building1")).toBeNull();
    expect(cell(rows, "과세표준", "total")).toBe(90_982_353);
  });

  it("배정값이 없는 옛 저장 결과는 비운다(0으로 꾸며 내지 않는다)", () => {
    const meta: AggregateMeta = { properties: [breakdown("primary", 30_282_353, undefined, undefined, 3_282_352)], aggregated };
    const rows = buildAggregateRows({} as unknown as TransferTaxResult, meta, form("housing"));
    expect(cell(rows, "기본공제", "primary")).toBeNull();
    expect(cell(rows, "과세표준", "primary")).toBeNull();
  });
});
