/**
 * 민간임대사업자 취득세 감면(지특법 §31·§31의3·§177의2) 화면 입력 — ④ 변환 · ⑧ 검증 · ③ 복원 · 술어 격자
 * (계획: docs/00-pm/acquisition-private-rental-31-3.plan.md §4·§7)
 */
import { describe, it, expect } from "vitest";
import {
  INITIAL_FORM, validateStep, isRentalReductionVisible, resolveRentalUnitKind, rentalUnitKindChoices, type FormState,
} from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { rentalFieldFlags } from "@/lib/calc/acquisition-rental-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 2025 분양 오피스텔 50㎡ 2억 — 계획 §8 #14 */
function officetel(p: Partial<FormState> = {}): FormState {
  return {
    ...INITIAL_FORM,
    propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: "200000000", balancePaymentDate: "2025-06-10", areaSqm: "50",
    isPrivateRentalReduction: true, rentalRegistrationType: "long_general", rentalRegistrationDate: "2025-06-20",
    rentalUnitKind: "officetel", rentalFirstFromBuilder: true, minTaxSameOwnerPriorTax: "0",
    ...p,
  };
}

describe("술어 격자 — isRentalReductionVisible (엔진 resolveRentalPath 재사용)", () => {
  const grid: [string, string, boolean][] = [
    ["housing", "purchase", true], ["housing", "new_construction", true],
    ["building", "purchase", true], ["building", "new_construction", true],
    ["land", "purchase", true], ["land", "new_construction", false],
    ["housing", "gift", false], ["housing", "burdened_gift", false], ["housing", "inheritance", false],
    ["housing", "auction", false], ["building", "gift", false],
    ["vehicle", "purchase", false], ["land_farmland", "purchase", false],
  ];
  it.each(grid)("%s + %s → %s", (propertyType, acquisitionCause, expected) => {
    expect(isRentalReductionVisible({ propertyType, acquisitionCause })).toBe(expected);
  });
  it("대상 구분 선택지 — 오피스텔은 분양 경로만, 기숙사는 건물·토지", () => {
    expect(rentalUnitKindChoices({ propertyType: "building", acquisitionCause: "purchase" })).toEqual(["officetel", "dormitory"]);
    expect(rentalUnitKindChoices({ propertyType: "building", acquisitionCause: "new_construction" })).toEqual(["dormitory"]);
    expect(rentalUnitKindChoices({ propertyType: "housing", acquisitionCause: "purchase" })).toEqual(["apartment", "other_multi_unit"]);
    expect(rentalUnitKindChoices({ propertyType: "land", acquisitionCause: "purchase" })).toEqual(["apartment", "other_multi_unit", "dormitory"]);
  });
  it("저장값이 물건·경로에 안 맞으면 미선택으로 읽는다", () => {
    expect(resolveRentalUnitKind({ propertyType: "housing", acquisitionCause: "purchase", rentalUnitKind: "officetel" })).toBe("");
    expect(resolveRentalUnitKind({ propertyType: "building", acquisitionCause: "new_construction", rentalUnitKind: "officetel" })).toBe("");
    expect(resolveRentalUnitKind({ propertyType: "building", acquisitionCause: "purchase", rentalUnitKind: "officetel" })).toBe("officetel");
  });
});

describe("④ 변환", () => {
  it("분양 오피스텔 — 필드·면적·수도권(false 포함)이 body에 실린다", () => {
    const b = buildAcquisitionTaxBody(officetel());
    expect(b).toMatchObject({
      isPrivateRentalReduction: true, rentalRegistrationType: "long_general", rentalRegistrationDate: "2025-06-20",
      rentalUnitKind: "officetel", rentalFirstFromBuilder: true, areaSqm: 50, isMetropolitanRegion: false, minTaxSameOwnerPriorTax: 0,
    });
  });
  it("토글 OFF → 임대 칸이 하나도 실리지 않는다(남은 값 포함)", () => {
    const b = buildAcquisitionTaxBody(officetel({ isPrivateRentalReduction: false }));
    expect(Object.keys(b).filter((k) => k.startsWith("rental") || k === "isPrivateRentalReduction" || k === "minTaxSameOwnerPriorTax")).toEqual([]);
  });
  it("증여로 바꾼 뒤 남은 임대 값은 실리지 않는다(숨은 값 미전송)", () => {
    const b = buildAcquisitionTaxBody(officetel({ acquisitionCause: "gift", contractDate: "2025-06-10" }));
    expect(b.isPrivateRentalReduction).toBeUndefined();
    expect(b.rentalRegistrationType).toBeUndefined();
    expect(b.minTaxSameOwnerPriorTax).toBeUndefined();
  });
  it("주택거래신고지역 3-state — 미입력은 안 싣고, 아니오는 false로 싣는다", () => {
    const base = officetel({ balancePaymentDate: "2014-06-10", rentalRegistrationDate: "2014-06-20" });
    expect(buildAcquisitionTaxBody(base).rentalInHousingTradeReportArea).toBeUndefined();
    expect(buildAcquisitionTaxBody({ ...base, rentalInHousingTradeReportArea: "no" }).rentalInHousingTradeReportArea).toBe(false);
    expect(buildAcquisitionTaxBody({ ...base, rentalInHousingTradeReportArea: "yes" }).rentalInHousingTradeReportArea).toBe(true);
  });
  it("body가 Zod를 통과하고 엔진이 감면 85%(6,800,000)를 낸다", () => {
    const body = buildAcquisitionTaxBody(officetel());
    const parsed = acquisitionTaxInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    const r = calcAcquisitionTax(parsed.success ? (parsed.data as unknown as AcquisitionTaxInput) : ({} as AcquisitionTaxInput));
    expect(r.reductionType).toBe("private_rental");
    expect(r.reductionAmount).toBe(6_800_000);
  });
});

