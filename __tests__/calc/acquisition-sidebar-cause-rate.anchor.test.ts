/**
 * 취득세 사이드바 「예상 세율」 × 주택 취득 원인 — 종전에는 원인과 무관하게 유상거래 세율을 써서
 * 신축·증축·부담부증여가 1%로 보였고, 증여·상속은 거래금액 칸이 없어 아예 비었다.
 * 주택이 아닌 부담부증여도 유상분 세율 하나만 보였다(증여분 3.5% 누락).
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";

const rate = (p: Partial<FormState>) =>
  computeAcquisitionSummary({
    ...INITIAL_FORM,
    propertyType: "housing", acquiredBy: "individual", balancePaymentDate: "2026-06-10",
    areaSqm: "84", houseCountAfter: "1",
    ...p,
  } as FormState).estimatedBaseRate;
const std = { standardValue: "500000000" } as const;
const built = { constructionCost: "500000000", usageApprovalDate: "2026-06-10" } as const;

describe("사이드바 예상 세율 — 주택 무상·원시취득·부담부증여", () => {
  it("증여·기부 3.5% · 상속 2.8% · 재산분할 1.5% (거래금액 칸 없이)", () => {
    expect(rate({ acquisitionCause: "gift", ...std })).toBe("3.5%");
    expect(rate({ acquisitionCause: "donation", ...std })).toBe("3.5%");
    expect(rate({ acquisitionCause: "inheritance", ...std })).toBe("2.8%");
    expect(rate({ acquisitionCause: "gift", ...std, specialRateType: "divorce_division" })).toBe("1.5% (세율특례)");
  });
  it("조정대상지역 증여 12% (중과)", () => {
    expect(rate({ acquisitionCause: "gift", ...std, isRegulatedArea: true })).toBe("12% (중과)");
  });
  it("신축·증축 2.8%", () => {
    expect(rate({ acquisitionCause: "new_construction", ...built })).toBe("2.8%");
    expect(rate({ acquisitionCause: "extension", ...built })).toBe("2.8%");
  });
  it("부담부증여 — 유상분·증여분 세율을 함께 보인다", () => {
    expect(rate({ acquisitionCause: "burdened_gift", ...std, marketValue: "500000000", encumbrance: "200000000" }))
      .toBe("유상 1% · 증여 3.5%");
  });
  it("유상에서 원인을 바꿔 남은 거래금액이 있어도 유상 세율을 보이지 않는다", () => {
    expect(rate({ acquisitionCause: "gift", reportedPrice: "500000000", ...std })).toBe("3.5%");
  });
  it("가액을 아직 넣지 않았으면 세율을 보이지 않는다", () => {
    expect(rate({ acquisitionCause: "gift" })).toBeNull();
    expect(rate({ acquisitionCause: "new_construction", reportedPrice: "500000000" })).toBeNull();
  });
  it("매매는 종전 예상값", () => {
    expect(rate({ acquisitionCause: "purchase", reportedPrice: "500000000" })).toBe("1%");
  });
});

describe("사이드바 예상 세율 — 주택이 아닌 부담부증여", () => {
  const burdened = { acquisitionCause: "burdened_gift", ...std, marketValue: "500000000", encumbrance: "200000000" } as const;

  it("토지·농지·건축물 — 유상분·증여분 세율을 함께 보인다", () => {
    expect(rate({ ...burdened, propertyType: "land" })).toBe("유상 4% · 증여 3.5%");
    expect(rate({ ...burdened, propertyType: "land_farmland" })).toBe("유상 3% · 증여 3.5%");
    expect(rate({ ...burdened, propertyType: "building" })).toBe("유상 4% · 증여 3.5%");
  });
  it("채무액을 아직 넣지 않았으면 세율 하나", () => {
    expect(rate({ ...burdened, propertyType: "land", encumbrance: "" })).toBe("4%");
  });
  it("차량 — 종류를 고르기 전에는 보이지 않는다", () => {
    expect(rate({ ...burdened, propertyType: "vehicle" })).toBeNull();
    expect(rate({ ...burdened, propertyType: "vehicle", nonRealtyKind: "car_passenger" })).toBe("유상 7% · 증여 7%");
  });
});

describe("사이드바 예상 세율 — 세율특례(§15①)는 적용한 결과 세율", () => {
  const bought = { acquisitionCause: "purchase", reportedPrice: "500000000", ...std } as const;

  it("매매 주택·토지 — 공유물분할·환매·재산분할·합병", () => {
    for (const [type, before] of [["housing", "0.5%"], ["land", "2%"]] as const) {
      expect(rate({ ...bought, propertyType: type, specialRateType: "redemption" })).toBe(`${before} (세율특례)`);
      expect(rate({ ...bought, propertyType: type, specialRateType: "co_ownership_split" })).toBe("0.3% (세율특례)");
      expect(rate({ ...bought, propertyType: type, specialRateType: "divorce_division" })).toBe("1.5% (세율특례)");
    }
    expect(rate({ ...bought, specialRateType: "corp_merger" })).toBe("0% (세율특례)");
  });
  it("연부취득도 같다", () => {
    const installments = [{ amount: "500000000", date: "2026-06-10", paymentDate: "2026-06-10" }];
    expect(rate({ ...bought, isInstallmentAcquisition: true, installments, specialRateType: "co_ownership_split" } as unknown as Partial<FormState>))
      .toBe("0.3% (세율특례)");
  });
  it("요건을 못 채운 특례는 종전 세율 — 표시 없음", () => {
    expect(rate({ acquisitionCause: "inheritance", ...std, specialRateType: "inheritance_one_house" })).toBe("2.8%");
  });
  it("상속 차량 비과세는 특례를 골라도 비과세", () => {
    expect(rate({ propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause: "inheritance", ...std, specialRateType: "inheritance_one_house", inheritedVehicleExempt: "destroyed" } as unknown as Partial<FormState>))
      .toMatch(/^비과세/);
  });
});

