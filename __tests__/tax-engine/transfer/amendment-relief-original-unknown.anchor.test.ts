/**
 * anchor(엔진): 당초 지방소득세를 모르는 정정 — 당초 신고가 중과 가산율 완화(소득세법 §104⑧ · 부칙 §14②)였을 수 있는 양도의 범위와,
 * 정상 경로를 거치지 않는 재개발 완공주택 · §155⑳ 거주주택 특례 경로. 화면에서 시작하는 경로는 `amendment-local-income-tax-2027.wiring.anchor`가 본다.
 */
import { describe, expect, it } from "vitest";
import { case44RedevelopmentInfo } from "@/__tests__/tax-engine/transfer-tax/redevelopment/_helpers";
import { mayHaveFiledWithRelief } from "@/lib/tax-engine/transfer-amendment-2027";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();

it("완화 기간(2026.5.10.~2028.12.31.)에 양도한 주택이 하나라도 있으면 그럴 수 있다", () => {
  const at = (d: string, ...kinds: TransferTaxInput["propertyType"][]) => mayHaveFiledWithRelief(kinds.map((propertyType) => ({ transferDate: D(d), propertyType })));
  expect(["2026-05-09", "2026-05-10", "2028-12-31", "2029-01-01"].map((d) => at(d, "housing"))).toEqual([false, true, true, false]);
  expect((["housing", "redevelopment_apt", "mixed-use-house", "land", "building", "right_to_move_in", "presale_right"] as const).map((k) => at("2027-06-01", k))).toEqual([true, true, true, false, false, false, false]);
  expect([at("2027-06-01", "land", "housing"), at("2027-06-01", "land", "building"), at("2027-06-01")]).toEqual([true, false, false]);
});

it("2026년 양도분은 2027.1.1. 이후 신고했을 때만 완화다 — 「아니오」라고 답한 주택은 뺀다", () => {
  const at = (d: string, ...filed: TransferTaxInput["filedFrom2027"][]) =>
    mayHaveFiledWithRelief(filed.map((filedFrom2027) => ({ transferDate: D(d), propertyType: "housing" as const, filedFrom2027 })));
  expect(([undefined, "yes", "unknown", "no"] as const).map((f) => at("2026-12-31", f))).toEqual([true, true, true, false]);
  expect(at("2026-12-31", "no", undefined)).toBe(true);
  // 2027년 이후 양도분에는 신고 시기 요건이 없다
  expect(at("2027-01-01", "no")).toBe(true);
});

describe("정상 경로 밖의 결과도 같은 표시를 단다", () => {
  const AMEND = {
    originalDeterminedTax: 10_000_000, applyUnderReportingPenalty: false, underReportingReason: "normal" as const, underReductionMode: "auto_48_2" as const, applyLatePaymentPenalty: false,
  };
  const redev = (transferDate: string): Partial<TransferTaxInput> => ({
    propertyType: "redevelopment_apt", transferPrice: 525_000_000, transferDate: D(transferDate), acquisitionDate: D("2005-04-09"), acquisitionPrice: 0, useEstimatedAcquisition: true,
    isOneHousehold: false, residencePeriodMonths: 0, householdHousingCount: 1, standardPriceAtAcquisition: 200_000_000, standardPriceAtTransfer: 400_000_000, redevelopment: case44RedevelopmentInfo(),
  });
  const rental155 = (transferDate: string): Partial<TransferTaxInput> =>
    ({
      transferPrice: 2_000_000_000, acquisitionPrice: 300_000_000, acquisitionDate: D("2014-04-01"), transferDate: D(transferDate), residencePeriodMonths: 120,
      rentalHousingException: {
        applyException: true, scenario: "A",
        rentalUnits: [{
          businessRegistrationDate: D("2018-06-01"), rentalRegistrationDate: D("2018-06-01"), rentalCategory: "long_general", rentalAcquisitionType: "purchase",
          isApartment: false, region: "non-metro", isExcluded918Rule: false, standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false, rentalMonths: 96,
          rentalAutoTermination: false, requirementsConfirmed: true,
        }],
      },
    }) as Partial<TransferTaxInput>;
  it.each([["재개발 완공주택", redev], ["§155⑳ 거주주택 특례", rental155]] as const)("%s", (name, input) => {
    const run = (d: string, o: object = {}) => calculateTransferTax(baseTransferInput({ ...input(d), amendment: { ...AMEND, ...o } }), rates);
    const inPeriod = run("2027-06-01");
    if (name.startsWith("§155⑳")) expect(inPeriod.rentalHousingExceptionDetail?.applied).toBe(true);
    expect(inPeriod.localIncomeTaxDetail, "정정 뒤에는 갈리지 않는다").toBeUndefined();
    const detail = inPeriod.amendmentDetail!;
    expect(detail.additionalTax).toBeGreaterThan(0);
    expect(detail.additionalLocalIncomeTax).toBe(Math.floor(detail.additionalTax / 10));
    expect(detail.localIncomeTaxNote).toContain("중과 가산율 완화(소득세법 §104 ⑧)를 적용했다면");
    // 당초 지방소득세를 알거나 완화 기간 밖이면 확정된 금액이다
    expect(run("2027-06-01", { originalLocalDeterminedTax: 1_000_000 }).amendmentDetail!.localIncomeTaxNote).toBeUndefined();
    expect(run("2026-05-09").amendmentDetail!.localIncomeTaxNote).toBeUndefined();
  });
});
