/**
 * 차량·기계장비·선박·항공기 종류(「지방세법」 §12①) — 폼 → 검증(⑧) → 요청 본문(④⑬) → 스키마(⑫) → 계산(⑭) → 사이드바(⑥).
 */
import { describe, expect, it } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";

const form = (p: Partial<FormState>): FormState => ({ ...INITIAL_FORM, propertyType: "vehicle", reportedPrice: "50,000,000", balancePaymentDate: "2026-06-10", ...p });

describe("종류 선택", () => {
  it("고르지 않으면 1단계와 스키마가 같은 문구로 막는다", () => {
    const f = form({});
    const message = validateStep(0, f);
    expect(message).toContain("차량 종류를 선택하세요");
    const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.find((i) => i.path[0] === "nonRealtyKind")?.message).toBe(message);
  });
  it("고르면 계산까지 닿는다 — 승용차 5천만원 → 3,500,000원, 사이드바 7%", () => {
    const f = form({ nonRealtyKind: "car_passenger" });
    expect(validateStep(0, f)).toBeNull();
    const parsed = acquisitionTaxInputSchema.parse(buildAcquisitionTaxBody(f));
    expect(calcAcquisitionTax(parsed).totalTax).toBe(3_500_000);
    expect(computeAcquisitionSummary(f).estimatedBaseRate).toBe("7%");
    expect(computeAcquisitionSummary(form({})).estimatedBaseRate).toBeNull();
  });
  it("물건을 바꾼 뒤 남은 선택은 막거나 보내지 않는다", () => {
    expect(validateStep(0, form({ propertyType: "vessel", nonRealtyKind: "car_passenger" }))).toContain("선박 종류");
    expect(buildAcquisitionTaxBody(form({ propertyType: "land", nonRealtyKind: "car_passenger" })).nonRealtyKind).toBeUndefined();
    expect(buildAcquisitionTaxBody(form({ propertyType: "building", acquisitionCause: "deemed_major_shareholder", nonRealtyKind: "car_passenger" })).nonRealtyKind).toBeUndefined();
  });
  it("회원권은 종류를 묻지 않고 사이드바에 2%", () => {
    const f = form({ propertyType: "membership" });
    expect(validateStep(0, f)).toBeNull();
    expect(computeAcquisitionSummary(f).estimatedBaseRate).toBe("2%");
  });
  it("저장된 폼을 되살려도 선택이 남고, 예전 저장본은 빈 값", () => {
    expect(normalizeAcquisitionForm({ nonRealtyKind: "aircraft_heavy" }).nonRealtyKind).toBe("aircraft_heavy");
    expect(normalizeAcquisitionForm({ propertyType: "vehicle" }).nonRealtyKind).toBe("");
  });
});
