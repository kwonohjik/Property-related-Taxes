/**
 * anchor — 상세명세서 「보유 기간분 장특」 비고의 표2 문구는 「1세대1주택 표2 적용」이다(사용자 결정 A, 2026-12-24).
 *
 * 종전 「1세대1주택 고가주택 표2 적용 (거주 ≥ 24개월)」은 법령상 틀리는 결과가 실측됐다(KoreanLaw MCP 원문 대조):
 *  - 소득세법 §95② 단서 표2 대상은 「대통령령으로 정하는 1세대 1주택」 — 고가주택 한정은 없다(고가주택은 ③에만).
 *  - 영 §159의3 2019.12.31. 시행본(MST 212809)까지는 거주 요건이 없다 — 「보유기간 중 거주기간이 2년 이상」은 2020.1.1. 시행본
 *    (MST 207800)부터이고 대통령령 제29242호 부칙 제3조로 그 이후 양도분부터 적용.
 *  - 2020.1.1. 이후에도 상생임대(영 §155의3① 「거주기간의 제한을 받지 않는다」)·동일세대 통산(사전-2025-법규재산-0506)으로
 *    본인 거주 2년 미만인 표2가 있다.
 * 또 공제액 0원(전액 비과세·양도차손)인 결과는 판정 표지가 없어 화면 거주 ≥ 24개월로 「표2」가 추정돼 2주택 차손에도 붙었다.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | W1 | 2018-06 양도 · 20억 · 1세대1주택 · 거주 0 (표2 단일축 80%) | 「1세대1주택 표2 적용」 — 「고가주택」·「거주 ≥ 24개월」 없음 |
 * | W2 | 2022-06 양도 · 20억 · 거주 120 (표2 보유+거주) | 같은 문구 |
 * | W3 | 2주택 · 양도차손 · 화면 거주 36 | 「장기보유특별공제 없음 (공제액 0원)」 · 근거 §95② · 표 산식 없음 |
 * | W4 | 1세대1주택 8억 전액 비과세 · 화면 거주 36 | 같은 「없음」 |
 * | W5 | [짝] 2주택 · 표1 공제 · 화면 거주 36 | 종전 「표1 적용 — 거주분 0」 그대로 |
 * | W6 | 다건 — 2주택 차손 + 토지 차손 | 「없음」 |
 * | W7 | 미등기 2주택 10년(배제 — 공제 0원) | 비고 = 배제 사유 · 근거 §95②(종전 「§95② 표1」 — 표로 계산한 결과가 아니다) |
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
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

const input = (acq: string, tr: string, over: Partial<TransferTaxInput>): TransferTaxInput =>
  baseTransferInput({
    propertyType: "housing", acquisitionDate: D(acq), transferDate: D(tr), transferPrice: 2_000_000_000, acquisitionPrice: 600_000_000,
    expenses: 0, isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 0, annualBasicDeductionUsed: 0, isNonBusinessLand: false,
    finalOneHouseRestart: { hadOtherHouseDisposal: false, disposals: [] },
    ...over,
  } as Partial<TransferTaxInput>);

/** 화면 폼 — 대표 자산 거주 개월(`residencePeriodMonthsAsset`)이 종전 대체 판정 「거주 ≥ 24 → 표2」의 입력이다. */
const form = (acq: string, tr: string, residenceMonths: number) => {
  const asset = { assetId: "primary", assetKind: "housing", acquisitionDate: acq, residenceInputMode: "months", residencePeriods: [], residencePeriodMonthsAsset: String(residenceMonths) } as unknown as AssetForm;
  return { asset, form: { ...createDefaultTransferFormData(), transferDate: tr, assets: [asset] } as unknown as TransferFormData };
};

function single(acq: string, tr: string, formResidence: number, over: Partial<TransferTaxInput>) {
  const r = calculateTransferTax(input(acq, tr, over), rates);
  const { asset, form: f } = form(acq, tr, formResidence);
  const items = buildStatementItems(r, f, asset, undefined, undefined);
  return { r, holding: items.get("ltHoldingPart")!, residence: items.get("ltResidencePart")! };
}

