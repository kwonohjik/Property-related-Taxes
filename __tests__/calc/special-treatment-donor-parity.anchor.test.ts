/**
 * 조특법 §30의5①·§30의6① 특례 증여자 요건 — 엔진 적격 판정을 쓰는 형제 경로 정합 (RO2612 별건 2)
 *
 * 특례 적격(`isSpecialTreatmentEligible` = 엔진 echo `specialTreatmentEligible`)을 읽는 경로가 증여자 요건까지 같은
 * 답을 내는지 — 가산세·분납 서식 병존 판정(⑧ giftPenaltyStreamFormIssue · ⑩ Zod · 엔진), §71②2호 15년 상한(⑧),
 * 가업자산상당액 총자산 필수 차단(⑧ · ⑩). 증여자 요건 자체는 막지 않는다(엔진 폴백 — 연령 요건 미충족과 같은 정책).
 *
 * 동시증여 추가 건 §57① 단서 토글: ④는 이미 `sub.isSubstituteGift`를 보냈지만 추가 건 화면에 토글이 없어 켤 수 없었다.
 * 토글을 두면서 추가 건 조부모 증여에 §57 할증 배제가 처음 생긴다 — 아래 손계산으로 고정.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { giftInstallmentFamilyBusinessSpecial } from "@/lib/calc/gift-installment";
import { giftInstallmentMaxYearsFor } from "@/lib/calc/gift-installment";
import { giftPenaltyStreamFormIssue } from "@/lib/calc/gift-penalty-stream-gate";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem, GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

const cash = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, ...extra }) as EstateItem;
const SPLIT_MSG = "서식(신고)별로 나눠 계산하세요";

const zodMessages = (f: FormState) => {
  const r = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
  return r.success ? [] : r.error.issues.map((i) => i.message);
};
const engineError = (f: FormState): string | null => {
  try {
    calcGiftTax(buildGiftTaxInput(f));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

/** 증여자 × 단서 → 특례 적격 기대 */
const DONORS: [string, GiftDonorRelation, boolean, boolean][] = [
  ["부", "father", false, true],
  ["모", "mother", false, true],
  ["조부모 단서 ON", "grandparent", true, true],
  ["조부모 단서 OFF", "grandparent", false, false],
  ["배우자", "spouse", false, false],
  ["형제자매", "sibling", false, false],
  ["기타친족", "other_relative", false, false],
  ["타인", "other", false, false],
  ["직계비속", "lineal_descendant", false, false],
];

describe("가산세·분납 서식 병존 — 창업자금 특례 3억 + 일반 현금 1억 + 분납 희망액 (⑧ = ⑩ = 엔진)", () => {
  const form = (donor: GiftDonorRelation, isSubstituteGift: boolean): FormState => ({
    ...INITIAL_FORM,
    giftDate: "2025-01-15",
    donor,
    isSubstituteGift,
    specialTreatment: "startup",
    startupInvestmentCompleted: true,
    specialTreatmentDoneeAge: "30",
    specialTreatmentDonorAge: "65",
    giftItems: [cash("s", 300_000_000, { isSpecialTreatmentAsset: true }), cash("o", 100_000_000, { isSpecialTreatmentAsset: false })],
    splitPaymentEnabled: true,
    splitPaymentAmount: "1000000",
  });
  for (const [label, donor, sub, eligible] of DONORS) {
    it(`${label} → ${eligible ? "특례 + 일반 병존: 분납 희망액 차단" : "일반 스트림 하나: 차단 없음"}`, () => {
      const f = form(donor, sub);
      const fe8 = giftPenaltyStreamFormIssue(f, []);
      expect(fe8 !== null && fe8.includes(SPLIT_MSG)).toBe(eligible);
      expect(zodMessages(f).some((m) => m.includes(SPLIT_MSG))).toBe(eligible);
      const err = engineError(f);
      expect(err !== null && err.includes(SPLIT_MSG)).toBe(eligible);
      if (!eligible) {
        const r = calcGiftTax(buildGiftTaxInput(f));
        expect(r.specialTreatmentEligible).toBe(false);
        expect(r.specialStreamTax ?? 0).toBe(0);
      }
    });
  }
});

