/**
 * 공장 중과(§13①·§13②2호) 화면 → 요청 — 개인도 싣고, 과밀억제권역일 때만 싣는다(화면 칸과 같은 술어).
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const form = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "land", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "1000000000", balancePaymentDate: "2026-06-10",
  isMetropolitanCongestion: true, isNonUrbanFactory: true, factoryComponent: "land",
  ...p,
} as FormState);

const taxOf = (f: FormState) => {
  const parsed = acquisitionTaxInputSchema.parse(buildAcquisitionTaxBody(f));
  return calcAcquisitionTax(parsed as AcquisitionTaxInput);
};

describe("공장 중과 ④ — 개인", () => {
  it("과밀억제권역 + 공장 → 싣고 12% · 1.42억", () => {
    const body = buildAcquisitionTaxBody(form());
    expect(body).toMatchObject({ isMetropolitanCongestion: true, isNonUrbanFactory: true, factoryComponent: "land" });
    expect(taxOf(form()).totalTax).toBe(142_000_000);
  });
  it("과밀억제권역을 끄면 남은 공장 값을 싣지 않는다", () => {
    const body = buildAcquisitionTaxBody(form({ isMetropolitanCongestion: false }));
    expect(body.isNonUrbanFactory).toBeUndefined();
    expect(taxOf(form({ isMetropolitanCongestion: false })).totalTax).toBe(46_000_000);
  });
  it("중과제외업종은 공장을 켰을 때만 싣는다", () => {
    expect(buildAcquisitionTaxBody(form({ excludedBusinessType: "high_tech" })).excludedBusinessType).toBe("high_tech");
    expect(buildAcquisitionTaxBody(form({ excludedBusinessType: "high_tech", isNonUrbanFactory: false })).excludedBusinessType).toBeUndefined();
  });
  it("화면에 칸이 없는 물건(주택)은 싣지 않는다", () => {
    const body = buildAcquisitionTaxBody(form({ propertyType: "housing" }));
    expect(body.isMetropolitanCongestion).toBeUndefined();
    expect(body.isNonUrbanFactory).toBeUndefined();
  });
  it("법인 전용 값은 개인에게 싣지 않는다", () => {
    const body = buildAcquisitionTaxBody(form({ isHeadquarterNewBuild: true, isWithin5YearsOfEstablishment: true, isDormantCorpAcquisition: true }));
    expect(body.isHeadquarterNewBuild).toBeUndefined();
    expect(body.isWithin5YearsOfEstablishment).toBeUndefined();
    expect(body.isDormantCorpAcquisition).toBeUndefined();
  });
});
