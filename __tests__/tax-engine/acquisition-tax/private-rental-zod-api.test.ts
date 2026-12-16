/**
 * 민간임대사업자 취득세 감면 — Zod ⑨⑫ 침묵 stripping 방지 + ④ 변환 anchor
 * Zod는 알 수 없는 키를 조용히 버린다 — 신규 10칸이 스키마를 통과해 엔진 입력에 닿는지 확인한다.
 */
import { describe, it, expect } from "vitest";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { buildRentalReductionBody, type RentalFormSlice } from "@/lib/calc/acquisition-tax-api-rental";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";

const body = {
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: 150_000_000, balancePaymentDate: "2025-06-10", houseCountAfter: 1, isRegulatedArea: false, areaSqm: 55, isMetropolitanRegion: false,
  isPrivateRentalReduction: true, rentalRegistrationType: "public_support", rentalRegistrationDate: "2025-06-10",
  rentalRegistrationApplyDate: "", rentalPermitDate: "", rentalUnitKind: "other_multi_unit", rentalFirstFromBuilder: true,
  rentalLongTerm20Units: false, rentalInHousingTradeReportArea: false, minTaxSameOwnerPriorTax: 0,
};

describe("Zod ⑨⑫ — 신규 필드가 스키마를 통과해 엔진에 닿는다", () => {
  it("10칸이 strip되지 않고 감면까지 도달", () => {
    const parsed = acquisitionTaxInputSchema.parse(body);
    expect(parsed.isPrivateRentalReduction).toBe(true);
    expect(parsed.rentalRegistrationType).toBe("public_support");
    expect(parsed.rentalUnitKind).toBe("other_multi_unit");
    expect(parsed.rentalFirstFromBuilder).toBe(true);
    expect(parsed.minTaxSameOwnerPriorTax).toBe(0);
    // 빈 날짜는 undefined로 정규화
    expect(parsed.rentalPermitDate).toBeUndefined();
    const r = calcAcquisitionTax(parsed as never);
    expect(r.reductionType).toBe("private_rental");
    expect(r.reductionAmount).toBe(1_500_000);
  });

  it("등록 유형·대상 구분 enum 밖 값은 거부", () => {
    expect(acquisitionTaxInputSchema.safeParse({ ...body, rentalRegistrationType: "foo" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, rentalUnitKind: "villa" }).success).toBe(false);
  });
});

describe("④ buildRentalReductionBody", () => {
  const form: RentalFormSlice = {
    propertyType: "housing", acquisitionCause: "purchase", isPrivateRentalReduction: true,
    rentalRegistrationType: "long_general", rentalRegistrationDate: "2025-06-10", rentalRegistrationApplyDate: "2020-08-01",
    rentalPermitDate: "2025-01-01", rentalUnitKind: "apartment", rentalFirstFromBuilder: true, rentalLongTerm20Units: false,
    rentalInHousingTradeReportArea: "no", minTaxSameOwnerPriorTax: "1,000,000", areaSqm: "55", isMetropolitanRegion: false,
  };
  it("토글 꺼짐 → 빈 body", () => {
    expect(buildRentalReductionBody({ ...form, isPrivateRentalReduction: false })).toEqual({});
  });
  it("분양 경로: 신청일·최초 분양 싣고 허가일은 숨김 · 합산세액 파싱", () => {
    const b = buildRentalReductionBody(form);
    expect(b.rentalRegistrationApplyDate).toBe("2020-08-01");
    expect(b.rentalFirstFromBuilder).toBe(true);
    expect(b.rentalPermitDate).toBeUndefined();
    expect(b.minTaxSameOwnerPriorTax).toBe(1_000_000);
  });
  it("토지 경로: 허가일만 싣고 신청일·최초 분양은 숨김", () => {
    const b = buildRentalReductionBody({ ...form, propertyType: "land", rentalUnitKind: "other_multi_unit" });
    expect(b.rentalPermitDate).toBe("2025-01-01");
    expect(b.rentalRegistrationApplyDate).toBeUndefined();
    expect(b.rentalFirstFromBuilder).toBeUndefined();
  });
  it("합산세액 빈 칸은 미입력(undefined) — 0과 구분", () => {
    expect(buildRentalReductionBody({ ...form, minTaxSameOwnerPriorTax: "" }).minTaxSameOwnerPriorTax).toBeUndefined();
    expect(buildRentalReductionBody({ ...form, minTaxSameOwnerPriorTax: "0" }).minTaxSameOwnerPriorTax).toBe(0);
  });
  it("물건 유형과 어긋난 대상 구분은 싣지 않는다", () => {
    expect(buildRentalReductionBody({ ...form, rentalUnitKind: "officetel" }).rentalUnitKind).toBeUndefined();
  });
});