describe("§71②2호 연부연납 15년 상한 — 가업승계 특례 「적격」일 때만", () => {
  for (const [label, donor, sub, eligible] of DONORS) {
    it(`${label} → ${eligible ? 15 : 5}년`, () => {
      const slice = {
        giftDate: "2025-01-15",
        specialTreatment: "family_business",
        familyBusinessYears: "15",
        specialTreatmentDoneeAge: "30",
        specialTreatmentDonorAge: "65",
        donor,
        isSubstituteGift: sub,
      };
      expect(giftInstallmentFamilyBusinessSpecial(slice, [])).toBe(eligible);
      expect(giftInstallmentMaxYearsFor(slice, [])).toBe(eligible ? 15 : 5);
    });
  }
});

describe("가업자산상당액 법인 총자산 필수 — 특례 적격일 때만 (⑧ validateStep(3) = ⑩ Zod)", () => {
  const stockNoAssets = {
    id: "a",
    category: "unlisted_stock",
    name: "가업주식",
    marketValue: 1_000_000_000,
    unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 1_000_000_000 },
  } as EstateItem;
  for (const [label, donor, sub, eligible] of DONORS) {
    it(`${label} → 차단=${eligible}`, () => {
      const f: FormState = {
        ...INITIAL_FORM,
        giftDate: "2025-01-15",
        donor,
        isSubstituteGift: sub,
        giftItems: [stockNoAssets],
        specialTreatment: "family_business",
        familyBusinessYears: "15",
        specialTreatmentDoneeAge: "30",
        specialTreatmentDonorAge: "65",
      };
      expect(validateStep(3, f) === FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE).toBe(eligible);
      expect(zodMessages(f).includes(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE)).toBe(eligible);
    });
  }
});

/*
 * 연령 미입력 차단도 증여자 요건 충족일 때만 — 엔진은 증여자 요건을 연령보다 먼저 본다(calcStartupStream·
 * calcFamilyBusinessStream). 증여자 요건 불충족(조부모 단서 OFF 포함 — 모름 = 불성립)이면 나이와 무관하게 일반 증여라
 * 나이를 요구하지 않는다(위 총자산 필수 차단과 같은 술어). 종전에는 배우자 증여에도 부모 나이를 입력해야 계산됐다.
 */
