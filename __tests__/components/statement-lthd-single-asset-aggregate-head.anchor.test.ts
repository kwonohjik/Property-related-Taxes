/**
 * anchor — 합산 자산 1건(다건 1건 · 이월과세 채무 인수 단일 자산의 묶음 카드 1장) 상세명세서 「장기보유특별공제」 머리 행은
 * **그 자산의 엔진 장특 단계**(단건 명세서와 같은 산식·근거)를 쓴다 (2026-12-24 조사 · 사용자 결정 A).
 *
 * 결함(실측): 어댑터 결과(`aggregateToFilingResult`)에 장특 단계가 없고 율이 「공제액 ÷ 전체 양도차익」이라 대체 산식으로 떨어졌다.
 *   12억 초과 고가주택 표2 「과세대상 양도차익 × 32%」(실제 80%) · 표1 「× 8%」(실제 20%) · 미등기 「× 0% (보유 + 거주)」(배제 사유 없음) ·
 *   토지 「(보유 + 거주)」 · 근거 「§95②·표1·표2」. 값·세액은 맞았다(표시만).
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | S1 | 1세대1주택 고가 표2(20억·거주 120) | 산식·근거 = 단건 명세서 · 「× 80%」 · 「× 32%」 없음 |
 * | S2 | 고가 표1(거주 0) | = 단건 · 「× 20%」 |
 * | S3 | 미등기 주택 | = 단건 「0 — 미등기 …」 |
 * | S4 | 표1 토지 20년 | = 단건 · 「(보유 + 거주)」 없음 |
 * | S5 | 보유 3년 미만 토지 | = 단건(보유연수 산식) |
 * | S6 | 비과세 1주택(엔진 단계 없음) | 종전 대체 산식 그대로 = 단건 |
 * | S7 | 자산 2건(대조) | 「자산별 장기보유특별공제 합계 …」 그대로 |
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { LTHD_EXCLUSION_LABEL } from "@/lib/tax-engine/legal-codes/transfer";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (s: string) => new Date(s);
const rates = makeMockRates();

const highHouse = (extra: Record<string, unknown> = {}) =>
  baseTransferInput({
    propertyType: "housing", acquisitionDate: D("2012-06-15"), transferDate: D("2022-06-15"), transferPrice: 2_000_000_000, acquisitionPrice: 600_000_000,
    expenses: 0, isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 120, annualBasicDeductionUsed: 0, isNonBusinessLand: false,
    finalOneHouseRestart: { hadOtherHouseDisposal: false, disposals: [] },
    ...extra,
  } as never);
const land = (acq: string, tr = "2025-06-15") =>
  baseTransferInput({
    propertyType: "land", transferPrice: 300_000_000, acquisitionPrice: 150_000_000, acquisitionDate: D(acq), transferDate: D(tr), householdHousingCount: 0,
  } as never);
const unregHouse = () =>
  baseTransferInput({
    propertyType: "housing", acquisitionDate: D("2015-06-15"), transferDate: D("2025-06-15"), transferPrice: 2_000_000_000, acquisitionPrice: 600_000_000,
    expenses: 0, householdHousingCount: 2, residencePeriodMonths: 36, annualBasicDeductionUsed: 0, isNonBusinessLand: false, isUnregistered: true,
  } as never);

function formOf(input: Any) {
  const tr = (input.transferDate as Date).toISOString().slice(0, 10);
  const asset = { assetId: "p1", assetKind: "housing", acquisitionDate: (input.acquisitionDate as Date).toISOString().slice(0, 10), residenceInputMode: "months", residencePeriods: [], residencePeriodMonthsAsset: String(input.residencePeriodMonths ?? 0) } as unknown as AssetForm;
  const form = { ...createDefaultTransferFormData(), transferDate: tr, assets: [asset] } as unknown as TransferFormData;
  return { tr, asset, form };
}
/** 같은 입력의 단건 명세서와 합산 1건 명세서 「장기보유특별공제」 행 */
function both(input: Any) {
  const { tr, asset, form } = formOf(input);
  const single = buildStatementItems(calculateTransferTax(input, rates) as Any, form, asset, undefined, undefined).get("ltDeduction")!;
  const a: Any = calculateTransferTaxAggregate({ taxYear: Number(tr.slice(0, 4)), annualBasicDeductionUsed: 0, properties: [{ ...input, propertyId: "p1", propertyLabel: "양도 1번" }] } as never, rates);
  expect(a.properties).toHaveLength(1);
  const agg = buildStatementItems(aggregateToFilingResult(a), form, asset, { properties: a.properties, aggregated: a } as never, undefined).get("ltDeduction")!;
  return { single, agg, a };
}

