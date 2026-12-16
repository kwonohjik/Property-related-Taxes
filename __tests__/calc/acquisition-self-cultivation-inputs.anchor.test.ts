/**
 * 자경농지 감면(지특법 §6①·지특령 §3) 화면 입력 — ④ 변환 · ⑧ 검증 · ③ 복원 (2026-12-16 감면 갭 R3~R5)
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";

function farm(p: Partial<FormState> = {}): FormState {
  return {
    ...INITIAL_FORM,
    propertyType: "land_farmland",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: "200000000",
    balancePaymentDate: "2026-06-01",
    isSelfCultivatedFarmer: true,
    farmingYears: "5",
    farmlandArea: "3000",
    existingFarmlandArea: "0",
    farmlandLocationDistance: "10",
    ...p,
  };
}

describe("④ 변환 — 새 요건 칸이 body에 실린다", () => {
  it("확인 토글·기존 소유 면적·농업진흥지역·후계농업경영인", () => {
    const body = buildAcquisitionTaxBody(farm({
      farmlandOutsideUrbanArea: true, nonFarmIncomeBelowLimit: true, isSuccessorFarmer: true,
      isFarmlandPromotionArea: true, existingFarmlandArea: "1234.5",
    }));
    expect(body).toMatchObject({
      farmlandOutsideUrbanArea: true, nonFarmIncomeBelowLimit: true, isSuccessorFarmer: true,
      isFarmlandPromotionArea: true, existingFarmlandArea: 1234.5,
    });
  });
  it("0은 값이다 — 기존 소유 0㎡·거리 0km도 실린다", () => {
    const body = buildAcquisitionTaxBody(farm({ farmlandLocationDistance: "0" }));
    expect(body.existingFarmlandArea).toBe(0);
    expect(body.farmlandLocationDistance).toBe(0);
  });
  it("감면 신청을 끄면 아무것도 싣지 않는다", () => {
    const body = buildAcquisitionTaxBody(farm({ isSelfCultivatedFarmer: false, farmlandOutsideUrbanArea: true }));
    expect(body.farmlandOutsideUrbanArea).toBeUndefined();
    expect(body.existingFarmlandArea).toBeUndefined();
  });
});

describe("⑧ 검증 — 숫자 없이 판정할 수 없는 칸은 막는다 (지특령 §3②2·3호)", () => {
  it("다 채우면 통과", () => {
    expect(validateStep(5, farm())).toBeNull();
  });
  it("취득 농지 면적 비움 → 막힘", () => {
    expect(validateStep(5, farm({ farmlandArea: "" }))).toMatch(/취득 농지 면적/);
  });
  it("기존 소유 면적 비움 → 막힘", () => {
    expect(validateStep(5, farm({ existingFarmlandArea: "" }))).toMatch(/이미 소유한 농지·임야 면적/);
  });
  it("거리 비움 → 막힘 · 동일·인접 시·군·구 거주면 통과", () => {
    expect(validateStep(5, farm({ farmlandLocationDistance: "" }))).toMatch(/거리\(km\)/);
    expect(validateStep(5, farm({ farmlandLocationDistance: "", residesInSameOrAdjacentJurisdiction: true }))).toBeNull();
  });
  it("감면 신청을 안 하면 막지 않는다", () => {
    expect(validateStep(5, farm({ isSelfCultivatedFarmer: false, farmlandArea: "" }))).toBeNull();
  });
});

describe("③ 복원 — 옛 저장본엔 새 칸이 없다", () => {
  it("빠진 칸은 기본값(미확인·빈 칸)", () => {
    const legacy: Record<string, unknown> = { ...farm() };
    for (const k of ["isSuccessorFarmer", "nonFarmIncomeBelowLimit", "farmlandOutsideUrbanArea", "existingFarmlandArea", "isFarmlandPromotionArea"]) delete legacy[k];
    const f = normalizeAcquisitionForm(legacy);
    expect(f.isSuccessorFarmer).toBe(false);
    expect(f.farmlandOutsideUrbanArea).toBe(false);
    expect(f.existingFarmlandArea).toBe("");
  });
});

describe("생애최초 지분 취득 §36의3② — ④ 변환 · ⑧ 검증", () => {
  const fh = (p: Partial<FormState> = {}): FormState => ({
    ...INITIAL_FORM,
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: "250000000",
    balancePaymentDate: "2026-03-01",
    isFirstHome: true,
    acquisitionOwnershipShare: "0.5",
    ...p,
  });
  it("④ 0원도 싣는다 · 단독 취득이면 싣지 않는다", () => {
    expect(buildAcquisitionTaxBody(fh({ firstHomeCoAcquirersReduction: "0" })).firstHomeCoAcquirersReduction).toBe(0);
    expect(buildAcquisitionTaxBody(fh({ firstHomeCoAcquirersReduction: "1,250,000" })).firstHomeCoAcquirersReduction).toBe(1_250_000);
    expect(buildAcquisitionTaxBody(fh({ acquisitionOwnershipShare: "1", firstHomeCoAcquirersReduction: "0" })).firstHomeCoAcquirersReduction).toBeUndefined();
  });
  it("⑧ 지분 취득 + 미입력 → 막힘 · 단독·종전 구간은 막지 않음", () => {
    expect(validateStep(5, fh())).toMatch(/함께 취득한 다른 사람이 받는 생애최초 감면액/);
    expect(validateStep(5, fh({ firstHomeCoAcquirersReduction: "0" }))).toBeNull();
    expect(validateStep(5, fh({ acquisitionOwnershipShare: "1" }))).toBeNull();
    expect(validateStep(5, fh({ balancePaymentDate: "2022-06-20" }))).toBeNull();
  });
});
