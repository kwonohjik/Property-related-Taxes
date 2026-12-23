/**
 * anchor — 다건·묶음 상세명세서 「보유 기간분 장특」 줄의 적용 표(표1/표2) 문구·근거 조문은 **자산별 엔진 sub-step**으로 판정한다.
 *
 * 결함(2026-12-23 브라우저 실측 · ⑳ B 주택 + 부수토지 카드 묶음): 두 자산 모두 표1(12년 24%)로 공제했는데 명세서가
 * 「※ 1세대1주택 고가주택 표2 적용 (거주 ≥ 24개월)」 · 근거 「§95② 표2」로 적었다. 묶음·다건 명세서는 합산 어댑터
 * (`aggregateToFilingResult`) 결과로 그리는데, 그 결과에는 자산별 장특 sub-step·`lthdTable2OneHouseAxis`가 없어
 * 대표 자산 거주 개월수(≥ 24)로 떨어졌다.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | T1 | 토지 2건(둘 다 표1) · 대표 자산 거주 60개월 폼 | 「표1 적용 — 거주분 0」 · 근거 §95② 표1 · 「표2 적용」 없음 |
 * | T2 | 1세대1주택 고가주택(표2, 2022 양도·거주 10년) + 토지(표1) | 「자산별 적용 표 상이 — 표2: H1 · 표1: L1」 · 근거 §95② 표1·표2 |
 * | T3 | [짝] 고가주택(표2) + 차손 토지(공제 0) | 표2 문구 유지(공제 0 자산은 판정에서 제외) |
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (s: string) => new Date(s);
const rates = makeMockRates();
const TR = "2022-06-15";

const house = (id: string) => ({
  ...baseTransferInput({
    propertyType: "housing", acquisitionDate: D("2012-06-15"), transferDate: D(TR), transferPrice: 2_000_000_000, acquisitionPrice: 600_000_000,
    expenses: 0, isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 120, annualBasicDeductionUsed: 0, isNonBusinessLand: false,
    finalOneHouseRestart: { hadOtherHouseDisposal: false, disposals: [] },
  } as never),
  propertyId: id, propertyLabel: id,
});
const land = (id: string, price = 200_000_000) => ({
  ...baseTransferInput({
    propertyType: "land", transferPrice: price, acquisitionPrice: 150_000_000, acquisitionDate: D("2005-01-01"), transferDate: D(TR), householdHousingCount: 0,
  } as never),
  propertyId: id, propertyLabel: id,
});

function statement(props: Any[]) {
  const a: Any = calculateTransferTaxAggregate({ taxYear: 2022, annualBasicDeductionUsed: 0, properties: props } as never, rates);
  // 대표 자산 폼 — 거주 60개월(종전 대체 판정 「거주 ≥ 24개월 → 표2」를 부르던 입력)
  const asset = { assetId: props[0].propertyId, assetKind: "housing", acquisitionDate: "2012-06-15", residenceInputMode: "months", residencePeriods: [], residencePeriodMonthsAsset: "60" } as unknown as AssetForm;
  const form = { ...createDefaultTransferFormData(), transferDate: TR, assets: [asset] } as unknown as TransferFormData;
  const items = buildStatementItems(aggregateToFilingResult(a), form, asset, { properties: a.properties, aggregated: a } as never, undefined);
  return { a, holding: items.get("ltHoldingPart")!, residence: items.get("ltResidencePart")! };
}

describe("다건·묶음 상세명세서 장특 줄 — 적용 표는 자산별 엔진 sub-step", () => {
  it("T1 토지 2건(표1) · 대표 자산 거주 60개월 → 「표1 적용」 · §95② 표1", () => {
    const { a, holding, residence } = statement([land("L1"), land("L2", 300_000_000)]);
    expect(a.properties.every((p: Any) => p.longTermHoldingDeduction > 0)).toBe(true);
    expect(holding.note).toBe("표1 적용 — 거주분 0 (거주 미충족 또는 일반 자산)");
    expect(holding.note).not.toContain("표2");
    expect(holding.legalBasis).toBe("소득세법 §95② 표1");
    expect(residence.legalBasis).toBe("소득세법 §95② 표1");
  });

  it("T2 고가주택(표2) + 토지(표1) → 「자산별 적용 표 상이」 · §95② 표1·표2", () => {
    const { a, holding, residence } = statement([house("H1"), land("L1")]);
    expect(a.properties.find((p: Any) => p.propertyId === "H1").filingDisplay?.lthdResidencePart).toBeGreaterThan(0);
    expect(holding.note).toBe("자산별 적용 표 상이 — 표2: H1 · 표1: L1");
    expect(holding.legalBasis).toBe("소득세법 §95② 표1·표2");
    expect(residence.legalBasis).toBe("소득세법 §95② 표1·표2");
  });

  it("T3 [짝] 고가주택(표2) + 차손 토지(공제 0) → 표2 문구 유지", () => {
    const { a, holding } = statement([house("H1"), land("L1", 100_000_000)]);
    expect(a.properties.find((p: Any) => p.propertyId === "L1").longTermHoldingDeduction).toBe(0);
    expect(holding.note).toBe("1세대1주택 고가주택 표2 적용 (거주 ≥ 24개월)");
    expect(holding.legalBasis).toBe("소득세법 §95② 표2");
  });
});
