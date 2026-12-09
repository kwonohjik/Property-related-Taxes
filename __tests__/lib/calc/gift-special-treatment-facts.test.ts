/**
 * 증여세 특례 연령 요건 사실 — ④ 변환(`buildSpecialTreatmentFacts` → buildGiftTaxInput)·⑫ Zod 보존 (RO2612 확인 필요 4)
 *
 * - 수증자 만 나이: 수증자 주민등록번호로 증여일 현재 나이를 알 수 있으면 그 값(직접 입력보다 우선 — 3중 패턴).
 * - 특례를 고르지 않았으면 연령 칸을 엔진에 보내지 않는다.
 * - 「혼인한 거주자」는 2008.1.1. 전 창업자금 + 수증자 30세 미만(또는 나이 미상)에서만 보낸다(조특법 §30의5① 2006~2007 시행본).
 * - ⑫ creditInput 스키마에 등록돼 있어야 조용히 제거되지 않는다(미등록이면 엔진은 「미입력 = 특례 불성립」으로 본다).
 */
import { describe, it, expect } from "vitest";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSpecialTreatmentFacts } from "@/lib/calc/gift-special-treatment-facts";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const cash = { id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 } as EstateItem;
const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  giftDate: "2025-01-15",
  donor: "father",
  giftItems: [cash],
  specialTreatment: "startup",
  startupInvestmentCompleted: true,
  ...over,
});

describe("④ 연령 요건 사실 변환", () => {
  it("특례 미선택 → 연령 칸을 보내지 않는다", () => {
    const c = buildGiftTaxInput(form({ specialTreatment: "", specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" })).creditInput;
    expect(c.specialTreatmentDoneeAge).toBeUndefined();
    expect(c.specialTreatmentDonorAge).toBeUndefined();
    expect(c.specialTreatmentDoneeMarried).toBeUndefined();
  });

  it("직접 입력 나이 → 정수로 전달, 빈칸은 미입력(undefined)", () => {
    const c = buildGiftTaxInput(form({ specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "" })).creditInput;
    expect(c.specialTreatmentDoneeAge).toBe(30);
    expect(c.specialTreatmentDonorAge).toBeUndefined();
  });

  it("수증자 주민등록번호가 있으면 증여일 현재 만 나이가 우선 (1995-01-16생 → 2025-01-15 만 29세)", () => {
    const f = form({ doneeResidentNumber: "950116-1", specialTreatmentDoneeAge: "40", specialTreatmentDonorAge: "65" });
    expect(buildGiftTaxInput(f).creditInput.specialTreatmentDoneeAge).toBe(29);
    // 생일 당일에 한 살 (민법 §158)
    expect(buildGiftTaxInput({ ...f, giftDate: "2025-01-16" }).creditInput.specialTreatmentDoneeAge).toBe(30);
  });

  it("혼인 여부 — 2008.1.1. 전 창업 + 30세 미만만 전달, 그 밖에는 걷어낸다", () => {
    const married = { specialTreatmentDoneeMarried: true, specialTreatmentDonorAge: "66" } as const;
    expect(buildSpecialTreatmentFacts(form({ ...married, giftDate: "2007-06-01", specialTreatmentDoneeAge: "25" })).specialTreatmentDoneeMarried).toBe(true);
    expect(buildSpecialTreatmentFacts(form({ ...married, giftDate: "2007-06-01", specialTreatmentDoneeAge: "" })).specialTreatmentDoneeMarried).toBe(true);
    expect(buildSpecialTreatmentFacts(form({ ...married, giftDate: "2007-06-01", specialTreatmentDoneeAge: "35" })).specialTreatmentDoneeMarried).toBeUndefined();
    expect(buildSpecialTreatmentFacts(form({ ...married, giftDate: "2008-01-01", specialTreatmentDoneeAge: "25" })).specialTreatmentDoneeMarried).toBeUndefined();
    expect(
      buildSpecialTreatmentFacts(form({ ...married, giftDate: "2007-06-01", specialTreatmentDoneeAge: "25", specialTreatment: "family_business" }))
        .specialTreatmentDoneeMarried,
    ).toBeUndefined();
  });
});

describe("⑫ Zod — 연령 칸 보존·정수만", () => {
  it("JSON 왕복 후 creditInput에 연령 칸이 남고 엔진이 특례를 적용한다", () => {
    const body = JSON.parse(JSON.stringify(buildGiftTaxInput(form({ specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" }))));
    const parsed = giftTaxInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.creditInput.specialTreatmentDoneeAge).toBe(30);
    expect(parsed.data.creditInput.specialTreatmentDonorAge).toBe(65);
    // (10억 − 5억) × 10%
    expect(calcGiftTax(parsed.data as unknown as GiftTaxInput).finalTax).toBe(50_000_000);
  });

  it("소수 나이는 거부한다", () => {
    const body = JSON.parse(JSON.stringify(buildGiftTaxInput(form({ specialTreatmentDoneeAge: "30.5", specialTreatmentDonorAge: "65" }))));
    expect(giftTaxInputSchema.safeParse(body).success).toBe(false);
  });
});
