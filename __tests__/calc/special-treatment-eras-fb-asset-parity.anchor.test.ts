/**
 * 조특법 §30의6① 가업자산상당액은 2014.1.1.(법률 제12173호) 이후 증여분부터 — ⑧↔⑫↔엔진 정합 (RO2612 별건 4-2)
 *
 * 2013.12.31. 이전 증여는 주식등 전체가 특례 대상이라 법인 총자산이 계산에 쓰이지 않는다 — ⑧(validateStep 3)·⑫(Zod)
 * 모두 총자산을 요구하지 않고, 2014.1.1. 증여부터는 둘 다 같은 문구로 막는다. 동시증여 추가 건은 첫 건 증여일로 본다.
 */
import { describe, it, expect } from "vitest";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateStep } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import { findFamilyBusinessItemsMissingTotalAssets } from "@/lib/tax-engine/gift-family-business-asset-equivalent";

const MSG = FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE;
const stock = {
  id: "a", category: "unlisted_stock", name: "가업주식", marketValue: 1_000_000_000,
  unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 1_000_000_000 },
} as EstateItem;

const form = (giftDate: string, overrides: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, giftDate, giftItems: [stock], specialTreatment: "family_business", specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65", ...overrides,
});
const zodMessages = (f: FormState): string[] => {
  const parsed = giftTaxInputSchema.safeParse(buildGiftTaxInput(f));
  return parsed.success ? [] : parsed.error.issues.map((i) => i.message);
};

describe("본 건 — 총자산 미입력 가업 주식", () => {
  it.each([
    ["2013-12-31", false],
    ["2014-01-01", true],
  ])("%s → 차단=%s (⑧·⑫·엔진 술어 같은 답)", (giftDate, blocked) => {
    const f = form(giftDate);
    expect(findFamilyBusinessItemsMissingTotalAssets([stock], { specialTreatment: "family_business", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 }, giftDate, { donor: "father" }, []).length > 0).toBe(blocked);
    expect(validateStep(3, f) === MSG).toBe(blocked);
    expect(zodMessages(f).includes(MSG)).toBe(blocked);
  });
});

describe("동시증여 추가 건 — 첫 건 증여일로 판정", () => {
  const sub = (): GiftSubFormState => {
    const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
    // 조부모 특례 경로 유지 — isSubstituteGift: 증여 당시 수증자의 부·모 사망(조특법 §30의5① 괄호, RO2612 별건 2)
    return { ...base, giftDate: "", donor: "grandparent", isSubstituteGift: true, giftItems: [stock], specialTreatment: "family_business", specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" };
  };
  it.each([
    ["2013-12-31", false],
    ["2014-01-01", true],
  ])("첫 건 %s → 추가 건 차단=%s", (giftDate, blocked) => {
    const cash = { id: "m", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem;
    const f = form(giftDate, { specialTreatment: "", giftItems: [cash], simultaneousGiftForms: [sub()] });
    expect(validateStep(3, f) === `동시증여 건 1: ${MSG}`).toBe(blocked);
    const s = { ...sub(), giftDate } as FormState;
    const body = { ...buildGiftTaxInput(f), simultaneousGiftForms: [buildGiftTaxInput(s)] };
    const parsed = giftSimultaneousRequestSchema.safeParse(body);
    const messages = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
    expect(messages.includes(MSG)).toBe(blocked);
  });
});
