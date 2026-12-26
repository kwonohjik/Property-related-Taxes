/**
 * 주택보다 나중에 취득한 부수토지의 거주요건 — 엔진 술어 경계(T11)와 공통 술어를 쓰는 경로(§155⑳ A · 다건)의 반영(T12).
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md` §2 성립 조건 1~6.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { laterLandExclusionCause } from "@/lib/tax-engine/transfer-tax-appurtenant-land";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const rates = makeMockRates();
const D = (s: string) => new Date(s);
const GANGNAM = "1168010600";
const CHUNCHEON = "5111010100";

/** 건물 2015-03-15 · 토지 2019-03-15 별개 취득 · 9억 · 1세대1주택 · 거주 0 */
const house = (over: Partial<TransferTaxInput> = {}): TransferTaxInput =>
  baseTransferInput({
    propertyType: "housing", transferPrice: 900_000_000, acquisitionPrice: 500_000_000,
    landTransferPrice: 360_000_000, buildingTransferPrice: 540_000_000,
    landStandardPriceAtTransfer: 200_000_000, buildingStandardPriceAtTransfer: 300_000_000,
    landAcquisitionPrice: 300_000_000, buildingAcquisitionPrice: 200_000_000,
    acquisitionDate: D("2015-03-15"), landAcquisitionDate: D("2019-03-15"), transferDate: D("2026-06-10"),
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
    residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 1, expenses: 0, annualBasicDeductionUsed: 0,
    regionCode: GANGNAM, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
    ...over,
  });

describe("T11 `laterLandExclusionCause` 경계", () => {
  it("조정대상지역에서 나중에 산 토지 · 거주 0 → 거주요건", () => {
    expect(laterLandExclusionCause(house())).toBe("residence");
  });

  it("토지 보유기간 중 거주 23개월 → 거주요건 · 24개월 → 제외 없음", () => {
    expect(laterLandExclusionCause(house({ residencePeriodMonths: 60, landHoldingResidenceMonths: 23 }))).toBe("residence");
    expect(laterLandExclusionCause(house({ residencePeriodMonths: 60, landHoldingResidenceMonths: 24 }))).toBeNull();
  });

  it("직접 입력 개월은 min(거주, 토지 보유 개월)", () => {
    expect(laterLandExclusionCause(house({ residencePeriodMonths: 23 }))).toBe("residence");
    expect(laterLandExclusionCause(house({ residencePeriodMonths: 24 }))).toBeNull();
  });

  it("토지 취득일 2017-08-02는 적용 없음 · 2017-08-03부터 적용", () => {
    expect(laterLandExclusionCause(house({ landAcquisitionDate: D("2017-08-02") }))).toBeNull();
    expect(laterLandExclusionCause(house({ landAcquisitionDate: D("2017-08-03") }))).toBe("residence");
  });

  it("같은 날 · 토지 먼저 → 적용 없음(주택의 판정)", () => {
    expect(laterLandExclusionCause(house({ acquisitionDate: D("2019-03-15") }))).toBeNull();
    expect(laterLandExclusionCause(house({ acquisitionDate: D("2020-03-15") }))).toBeNull();
  });

  it("보유요건 미달과 겹치면 보유가 우선", () => {
    expect(laterLandExclusionCause(house({ landAcquisitionDate: D("2025-01-10") }))).toBe("holding");
  });

  it("법정동코드가 없으면 `landWasRegulatedAtAcquisition` · 둘 다 없으면 걸지 않는다 · 코드가 있으면 코드가 우선", () => {
    expect(laterLandExclusionCause(house({ regionCode: undefined, landWasRegulatedAtAcquisition: true }))).toBe("residence");
    expect(laterLandExclusionCause(house({ regionCode: undefined }))).toBeNull();
    expect(laterLandExclusionCause(house({ regionCode: CHUNCHEON, landWasRegulatedAtAcquisition: true }))).toBeNull();
  });

  it("1세대 아님 · 부담부증여 · 건물만 본인 → 걸지 않는다", () => {
    expect(laterLandExclusionCause(house({ isOneHousehold: false }))).toBeNull();
    expect(laterLandExclusionCause(house({ transferType: "burdened_gift" }))).toBeNull();
    expect(laterLandExclusionCause(house({ selfOwns: "building_only" }))).toBeNull();
  });
});