describe("합산 자산 1건 — 장특 머리 행 = 그 자산의 엔진 장특 단계(단건 명세서와 같음)", () => {
  it("S1 고가주택 표2 → 「× 80%」 · 단건과 같은 산식·근거 · 「× 32%」 없음", () => {
    const { single, agg, a } = both(highHouse());
    expect(a.properties[0].longTermHoldingDeduction).toBe(448_000_000);
    expect(agg.formula).toBe(single.formula);
    expect(agg.legalBasis).toBe(single.legalBasis);
    expect(agg.formula).toContain("× 80%");
    expect(agg.formula).not.toContain("× 32%");
    expect(agg.value).toBe(single.value);
  });

  it("S2 고가주택 표1(거주 0) → 단건과 같음 · 「× 20%」", () => {
    const { single, agg } = both(highHouse({ residencePeriodMonths: 0 }));
    expect(agg.formula).toBe(single.formula);
    expect(agg.formula).toContain("× 20%");
    expect(agg.legalBasis).toBe(single.legalBasis);
  });

  it("S3 미등기 주택 → 단건과 같은 배제 산식", () => {
    const { single, agg } = both(unregHouse());
    expect(agg.formula).toBe(single.formula);
    expect(agg.formula).toContain(LTHD_EXCLUSION_LABEL.unregistered);
    expect(agg.legalBasis).toBe(single.legalBasis);
  });

  it("S4 표1 토지 20년 → 단건과 같음 · 「(보유 + 거주)」 없음", () => {
    const { single, agg } = both(land("2005-01-15"));
    expect(agg.formula).toBe(single.formula);
    expect(agg.formula).not.toContain("(보유 + 거주)");
    expect(agg.legalBasis).toBe(single.legalBasis);
  });

  it("S5 보유 3년 미만 토지 → 단건과 같음(보유연수 산식)", () => {
    const { single, agg } = both(land("2024-01-15"));
    expect(agg.formula).toBe(single.formula);
    expect(agg.formula).toContain("보유 1년");
  });

  it("S6 비과세 1주택(엔진 장특 단계 없음) → 종전 대체 산식 그대로 = 단건", () => {
    const { single, agg, a } = both(highHouse({ transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000 }));
    expect(a.properties[0].isExempt).toBe(true);
    expect(agg.formula).toBe("과세대상 양도차익 × 0% (보유 + 거주)");
    expect(agg.formula).toBe(single.formula);
  });

  it("S8 재개발 완공 APT 1건 → 분기 단계(「인가전 분」)를 머리 산식으로 쓰지 않음 — 종전 대체 산식(Fable 실측)", () => {
    // `statement-lthd-aggregate-table-axis.anchor.test.ts` redevApt와 같은 입력(2018 양도 · 1세대1주택)
    const redev = baseTransferInput({
      propertyType: "redevelopment_apt", transferPrice: 1_500_000_000, transferDate: D("2018-06-15"), acquisitionDate: D("2008-01-01"), acquisitionPrice: 100_000_000,
      expenses: 0, useEstimatedAcquisition: false, isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 0,
      redevelopment: {
        subject: "apt", approvalLawBasis: "urban_renovation_art_74", approvalDate: D("2012-03-01"), rightsValue: 250_000_000, settlementDirection: "pay",
        settlementAmount: 136_000_000, preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "housing", completionDate: D("2015-06-01"),
      },
    } as never);
    const { agg, a } = both(redev);
    expect(a.properties[0].redevelopmentDetail).toBeDefined();
    expect(a.properties[0].steps.some((s: Any) => s.label?.includes("인가전 분 장기보유"))).toBe(true);
    expect(agg.formula).not.toContain("인가전");
    expect(agg.formula).toMatch(/^과세대상 양도차익 × \d+% \(보유 \+ 거주\)$/);
  });

  it("S7 자산 2건(대조) → 자산별 합계 문구 그대로", () => {
    const { tr, asset, form } = formOf(highHouse());
    const a: Any = calculateTransferTaxAggregate({
      taxYear: Number(tr.slice(0, 4)), annualBasicDeductionUsed: 0,
      properties: [{ ...highHouse(), propertyId: "p1", propertyLabel: "H" }, { ...land("2005-01-15", "2022-06-15"), propertyId: "p2", propertyLabel: "L" }],
    } as never, rates);
    const agg = buildStatementItems(aggregateToFilingResult(a), form, asset, { properties: a.properties, aggregated: a } as never, undefined).get("ltDeduction")!;
    expect(agg.formula).toBe("자산별 장기보유특별공제 합계 (공제율은 자산마다 다름 — 자산별 펼침 참고)");
    expect(agg.legalBasis).toBe("소득세법 §95②·표1·표2");
  });
});