describe("⑧ 검증 (④·⑤와 같은 술어)", () => {
  it("다 채우면 통과", () => expect(validateStep(5, officetel())).toBeNull());
  it("토글 OFF·카드 미노출(증여)이면 막지 않는다", () => {
    expect(validateStep(5, officetel({ isPrivateRentalReduction: false, rentalRegistrationType: "" }))).toBeNull();
    expect(validateStep(5, officetel({ acquisitionCause: "gift", contractDate: "2025-06-10", rentalRegistrationType: "" }))).toBeNull();
  });
  it("등록 유형·등록일·대상 구분·전용면적 미입력 차단", () => {
    expect(validateStep(5, officetel({ rentalRegistrationType: "" }))).toMatch(/등록 유형/);
    expect(validateStep(5, officetel({ rentalRegistrationDate: "" }))).toMatch(/등록일/);
    expect(validateStep(5, officetel({ rentalUnitKind: "" }))).toMatch(/대상 구분/);
    expect(validateStep(5, officetel({ areaSqm: "" }))).toMatch(/전용면적/);
  });
  it("임대형기숙사는 전용면적을 요구하지 않는다", () => {
    expect(validateStep(5, officetel({ rentalUnitKind: "dormitory", areaSqm: "" }))).toBeNull();
  });
  it("조건부 칸 — 토지 허가일 · 장기일반 아파트 신청일 · 주택거래신고지역", () => {
    const land = officetel({ propertyType: "land", rentalUnitKind: "other_multi_unit", areaSqm: "55", balancePaymentDate: "2025-06-10" });
    expect(validateStep(5, land)).toMatch(/사업계획승인/);
    expect(validateStep(5, { ...land, rentalPermitDate: "2025-04-01" })).toBeNull();
    const apt = officetel({ propertyType: "housing", rentalUnitKind: "apartment", natHousingKind: "collective" });
    expect(validateStep(5, apt)).toMatch(/신청일/);
    expect(validateStep(5, { ...apt, rentalRegistrationType: "public_support" })).toBeNull();
    const old = officetel({ balancePaymentDate: "2014-06-10", rentalRegistrationDate: "2014-06-20" });
    expect(validateStep(5, old)).toMatch(/주택거래신고지역/);
    expect(validateStep(5, { ...old, rentalInHousingTradeReportArea: "no" })).toBeNull();
  });
  it("최소납부 합산 칸 — 면제 경로 + 2022.1.1. 이후만 요구(없으면 0 입력 허용)", () => {
    expect(validateStep(5, officetel({ minTaxSameOwnerPriorTax: "" }))).toMatch(/취득세 합계/);
    // 60㎡ 초과 경감 경로 · 2021 취득은 요구하지 않는다
    expect(validateStep(5, officetel({ minTaxSameOwnerPriorTax: "", areaSqm: "70" }))).toBeNull();
    expect(validateStep(5, officetel({ minTaxSameOwnerPriorTax: "", balancePaymentDate: "2021-06-10", rentalRegistrationDate: "2021-06-20", rentalRegistrationType: "short_term", rentalInHousingTradeReportArea: "no" }))).toBeNull();
  });
  it("④·⑧ 같은 술어 — 요구되는 칸 플래그가 body 변환과 어긋나지 않는다", () => {
    const f = officetel();
    expect(rentalFieldFlags(f).minTaxPrior).toBe(true);
    expect(buildAcquisitionTaxBody(f).minTaxSameOwnerPriorTax).toBe(0);
  });
  it("토글류(최초 취득·20호)는 막지 않는다(OFF=불성립)", () => {
    expect(validateStep(5, officetel({ rentalFirstFromBuilder: false }))).toBeNull();
  });
});

describe("③ 복원 — 저장 문자열 보존 · 옛 저장본 기본값", () => {
  it("저장된 칸이 그대로 복원된다", () => {
    const saved = officetel({ rentalInHousingTradeReportArea: "no", rentalPermitDate: "2025-04-01", minTaxSameOwnerPriorTax: "1,000,000" });
    const n = normalizeAcquisitionForm({ ...saved } as unknown as Record<string, unknown>);
    expect(n).toMatchObject({
      isPrivateRentalReduction: true, rentalRegistrationType: "long_general", rentalRegistrationDate: "2025-06-20",
      rentalPermitDate: "2025-04-01", rentalUnitKind: "officetel", rentalFirstFromBuilder: true,
      rentalInHousingTradeReportArea: "no", minTaxSameOwnerPriorTax: "1,000,000",
    });
  });
  it("옛 저장본에는 새 칸이 없다 → 기본값", () => {
    const n = normalizeAcquisitionForm({ propertyType: "building" });
    expect(n.isPrivateRentalReduction).toBe(false);
    expect(n.rentalRegistrationType).toBe("");
    expect(n.rentalInHousingTradeReportArea).toBe("");
    expect(n.minTaxSameOwnerPriorTax).toBe("");
  });
});