describe("상세명세서 장특 줄 — 표2 문구에 「고가주택」·「거주 ≥ 24개월」을 단정하지 않는다", () => {
  it("W1 2018 양도 · 거주 0 · 표2 단일축 → 「1세대1주택 표2 적용」", () => {
    const { r, holding } = single("2008-06-15", "2018-06-15", 0, {});
    expect(r.longTermHoldingDeduction).toBe(616_000_000);
    expect(holding.note).toBe("1세대1주택 표2 적용");
    expect(holding.note).not.toContain("고가주택");
    expect(holding.note).not.toContain("거주 ≥");
  });

  it("W2 2022 양도 · 거주 120 · 표2 보유+거주 → 같은 문구", () => {
    const { r, holding, residence } = single("2012-06-15", "2022-06-15", 120, { residencePeriodMonths: 120 });
    expect(r.longTermHoldingDeduction).toBe(448_000_000);
    expect(residence.value).toBe(224_000_000);
    expect(holding.note).toBe("1세대1주택 표2 적용");
  });
});

describe("공제액 0원 결과 — 표1·표2를 단정하지 않는다", () => {
  it("W3 2주택 양도차손 · 화면 거주 36 → 「장기보유특별공제 없음」 · 근거 §95② · 표 산식 없음", () => {
    const { r, holding, residence } = single("2015-06-15", "2025-06-15", 36, {
      householdHousingCount: 2, transferPrice: 500_000_000, acquisitionPrice: 600_000_000, residencePeriodMonths: 36,
    });
    expect(r.transferGain).toBeLessThan(0);
    expect(r.longTermHoldingDeduction).toBe(0);
    expect(holding.note).toBe("장기보유특별공제 없음 (공제액 0원)");
    for (const it of [holding, residence]) {
      expect(it.legalBasis).toBe("소득세법 §95②");
      expect(it.formula).toBe("0 (장기보유특별공제 없음)");
      expect(it.value).toBe(0);
    }
  });

  it("W4 1세대1주택 8억 전액 비과세 · 화면 거주 36 → 「없음」", () => {
    const { r, holding } = single("2015-06-15", "2025-06-15", 36, { transferPrice: 800_000_000, acquisitionPrice: 500_000_000, residencePeriodMonths: 36 });
    expect(r.isExempt).toBe(true);
    expect(holding.note).toBe("장기보유특별공제 없음 (공제액 0원)");
    expect(holding.legalBasis).toBe("소득세법 §95②");
  });

  it("W5 [짝] 2주택 · 표1 공제 · 화면 거주 36 → 종전 「표1 적용」", () => {
    const { r, holding } = single("2015-06-15", "2025-06-15", 36, { householdHousingCount: 2, residencePeriodMonths: 36 });
    expect(r.longTermHoldingDeduction).toBeGreaterThan(0);
    expect(holding.note).toBe("표1 적용 — 거주분 0 (거주 미충족 또는 일반 자산)");
    expect(holding.legalBasis).toBe("소득세법 §95② 표1");
  });

  it("W6 다건 — 차손 주택 + 차손 토지 → 「없음」", () => {
    const land = { ...baseTransferInput({ propertyType: "land", transferPrice: 100_000_000, acquisitionPrice: 150_000_000, acquisitionDate: D("2005-01-01"), transferDate: D("2025-06-15"), householdHousingCount: 0 } as never), propertyId: "L1", propertyLabel: "L1" };
    const house = { ...input("2015-06-15", "2025-06-15", { householdHousingCount: 2, transferPrice: 500_000_000, acquisitionPrice: 600_000_000, residencePeriodMonths: 36 }), propertyId: "H1", propertyLabel: "H1" };
    const a: Any = calculateTransferTaxAggregate({ taxYear: 2025, annualBasicDeductionUsed: 0, properties: [house, land] } as never, rates);
    expect(a.properties.every((p: Any) => p.longTermHoldingDeduction === 0)).toBe(true);
    const { asset, form: f } = form("2015-06-15", "2025-06-15", 36);
    const items = buildStatementItems(aggregateToFilingResult(a), f, { ...asset, assetId: "H1" } as AssetForm, { properties: a.properties, aggregated: a } as never, undefined);
    expect(items.get("ltHoldingPart")!.note).toBe("장기보유특별공제 없음 (공제액 0원)");
    expect(items.get("ltResidencePart")!.legalBasis).toBe("소득세법 §95②");
  });

  it("W7 미등기 2주택(배제) → 비고 = 배제 사유 · 근거 §95②", () => {
    const { r, holding, residence } = single("2015-06-15", "2025-06-15", 36, { householdHousingCount: 2, isUnregistered: true, residencePeriodMonths: 36 });
    expect(r.longTermHoldingDeduction).toBe(0);
    expect(holding.note).toContain("미등기");
    expect(holding.legalBasis).toBe("소득세법 §95②");
    expect(residence.legalBasis).toBe("소득세법 §95②");
  });
});
