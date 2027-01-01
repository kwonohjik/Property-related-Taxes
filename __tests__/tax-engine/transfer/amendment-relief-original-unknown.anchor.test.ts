/**
 * anchor(엔진): 당초 지방소득세를 모르는 정정 — 당초 신고에서 지방소득세만 완화 세율이었을 수 있는 양도의 범위(2026년 9~12월 · 부담부증여 8~12월 —
 * 국세는 2026년, 지방소득세는 2027년에 신고해 지방세법 부칙 §10②만 적용되는 경우)와,
 * 정상 경로를 거치지 않는 재개발 완공주택 · §155⑳ 거주주택 특례 경로. 화면에서 시작하는 경로는 `amendment-local-income-tax-2027.wiring.anchor`가 본다.
 */
import { describe, expect, it } from "vitest";
import { case44RedevelopmentInfo } from "@/__tests__/tax-engine/transfer-tax/redevelopment/_helpers";
import { mayHaveFiledLocalOnlyRelief } from "@/lib/tax-engine/transfer-amendment-2027";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();

it("국세·지방의 신고 연도가 갈릴 수 있는 2026년 주택 양도만 — 일반 9.1.~12.31., 부담부증여 8.1.~12.31.", () => {
  const at = (d: string, ...kinds: TransferTaxInput["propertyType"][]) => mayHaveFiledLocalOnlyRelief(kinds.map((propertyType) => ({ transferDate: D(d), propertyType })));
  // 2027년부터는 국세 · 지방 모두 완화라 당초 지방소득세가 국세의 10%다
  expect(["2026-08-31", "2026-09-01", "2026-12-31", "2027-01-01", "2028-12-31"].map((d) => at(d, "housing"))).toEqual([false, true, true, false, false]);
  const gift = (d: string) => mayHaveFiledLocalOnlyRelief([{ transferDate: D(d), propertyType: "housing", transferType: "burdened_gift" }]);
  expect(["2026-07-31", "2026-08-01", "2026-12-31", "2027-01-01"].map(gift)).toEqual([false, true, true, false]);
  expect((["housing", "redevelopment_apt", "mixed-use-house", "land", "building", "right_to_move_in", "presale_right"] as const).map((k) => at("2026-10-15", k))).toEqual([true, true, true, false, false, false, false]);
  expect([at("2026-10-15", "land", "housing"), at("2026-10-15", "land", "building"), at("2026-10-15")]).toEqual([true, false, false]);
});

it("2026년 양도분의 신고 시기 답은 보지 않는다 — 정정하면서 고친 답이라 당초 신고가 어땠는지 알 수 없다", () => {
  const at = (d: string, filedFrom2027: TransferTaxInput["filedFrom2027"]) => {
    const sold = { transferDate: D(d), propertyType: "housing" as const, filedFrom2027 };
    return mayHaveFiledLocalOnlyRelief([sold]);
  };
  expect(([undefined, "yes", "unknown", "no"] as const).map((f) => at("2026-12-31", f))).toEqual([true, true, true, true]);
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
    const inPeriod = run("2026-10-15");
    if (name.startsWith("§155⑳")) expect(inPeriod.rentalHousingExceptionDetail?.applied).toBe(true);
    expect(inPeriod.localIncomeTaxDetail, "정정 뒤에는 갈리지 않는다").toBeUndefined();
    const detail = inPeriod.amendmentDetail!;
    expect(detail.additionalTax).toBeGreaterThan(0);
    expect(detail.additionalLocalIncomeTax).toBe(Math.floor(detail.additionalTax / 10));
    expect(detail.localIncomeTaxNote).toContain("지방소득세만 다주택 중과 가산율 완화(지방세법 §103의3 ⑪)를 적용해 신고했다면");
    // 당초 지방소득세를 알거나 신고 연도가 갈릴 수 없는 양도면 확정된 금액이다
    expect(run("2026-10-15", { originalLocalDeterminedTax: 1_000_000 }).amendmentDetail!.localIncomeTaxNote).toBeUndefined();
    expect(run("2026-05-09").amendmentDetail!.localIncomeTaxNote).toBeUndefined();
    // LI2-15 — 2027년 양도는 국세 · 지방이 함께 완화라 차액의 10%로 확정된다
    expect(run("2027-06-01").amendmentDetail!.localIncomeTaxNote).toBeUndefined();
  });
});
