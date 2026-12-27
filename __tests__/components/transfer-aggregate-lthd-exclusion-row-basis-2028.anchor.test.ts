/**
 * anchor — 연간 합산 · 함께 양도 상세명세서의 2028.1.1. 이후 중과 장특 배제 「보유 기간분」「거주 기간분」 행 근거는 §95④2호다
 * (단건과 같다). 2027.12.31. 이전 양도와 공제가 있는 자산이 섞인 신고의 근거는 그대로다.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";

const house = (id: string, transferYmd: string, o: object = {}) =>
  ({
    ...baseTransferInput({
      transferDate: new Date(transferYmd), acquisitionDate: new Date("2014-01-01"), transferPrice: 700_000_000, acquisitionPrice: 200_000_000,
      householdHousingCount: 3, isRegulatedArea: true, wasRegulatedAtAcquisition: true, isOneHousehold: false, residencePeriodMonths: 0, ...o,
    }),
    propertyId: id, propertyLabel: id,
  }) as unknown as TransferTaxItemInput;
const rowsOf = (transferYmd: string, ...items: TransferTaxItemInput[]) => {
  const aggregated = calculateTransferTaxAggregate(
    { taxYear: Number(transferYmd.slice(0, 4)), properties: items, annualBasicDeductionUsed: 0 },
    loadFallbackTransferRates(new Date(transferYmd)),
  );
  const rows = buildStatementItems(
    aggregateToFilingResult(aggregated),
    { ...createDefaultTransferFormData(), transferDate: transferYmd },
    undefined,
    { properties: aggregated.properties, aggregated },
    undefined,
  );
  return ["ltDeduction", "ltHoldingPart", "ltResidencePart"].map((k) => rows.get(k)!.legalBasis);
};
const A = "2028-06-01";
const B = "2026-06-01";

describe("배제 자산만 있는 신고", () => {
  it("2028년 이후 — 세 행 모두 §95④2호", () => {
    const b = "소득세법 §95 ④2호";
    expect(rowsOf(A, house("주택 1", A), house("주택 2", A))).toEqual([b, b, b]);
    expect(rowsOf(A, house("주택 1", A))).toEqual([b, b, b]);
  });
  it("2027년 이전 — 종전 근거", () => {
    expect(rowsOf(B, house("주택 1", B), house("주택 2", B)).slice(1)).toEqual(["소득세법 §95②", "소득세법 §95②"]);
  });
});

describe("연간 합산 화면 — 양도일은 양도건 폼에서 읽는다", () => {
  it("2028년 이후", () => {
    const items = [house("주택 1", A), house("주택 2", A)];
    const aggregated = calculateTransferTaxAggregate({ taxYear: 2028, properties: items, annualBasicDeductionUsed: 0 }, loadFallbackTransferRates(new Date(A)));
    const propertyFormMap = new Map(items.map((p) => [p.propertyId, { ...createDefaultTransferFormData(), transferDate: A }]));
    const rows = buildStatementItems(aggregateToFilingResult(aggregated), undefined, undefined, { properties: aggregated.properties, aggregated, propertyFormMap }, undefined);
    expect(["ltHoldingPart", "ltResidencePart"].map((k) => rows.get(k)!.legalBasis)).toEqual(["소득세법 §95 ④2호", "소득세법 §95 ④2호"]);
  });
});

describe("대조 — 공제 자산이 섞이면 적용한 표의 근거 그대로", () => {
  it("2028년 이후", () => {
    const land = house("토지", A, { propertyType: "land", householdHousingCount: 0 });
    expect(rowsOf(A, house("주택 1", A), land).slice(1)).toEqual(["소득세법 §95② 표1", "소득세법 §95② 표1"]);
  });
});