describe("동일세대 증여·상속(`landSameHousehold`)", () => {
  const gift = (basis: string, o: Partial<NonNullable<TransferTaxInput["landSameHousehold"]>> = {}) => ({ cause: "gift" as const, basisDate: D(basis), ...o });
  const taxed = (o: Partial<TransferTaxInput>) => laterLandExclusionCause(house(o)) === "residence";
  /** 토지 2021-03-15 증여(강남 — 지정 중) */
  const later = { landAcquisitionDate: D("2021-03-15"), landAcquisitionCause: "gift" as const };

  it("증여자 취득일 3구간 — 주택 취득일 이전 · 2017.8.3. 전 · 지정 중", () => {
    expect(taxed({ ...later, landSameHousehold: gift("2015-03-15") })).toBe(false);
    expect(taxed({ ...later, landSameHousehold: gift("2017-08-02") })).toBe(false);
    expect(taxed({ ...later, landSameHousehold: gift("2017-08-03") })).toBe(true);
  });

  it("증여자 취득일부터의 거주 23개월 → 과세 · 24개월 → 제외 없음", () => {
    const at = (residenceMonths: number) =>
      taxed({ ...later, residencePeriodMonths: 60, landHoldingResidenceMonths: 0, landSameHousehold: gift("2019-03-15", { residenceMonths }) });
    expect(at(23)).toBe(true);
    expect(at(24)).toBe(false);
  });

  it("거울상 — 증여자 취득 때 지정, 증여 때 비지정이면 요건 없음(둘 다 지정일 때만)", () => {
    expect(taxed({ ...later, regionCode: undefined, landWasRegulatedAtAcquisition: false, landSameHousehold: gift("2019-03-15", { wasRegulatedAtBasisDate: true }) })).toBe(false);
    expect(taxed({ ...later, regionCode: undefined, landWasRegulatedAtAcquisition: true, landSameHousehold: gift("2019-03-15", { wasRegulatedAtBasisDate: true }) })).toBe(true);
  });

  it("동일세대여도 보유요건(증여일부터 2년)은 그대로다", () => {
    expect(laterLandExclusionCause(house({ landAcquisitionDate: D("2025-01-10"), landAcquisitionCause: "gift", landSameHousehold: gift("2015-03-15") }))).toBe("holding");
  });
});

describe("R10 — 삭제 전 4호·장기저당(§155의2) 거주 면제는 토지에도 미친다(현행 유지)", () => {
  /** 2019.12.16. 이전 등록 신청 · 임대의무 준수 · 5% 이내 — 부칙 제30395호 제38조② */
  const rental4ho = {
    businessRegistrationApplicationDate: D("2019-06-01"),
    rentalRegistrationApplicationDate: D("2019-06-01"),
    regulatedOneHouseAtApplication: true,
    statusAtTransfer: "maintained" as const,
    transferredDuringMandatoryPeriod: false,
    rentIncreaseOver5Percent: false,
  };

  it("4호 요건을 채우면 토지분도 제외하지 않는다", () => {
    const input = house({ oneHouseExemptionProviso: { reason: "rental_registration_4ho", rentalRegistration4ho: rental4ho } });
    expect(laterLandExclusionCause(input)).toBeNull();
  });

  it("장기저당담보주택 — 계약 요건을 채우고 담보주택을 양도하면 제외 없음, 담보주택이 아니면 거주요건", () => {
    const mortgage = (isTransferredHouseMortgaged: boolean) =>
      house({
        longTermMortgageHouse: {
          parentalCareMerge: false,
          borrowerAgeAtContract: 60,
          contractYears: 10,
          maturityLumpSumRepayment: true,
          transferredBeforeMaturity: false,
          isTransferredHouseMortgaged,
        },
      } as Partial<TransferTaxInput>);
    expect(laterLandExclusionCause(mortgage(true))).toBeNull();
    expect(laterLandExclusionCause(mortgage(false))).toBe("residence");
  });
});

describe("T12 공통 술어를 쓰는 경로", () => {
  it("단건: 토지분만 과세 — 6,000만원 차익 · 장특 14%(7년) · 기본공제 250만 → 산출세액 6,105,000", () => {
    const r = calculateTransferTax(house(), rates);
    expect(r.splitDetail?.laterLandExemptExcluded).toBe(true);
    expect(r.splitDetail?.laterLandExemptCause).toBe("residence");
    expect(r.calculatedTax).toBe(6_105_000);
  });

  it("다건(1건): 단건과 같은 산출세액", () => {
    const item = { ...house(), propertyId: "p1", propertyLabel: "주택" } as unknown as TransferTaxItemInput;
    const a = calculateTransferTaxAggregate({ taxYear: 2026, properties: [item], annualBasicDeductionUsed: 0 }, rates);
    expect(a.calculatedTax).toBe(6_105_000);
  });

  it("§155⑳ A — 거주주택의 나중 취득 토지도 거주요건을 건다(특례 on = off)", () => {
    const unit = {
      businessRegistrationDate: D("2018-06-01"), rentalRegistrationDate: D("2018-06-01"), rentalCategory: "long_general" as const,
      rentalAcquisitionType: "purchase" as const, isApartment: false, region: "non-metro" as const, isExcluded918Rule: false,
      standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false, rentalMonths: 96, rentalAutoTermination: false, requirementsConfirmed: true,
    };
    // 거주 60개월은 전부 토지 취득 전(토지 보유 중 0)
    const facts = { residencePeriodMonths: 60, landHoldingResidenceMonths: 0 };
    const off = calculateTransferTax(house(facts), rates);
    const on = calculateTransferTax(house({ ...facts, rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [unit] } } as never), rates);
    expect(on.rentalHousingExceptionDetail?.applied).toBe(true);
    expect(off.calculatedTax).toBeGreaterThan(0);
    expect(on.calculatedTax).toBe(off.calculatedTax);
    expect(on.splitDetail?.laterLandPart?.gain).toBe(60_000_000);
  });
});
