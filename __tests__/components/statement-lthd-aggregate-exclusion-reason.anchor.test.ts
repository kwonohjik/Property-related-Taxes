/**
 * anchor — 다건·묶음 상세명세서 장특 줄에 자산별 **배제 사유**(미등기·중과 등)를 적는다 (계획서 one-house-display-remaining-4 D3 · PR-2).
 *
 * 결함: 엔진은 자산마다 `p.lthdExclusionReason`(미등기·§104⑦ 중과)을 싣는데, 다건 명세서는 그 echo를 읽지 않아
 *   미등기·중과 자산을 「보유 3년 미만 또는 비적용 자산」(보유기간 미달처럼 읽힘)으로 적고, 비고에도 배제 사실이 없었다.
 *   단건 명세서는 같은 자산에 `LTHD_EXCLUSION_LABEL[reason]`을 적는다.
 *
 * 판정은 신고서 ⑯ 03과 같은 함수(`resolveLthdFilingKind(breakdownFilingCodeSource(p)) === "excluded"`) + 사유 echo — 두 칸이 어긋나지 않는다.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | X1 | A 미등기 주택 + 3년 미만 토지 | 자산별 산식 「0 — 미등기 …」(토지는 그대로) · 비고 「장기보유특별공제 없음 (공제액 0원) · 장특 배제 — H미등기: …」 · 근거 §95② |
 * | X2 | B 미등기 주택 + 표1 토지 | 비고 「표1 적용 — … · 장특 배제 — …」 · 근거 §95② 표1 그대로 · 보유·거주 자산 행 산식 |
 * | X3 | C 중과 주택(유예 끔) + 표1 토지 | 같은 규칙, 중과 라벨 |
 * | X4 | D 표2 주택 + 미등기 토지 + 표1 토지 | 「자산별 적용 표 — 표2: H표2 · 표1: L표1 · 장특 배제 — L미등기: …」 · 근거 §95② 표1·표2 그대로 |
 * | X5 | E 미등기 주택 2건 | 비고 = 배제 묶음만(「장기보유특별공제 없음」 없음 — 단건 W7처럼 사유가 먼저) · 근거 §95② |
 * | X6 | F(대조) 3년 미만 토지 + 표1 토지 | 종전 문구 그대로 |
 * | X7 | X1 결과에서 사유 echo 삭제(옛 결과) | 종전 문자열 그대로 |
 * | X8 | 사유 echo + §98의2 `table2_holding` | 배제로 적지 않음(⑯ 06이 먼저) |
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { resolveBreakdownLthdFilingCode } from "@/components/calc/results/transfer/filing-form-codes";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { LTHD_EXCLUSION_LABEL } from "@/lib/tax-engine/legal-codes/transfer";
import { makeMockRates, makeMockRatesWithHouseEngine, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (s: string) => new Date(s);
const TR = "2025-06-15";
const UNREG = LTHD_EXCLUSION_LABEL.unregistered;
const SURCH = LTHD_EXCLUSION_LABEL.multi_house_surcharge;
const NO_LTHD = "장기보유특별공제 없음 (공제액 0원)";
const T1_NOTE = "표1 적용 — 거주분 0 (거주 미충족 또는 일반 자산)";

const house = (id: string, extra: Record<string, unknown>, tr = TR) => ({
  ...baseTransferInput({
    propertyType: "housing", acquisitionDate: D("2015-06-15"), transferDate: D(tr), transferPrice: 2_000_000_000, acquisitionPrice: 600_000_000,
    expenses: 0, householdHousingCount: 2, residencePeriodMonths: 36, annualBasicDeductionUsed: 0, isNonBusinessLand: false,
    ...extra,
  } as never),
  propertyId: id, propertyLabel: id,
});
const land = (id: string, acq: string, extra: Record<string, unknown> = {}, tr = TR) => ({
  ...baseTransferInput({
    propertyType: "land", transferPrice: 300_000_000, acquisitionPrice: 150_000_000, acquisitionDate: D(acq), transferDate: D(tr), householdHousingCount: 0,
    ...extra,
  } as never),
  propertyId: id, propertyLabel: id,
});

function run(props: Any[], tr = TR, rates = makeMockRates()) {
  return calculateTransferTaxAggregate({ taxYear: Number(tr.slice(0, 4)), annualBasicDeductionUsed: 0, properties: props } as never, rates) as Any;
}
function statement(a: Any, tr = TR) {
  const asset = { assetId: a.properties[0].propertyId, assetKind: "housing", acquisitionDate: "2015-06-15", residenceInputMode: "months", residencePeriods: [], residencePeriodMonthsAsset: "36" } as unknown as AssetForm;
  const form = { ...createDefaultTransferFormData(), transferDate: tr, assets: [asset] } as unknown as TransferFormData;
  const items = buildStatementItems(aggregateToFilingResult(a), form, asset, { properties: a.properties, aggregated: a } as never, undefined);
  return { lt: items.get("ltDeduction")!, holding: items.get("ltHoldingPart")!, residence: items.get("ltResidencePart")! };
}
const per = (item: Any, label: string) => item.perAsset.find((x: Any) => x.label === label);

describe("다건 상세명세서 장특 — 자산별 배제 사유", () => {
  it("X1 A 미등기 주택 + 3년 미만 토지 → 자산 산식·비고에 미등기 사유 · 근거 §95②", () => {
    const a = run([house("H미등기", { isUnregistered: true }), land("L단기", "2024-01-15")]);
    expect(a.properties.map((p: Any) => [p.longTermHoldingDeduction, p.lthdExclusionReason])).toEqual([[0, "unregistered"], [0, undefined]]);
    const { lt, holding, residence } = statement(a);
    expect(per(lt, "H미등기").formula).toBe(`0 — ${UNREG}`);
    expect(per(lt, "L단기").formula).toBe("보유 3년 미만 또는 비적용 자산");
    expect(holding.note).toBe(`${NO_LTHD} · 장특 배제 — H미등기: ${UNREG}`);
    expect(per(holding, "H미등기").formula).toBe(`0 — ${UNREG}`);
    expect(per(residence, "H미등기").formula).toBe(`0 — ${UNREG}`);
    expect(per(holding, "L단기").formula).toBeUndefined();
    expect(holding.legalBasis).toBe("소득세법 §95②");
    expect(residence.legalBasis).toBe("소득세법 §95②");
  });

  it("X2 B 미등기 주택 + 표1 토지 → 「표1 적용 …」 뒤에 배제 묶음 · 근거 §95② 표1 그대로", () => {
    const a = run([house("H미등기", { isUnregistered: true }), land("L표1", "2005-01-15")]);
    expect(a.properties[1].longTermHoldingDeduction).toBe(45_000_000);
    const { lt, holding, residence } = statement(a);
    expect(per(lt, "H미등기").formula).toBe(`0 — ${UNREG}`);
    expect(holding.note).toBe(`${T1_NOTE} · 장특 배제 — H미등기: ${UNREG}`);
    expect(holding.legalBasis).toBe("소득세법 §95② 표1");
    expect(residence.legalBasis).toBe("소득세법 §95② 표1");
    expect(per(holding, "H미등기").formula).toBe(`0 — ${UNREG}`);
    expect(per(residence, "H미등기").formula).toBe(`0 — ${UNREG}`);
    expect(per(holding, "L표1").formula).toBeUndefined();
  });

  it("X3 C 중과 주택(유예 끔) + 표1 토지 → 중과 라벨", () => {
    const TR_C = "2026-06-01";
    const a = run(
      [house("H중과", { householdHousingCount: 3, isRegulatedArea: true }, TR_C), land("L표1", "2005-01-15", {}, TR_C)],
      TR_C,
      makeMockRatesWithHouseEngine(),
    );
    expect(a.properties[0].lthdExclusionReason).toBe("multi_house_surcharge");
    const { lt, holding } = statement(a, TR_C);
    expect(per(lt, "H중과").formula).toBe(`0 — ${SURCH}`);
    expect(holding.note).toBe(`${T1_NOTE} · 장특 배제 — H중과: ${SURCH}`);
    expect(holding.legalBasis).toBe("소득세법 §95② 표1");
  });

  it("X4 D 표2 주택 + 미등기 토지 + 표1 토지 → 적용 표 묶음 뒤에 배제 묶음 · 묶음에 미등기 토지 없음", () => {
    const a = run([
      house("H표2", { householdHousingCount: 1, isOneHousehold: true, residencePeriodMonths: 120, acquisitionDate: D("2012-06-15") }),
      land("L미등기", "2005-01-15", { isUnregistered: true }),
      land("L표1", "2005-01-15"),
    ]);
    expect(a.properties.map((p: Any) => p.lthdExclusionReason)).toEqual([undefined, "unregistered", undefined]);
    const { holding, residence } = statement(a);
    expect(holding.note).toBe(`자산별 적용 표 — 표2: H표2 · 표1: L표1 · 장특 배제 — L미등기: ${UNREG}`);
    expect(holding.legalBasis).toBe("소득세법 §95② 표1·표2");
    expect(residence.legalBasis).toBe("소득세법 §95② 표1·표2");
  });

  it("X5 E 미등기 주택 2건 → 비고 = 배제 묶음만 · 근거 §95②", () => {
    const a = run([house("H1", { isUnregistered: true }), house("H2", { isUnregistered: true, transferPrice: 1_500_000_000 })]);
    expect(a.properties.map((p: Any) => p.lthdExclusionReason)).toEqual(["unregistered", "unregistered"]);
    const { holding, residence } = statement(a);
    expect(holding.note).toBe(`장특 배제 — H1, H2: ${UNREG}`);
    expect(holding.note).not.toContain(NO_LTHD);
    expect(holding.legalBasis).toBe("소득세법 §95②");
    expect(residence.legalBasis).toBe("소득세법 §95②");
  });

  it("X6 F(대조) 3년 미만 토지 + 표1 토지 → 종전 문구", () => {
    const a = run([land("L단기", "2024-01-15"), land("L표1", "2005-01-15")]);
    const { lt, holding } = statement(a);
    expect(per(lt, "L단기").formula).toBe("보유 3년 미만 또는 비적용 자산");
    expect(holding.note).toBe(T1_NOTE);
    expect(per(holding, "L단기").formula).toBeUndefined();
  });

  it("X7 사유 echo 없는 옛 결과 → 종전 문자열 그대로", () => {
    const a = run([house("H미등기", { isUnregistered: true }), land("L단기", "2024-01-15")]);
    for (const p of a.properties) delete p.lthdExclusionReason;
    const { lt, holding, residence } = statement(a);
    expect(per(lt, "H미등기").formula).toBe("보유 3년 미만 또는 비적용 자산");
    expect(holding.note).toBe(NO_LTHD);
    expect(holding.perAsset!.every((x: Any) => x.formula === undefined)).toBe(true);
    expect(residence.perAsset!.every((x: Any) => x.formula === undefined)).toBe(true);
  });

  it("X8 사유 echo + §98의2 table2_holding → 배제로 적지 않음(⑯ 06과 같은 판정)", () => {
    const a = run([house("H미등기", { isUnregistered: true }), land("L표1", "2005-01-15")]);
    a.properties[0].unsold982Detail = { lthd982Echo: { outcome: "table2_holding", holdingRatePct: 20 } };
    expect(resolveBreakdownLthdFilingCode(a.properties[0])).toBe("06");
    const { lt, holding } = statement(a);
    expect(per(lt, "H미등기").formula).not.toContain(UNREG);
    expect(holding.note).not.toContain("장특 배제");
    expect(per(holding, "H미등기").formula).toBeUndefined();
  });
});
