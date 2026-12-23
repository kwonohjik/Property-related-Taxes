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
 * | T2 | 1세대1주택 고가주택(표2, 2022 양도·거주 10년) + 토지(표1) | 「자산별 적용 표 — 표2: H1 · 표1: L1」 · 근거 §95② 표1·표2 |
 * | T3 | [짝] 고가주택(표2) + 차손 토지(공제 0) | 표2 문구 유지(공제 0 자산은 판정에서 제외) |
 * | T4 | 재개발 완공 APT(2018 양도 · 표2 단일축 80%) + 차손 토지 · 대표 자산 거주 60개월 | 「표1 적용」으로 단정하지 않음 — 신고서 ⑯처럼 「자산 안에서 표1·표2 구분」(Fable 검증 F-1) |
 * | T5 | 조특법 §98의2 특칙 주택(표2 보유기간별) + 토지(표1) | 「표1: …」로 지목하지 않음 — ⑯ 06과 같은 「조특법 §98의2① 특칙」(F-2) |
 * | T6 | §98의2 특칙 주택 + 차손 토지(특례 묶음 하나뿐) | 근거 = 단건 §98의2 경로와 같은 「조특법 §98의2① · 소득세법 §95② 표2」(「표1·표2」 아님 · 재검증 N-1) |
 *
 * 판정은 같은 화면 신고서 자산 열 ⑯ 코드의 해석 함수(`resolveLthdFilingKind(breakdownFilingCodeSource(p))`)를 그대로 쓴다.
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
const R982 = { type: "unsold_98_2" as const, isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" as const };
const unsold982 = (id: string) => ({
  ...baseTransferInput({
    transferPrice: 800_000_000, acquisitionPrice: 500_000_000, acquisitionDate: D("2009-06-15"), transferDate: D(TR), householdHousingCount: 2, reductions: [R982],
  } as never),
  propertyId: id, propertyLabel: id,
});
/** `redev-lthd-table2-era-12.anchor.test.ts` 완공 APT 원조합원(2018 양도 → 표2 단일축 80%)과 같은 입력 */
const redevApt = (id: string, tr: string) => ({
  ...baseTransferInput({
    propertyType: "redevelopment_apt", transferPrice: 1_500_000_000, transferDate: D(tr), acquisitionDate: D("2008-01-01"), acquisitionPrice: 100_000_000,
    expenses: 0, useEstimatedAcquisition: false, isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 0,
    redevelopment: {
      subject: "apt", approvalLawBasis: "urban_renovation_art_74", approvalDate: D("2012-03-01"), rightsValue: 250_000_000, settlementDirection: "pay",
      settlementAmount: 136_000_000, preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "housing", completionDate: D("2015-06-01"),
    },
  } as never),
  propertyId: id, propertyLabel: id,
});
const land = (id: string, price = 200_000_000, tr = TR) => ({
  ...baseTransferInput({
    propertyType: "land", transferPrice: price, acquisitionPrice: 150_000_000, acquisitionDate: D("2005-01-01"), transferDate: D(tr), householdHousingCount: 0,
  } as never),
  propertyId: id, propertyLabel: id,
});

function statement(props: Any[], tr = TR) {
  const a: Any = calculateTransferTaxAggregate({ taxYear: Number(tr.slice(0, 4)), annualBasicDeductionUsed: 0, properties: props } as never, rates);
  // 대표 자산 폼 — 거주 60개월(종전 대체 판정 「거주 ≥ 24개월 → 표2」를 부르던 입력)
  const asset = { assetId: props[0].propertyId, assetKind: "housing", acquisitionDate: "2012-06-15", residenceInputMode: "months", residencePeriods: [], residencePeriodMonthsAsset: "60" } as unknown as AssetForm;
  const form = { ...createDefaultTransferFormData(), transferDate: tr, assets: [asset] } as unknown as TransferFormData;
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
    expect(holding.note).toBe("자산별 적용 표 — 표2: H1 · 표1: L1");
    expect(holding.legalBasis).toBe("소득세법 §95② 표1·표2");
    expect(residence.legalBasis).toBe("소득세법 §95② 표1·표2");
  });

  it("T3 [짝] 고가주택(표2) + 차손 토지(공제 0) → 표2 문구 유지", () => {
    const { a, holding } = statement([house("H1"), land("L1", 100_000_000)]);
    expect(a.properties.find((p: Any) => p.propertyId === "L1").longTermHoldingDeduction).toBe(0);
    expect(holding.note).toBe("1세대1주택 고가주택 표2 적용 (거주 ≥ 24개월)");
    expect(holding.legalBasis).toBe("소득세법 §95② 표2");
  });

  it("T4 재개발 2018 양도(표2 단일축) + 차손 토지 · 대표 거주 60개월 → 「표1 적용」 아님 · 「자산 안에서 표1·표2 구분」", () => {
    const { a, holding } = statement([redevApt("RD", "2018-06-01"), land("L1", 100_000_000, "2018-06-01")], "2018-06-01");
    expect(a.properties.find((p: Any) => p.propertyId === "RD").longTermHoldingDeduction).toBeGreaterThan(0);
    expect(holding.note).toBe("적용 표 — 자산 안에서 표1·표2 구분(자산별 펼침 참고): RD");
    expect(holding.note).not.toContain("표1 적용");
    expect(holding.legalBasis).toBe("소득세법 §95② 표1·표2");
  });

  it("T5 §98의2 특칙 주택 + 토지(표1) → 「표1: U982」로 지목하지 않음 · ⑯ 06과 같은 특칙", () => {
    const { a, holding } = statement([unsold982("U982"), land("L1")]);
    expect(a.properties.find((p: Any) => p.propertyId === "U982").unsold982Detail?.lthd982Echo?.outcome).toBe("table2_holding");
    expect(holding.note).toBe("자산별 적용 표 — 조특법 §98의2① 특칙(표2 보유기간별): U982 · 표1: L1");
  });

  it("T6 §98의2 특칙 주택 + 차손 토지 → 특례 근거(「표1·표2」 아님)", () => {
    const { a, holding, residence } = statement([unsold982("U982"), land("L1", 100_000_000)]);
    expect(a.properties.find((p: Any) => p.propertyId === "L1").longTermHoldingDeduction).toBe(0);
    expect(holding.note).toBe("적용 표 — 조특법 §98의2① 특칙(표2 보유기간별): U982");
    expect(holding.legalBasis).toBe("조특법 §98의2① · 소득세법 §95② 표2");
    expect(residence.legalBasis).toBe("조특법 §98의2① · 소득세법 §95② 표2");
  });
});