describe("연령 미입력 차단 — 증여자 요건 충족일 때만 (⑧ validateStep(3) = ⑫ Zod)", () => {
  const ageIssue12 = (f: FormState) => {
    const r = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
    return r.success
      ? null
      : (r.error.issues.find((i) => i.path[0] === "creditInput" && String(i.path[1]).startsWith("specialTreatmentDo"))?.message ?? null);
  };
  const form = (type: "startup" | "family_business", donor: GiftDonorRelation, isSubstituteGift: boolean): FormState => ({
    ...INITIAL_FORM,
    giftDate: "2025-01-15",
    donor,
    isSubstituteGift,
    specialTreatment: type,
    startupInvestmentCompleted: type === "startup",
    familyBusinessYears: type === "family_business" ? "15" : "",
    giftItems: [
      type === "startup"
        ? cash("c", 1_000_000_000)
        : ({
            id: "s",
            category: "unlisted_stock",
            name: "가업주식",
            marketValue: 1_000_000_000,
            unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 1_000_000_000 },
            corporateTotalAssets: 1_000_000_000,
          } as EstateItem),
    ],
    specialTreatmentDoneeAge: "",
    specialTreatmentDonorAge: "",
  });
  for (const type of ["startup", "family_business"] as const) {
    for (const [label, donor, sub, eligible] of DONORS) {
      it(`${type} · ${label} · 나이 빈칸 → 차단=${eligible}`, () => {
        const f = form(type, donor, sub);
        const fe8 = validateStep(3, f);
        const z12 = ageIssue12(f);
        expect(fe8 !== null && fe8.includes("만 나이를 입력하세요")).toBe(eligible);
        expect(z12 !== null).toBe(eligible);
        if (fe8 && z12) expect(z12).toBe(fe8);
        if (!eligible) {
          // 막지 않는 입력의 세액은 나이와 무관하다(증여자 요건에서 먼저 불성립)
          expect(fe8).toBeNull();
          const blank = calcGiftTax(buildGiftTaxInput(f));
          const aged = calcGiftTax(buildGiftTaxInput({ ...f, specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" }));
          expect(blank.specialTreatmentEligible).toBe(false);
          expect(blank.finalTax).toBe(aged.finalTax);
        }
      });
    }
  }

  it("동시증여 추가 건 — 배우자 증여 특례 + 나이 빈칸은 막지 않는다(주 건과 같은 술어)", () => {
    const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
    const sub: GiftSubFormState = { ...base, giftDate: "", donor: "spouse", specialTreatment: "startup", startupInvestmentCompleted: true, giftItems: [cash("g", 500_000_000)] };
    const main: FormState = { ...INITIAL_FORM, giftDate: "2025-01-15", donor: "father", giftItems: [cash("m", 300_000_000)], simultaneousGiftForms: [sub] };
    expect(validateStep(3, main)).toBeNull();
    // 대조: 조부모 + §57① 단서 ON(증여자 요건 충족)이면 같은 빈칸을 막는다
    const met = { ...sub, donor: "grandparent" as const, isSubstituteGift: true };
    expect(validateStep(3, { ...main, simultaneousGiftForms: [met] })).toMatch(/^동시증여 건 1: 창업자금 증여세 과세특례의 연령 요건/);
  });
});

describe("동시증여 추가 건 조부모 — §57① 단서 토글 (④ 전송 · 엔진 할증 배제 · 특례 성립)", () => {
  const sub = (isSubstituteGift: boolean, over: Partial<GiftSubFormState> = {}): GiftSubFormState => {
    const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
    return { ...base, giftDate: "", donor: "grandparent", isSubstituteGift, giftItems: [cash("g", 500_000_000)], ...over };
  };
  const main = (s: GiftSubFormState): FormState => ({
    ...INITIAL_FORM,
    giftDate: "2025-01-15",
    donor: "father",
    giftItems: [cash("m", 300_000_000)],
    simultaneousGiftForms: [s],
  });

  /*
   * 손계산 — 부 3억 + 조부모 5억(같은 직계존속 공제 5천만을 과세가액 비율 3:5로 안분, 상증령 §46①2호):
   *   추가 건 공제 31,250,000 → 과세표준 468,750,000 → 1천만 + 368,750,000 × 20% = 83,750,000
   *   단서 ON: 할증 없음 → §69 3% 2,512,500 차감 = 81,237,500
   *   단서 OFF: × 1.3 = 108,875,000 → §69 3% 3,266,250 차감 = 105,608,750
   * 종전 화면에는 추가 건 토글이 없어 OFF 값만 나왔다.
   */
  it.each([
    [true, 81_237_500],
    [false, 105_608_750],
  ])("단서 %s → 추가 건 결정세액 %d", (on, expected) => {
    const inputs = buildSimultaneousGiftInputs(main(sub(on)));
    expect(inputs[1].isSubstituteGift).toBe(on ? true : undefined);
    const results = calcSimultaneousGifts(inputs);
    expect(results[1].finalTax).toBe(expected);
  });

  it("추가 건 창업자금 특례 — 단서 ON이면 적격, OFF면 불성립 + 확인 필요", () => {
    const special = { specialTreatment: "startup" as const, startupInvestmentCompleted: true, specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" };
    const on = calcSimultaneousGifts(buildSimultaneousGiftInputs(main(sub(true, special))));
    const off = calcSimultaneousGifts(buildSimultaneousGiftInputs(main(sub(false, special))));
    expect(on[1].specialTreatmentEligible).toBe(true);
    expect(off[1].specialTreatmentEligible).toBe(false);
    expect(off[1].warnings.some((w) => w.includes("증여자 요건 확인 필요"))).toBe(true);
  });
});
