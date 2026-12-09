/**
 * 조특법 §30의5⑭·§30의6⑦ 창업자금·가업승계 특례 중복 적용 배제 — 엔진 폴백 + 형제 경로 정합 (RO2612 별건 1, 2026-12-10)
 *
 * 법문(KoreanLaw MCP 현행 2026.9.18. 시행본 실독):
 *   §30의5⑭ 「제1항을 적용받는 거주자는 제30조의6을 적용하지 아니한다.」
 *   §30의6⑦ 「제1항을 적용받는 거주자는 제30조의5를 적용하지 아니한다.」
 * 항 번호 연혁: §30의5 ⑬(2008.1.1.~2022.12.31.) → ⑭(2023.1.1.~) · §30의6 ⑤(2008.1.1.~2019.12.31.) → ⑥(2020.1.1.~2023.12.31.)
 * → ⑦(2024.1.1.~). 2007.12.31.까지 시행본(MST 79043) §30의5에는 배제 조항이 없다. 법률 제8827호 부칙 §2④ — 시행 후 증여분부터.
 *
 * 원칙(메인 판단 ①): 지금 신고하는 증여의 특례가 다른 유형 특례 「기록」(사전증여 행) 때문에 성립하지 않으면 엔진이 일반
 * 증여세로 폴백하고 경고한다(막지 않는다). 증여자와 관계없다(문언 「제1항을 적용받는 거주자」 — 수증자 단위).
 *
 * ⚠️ 폴백 기대값은 「사전 특례 행은 §47② 일반 합산에서 빠진다」는 기존 설계(gift-prior-aggregation.ts)를 전제로 한다.
 *    §30의5⑪은 「창업자금 외의 다른 증여재산의 가액은 창업자금에 대한 증여세 과세가액에 가산하지 아니하며」라는 한 방향만
 *    정한다 — 특례로 과세된 앞 증여를 뒤 일반 증여에 합산하지 않는다는 반대 방향 근거는 확인 필요. 근거가 확인돼 설계가
 *    바뀌면 이 기대값을 함께 고쳐야 한다(사전 특례 행 §47② 미합산 전제 — 반대 방향 근거 확인 필요).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { giftInstallmentFamilyBusinessSpecial } from "@/lib/calc/gift-installment";
import { giftPenaltyStreamFormIssue } from "@/lib/calc/gift-penalty-stream-gate";
import { giftFormSpecialExclusionPriors } from "@/lib/calc/gift-special-treatment-facts";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { specialTreatmentExclusionIssue } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

const EOK = 100_000_000;
const cash = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, ...extra }) as EstateItem;
const fbStock = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({
    id,
    category: "unlisted_stock",
    name: id,
    marketValue: v,
    unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: v },
    corporateTotalAssets: v,
    ...extra,
  }) as EstateItem;
const prior = (type: "startup" | "family_business", giftDate: string, amount: number, paid: number): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount: amount,
  giftTaxPaid: 0,
  donor: "father",
  specialTreatmentType: type,
  priorSpecialTaxPaid: paid,
});

const startupForm = (priorGifts: PriorGift[], giftDate = "2025-01-15"): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "father",
  specialTreatment: "startup",
  startupInvestmentCompleted: true,
  specialTreatmentDoneeAge: "30",
  specialTreatmentDonorAge: "65",
  giftItems: [cash("c", 10 * EOK)],
  priorGifts,
});
const fbForm = (priorGifts: PriorGift[], giftDate = "2025-01-15", years = "30"): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "father",
  specialTreatment: "family_business",
  familyBusinessYears: years,
  specialTreatmentDoneeAge: "30",
  specialTreatmentDonorAge: "65",
  giftItems: [fbStock("s", 30 * EOK)],
  priorGifts,
});

describe("G1·G2 — 다른 유형 특례 사전증여 행이 있으면 본 증여 특례 불성립 → 일반 증여세 (엔진 폴백)", () => {
  it("G1 창업자금 10억 + 사전 가업승계 행 20억 → 218,250,000 · 경고 §30의6⑦(사전 행이 가업)", () => {
    // 손계산(폴백): 과세가액 10억 − 직계존속 공제 5천만 = 9.5억 → 9.5억 × 30% − 6천만 = 225,000,000 → §69 3% 6,750,000 차감
    //   = 218,250,000 (사전 특례 행 §47② 미합산 전제 — 반대 방향 근거 확인 필요). 수정 전: 50,000,000(특례 성립 (10억−5억)×10%).
    const r = calcGiftTax(buildGiftTaxInput(startupForm([prior("family_business", "2020-05-02", 20 * EOK, EOK)])));
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.finalTax).toBe(218_250_000);
    expect(r.warnings.some((w) => w.includes("조특법 §30의6⑦"))).toBe(true);
    // 투자 미완료 폴백(기존 불성립 경로)과 같은 값
    const ineligible = calcGiftTax(buildGiftTaxInput({ ...startupForm([]), startupInvestmentCompleted: false }));
    expect(ineligible.finalTax).toBe(r.finalTax);
  });

  it("G2 가업승계 30억(영위 30년) + 사전 창업자금 행 3억 → 989,400,000 · 경고 §30의5⑭(사전 행이 창업)", () => {
    // 손계산(폴백): 30억 − 5천만 = 29.5억 → 29.5억 × 40% − 1.6억 = 1,020,000,000 → §69 3% 30,600,000 차감 = 989,400,000
    //   (사전 특례 행 §47② 미합산 전제 — 반대 방향 근거 확인 필요). 수정 전: 200,000,000(특례 (30억−10억)×10%).
    const r = calcGiftTax(buildGiftTaxInput(fbForm([prior("startup", "2020-05-02", 3 * EOK, 0)])));
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.finalTax).toBe(989_400_000);
    expect(r.warnings.some((w) => w.includes("조특법 §30의5⑭"))).toBe(true);
    const ineligible = calcGiftTax(buildGiftTaxInput(fbForm([], "2025-01-15", "5")));
    expect(ineligible.finalTax).toBe(r.finalTax);
  });

  it("긍정 짝 — 같은 유형 사전 행(창업 + 창업)은 종전대로 §30의5① 후단 합산: (10억 + 3억 − 5억) × 10% = 80,000,000", () => {
    const r = calcGiftTax(buildGiftTaxInput(startupForm([prior("startup", "2020-05-02", 3 * EOK, 0)])));
    expect(r.specialTreatmentEligible).toBe(true);
    expect(r.finalTax).toBe(80_000_000);
  });

  it("긍정 짝 — 사전 행이 일반 증여면 배제 없음(창업 10억 → (10억 − 5억) × 10% = 50,000,000)", () => {
    const ordinary: PriorGift = { giftDate: "2020-05-02", isHeir: false, giftAmount: EOK, giftTaxPaid: 0, donor: "mother" };
    const r = calcGiftTax(buildGiftTaxInput(startupForm([ordinary])));
    expect(r.specialTreatmentEligible).toBe(true);
    expect(r.specialStreamTax).toBe(50_000_000);
  });
});

describe("경고 인용 항 번호 — 증여일 시행본 기준", () => {
  const cases: [string, string, string][] = [
    // [본 증여일, 사전 가업 행이 있을 때 본 증여 창업 경고 인용(§30의6 항), 사전 창업 행이 있을 때 본 증여 가업 경고 인용(§30의5 항)]
    ["2015-06-01", "조특법 §30의6⑤", "조특법 §30의5⑬"],
    ["2021-06-01", "조특법 §30의6⑥", "조특법 §30의5⑬"],
    ["2023-06-01", "조특법 §30의6⑥", "조특법 §30의5⑭"],
    ["2025-06-01", "조특법 §30의6⑦", "조특법 §30의5⑭"],
  ];
  it.each(cases)("%s → 창업(사전 가업) %s · 가업(사전 창업) %s", (date, fbClause, startupClause) => {
    const s = specialTreatmentExclusionIssue("startup", [{ giftDate: "2012-01-01", specialTreatmentType: "family_business" }], date);
    const f = specialTreatmentExclusionIssue("family_business", [{ giftDate: "2012-01-01", specialTreatmentType: "startup" }], date);
    expect(s?.warning).toContain(fbClause);
    expect(f?.warning).toContain(startupClause);
  });

  it("2008.1.1. 전 본 증여는 조항이 없어 배제 판정 없음(null)", () => {
    expect(specialTreatmentExclusionIssue("startup", [{ giftDate: "2007-03-01", specialTreatmentType: "family_business" }], "2007-12-31")).toBeNull();
  });

  it("2006~2007 창업자금 특례 기록 + 2010 가업승계 → 배제 적용 + 「해석례 없음 — 확인 필요」", () => {
    const issue = specialTreatmentExclusionIssue("family_business", [{ giftDate: "2007-06-01", specialTreatmentType: "startup" }], "2010-06-01");
    expect(issue).not.toBeNull();
    expect(issue!.warning).toContain("조특법 §30의5⑬");
    expect(issue!.warning).toContain("확인 필요");
    // 2008 이후 창업 기록이면 이 확인 필요 문구가 없다
    const later = specialTreatmentExclusionIssue("family_business", [{ giftDate: "2009-06-01", specialTreatmentType: "startup" }], "2010-06-01");
    expect(later!.warning).not.toContain("해석례");
  });

  it("엔진 — 2007 창업 기록 + 2010 가업승계 증여는 특례 불성립(일반 증여세)", () => {
    const r = calcGiftTax(buildGiftTaxInput(fbForm([prior("startup", "2007-06-01", 3 * EOK, 0)], "2010-06-01", "15")));
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.warnings.some((w) => w.includes("조특법 §30의5⑬") && w.includes("확인 필요"))).toBe(true);
  });
});

describe("형제 경로 정합 — 배제로 불성립이면 ⑧·⑩·엔진 모두 특례 스트림 없음", () => {
  const zodMessages = (f: FormState) => {
    const r = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };

  it("§71②2호 연부연납 15년 — 사전 창업 행 + 본 증여 가업이면 15년 아님", () => {
    const f = fbForm([prior("startup", "2020-05-02", 3 * EOK, 0)]);
    expect(giftInstallmentFamilyBusinessSpecial(f, giftFormSpecialExclusionPriors(f))).toBe(false);
    const clean = fbForm([]);
    expect(giftInstallmentFamilyBusinessSpecial(clean, giftFormSpecialExclusionPriors(clean))).toBe(true);
  });

  it("§71②2호 연부연납 15년 — ⑧ validateStep(3)도 합집합을 넘긴다: 사전 창업 행 + 가업승계 + 15년이면 「1~5년」으로 막는다", () => {
    // 배선 회귀 방지(리뷰 반영 M6b — gift-tax-form-validate.ts의 giftInstallmentError 인자를 []로 바꾸면 15년을 허용해 엔진과 어긋난다)
    const withInstallment = (priorGifts: PriorGift[]): FormState => ({ ...fbForm(priorGifts), installmentEnabled: true, installmentYears: "15" });
    expect(validateStep(3, withInstallment([prior("startup", "2020-05-02", 3 * EOK, 0)]))).toBe(
      "연부연납 희망 기간은 1~5년(§71②2호)으로 입력하세요.",
    );
    expect(validateStep(3, withInstallment([]))).toBeNull();
  });

  it("가업자산상당액 총자산 미입력 — 배제로 불성립이면 ⑧·⑩ 모두 막지 않는다(총자산이 계산에 쓰이지 않음)", () => {
    const noAssets = (priorGifts: PriorGift[]): FormState => ({ ...fbForm(priorGifts), giftItems: [fbStock("s", 30 * EOK, { corporateTotalAssets: undefined })] });
    const excluded = noAssets([prior("startup", "2020-05-02", 3 * EOK, 0)]);
    expect(validateStep(3, excluded)).not.toBe(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
    expect(zodMessages(excluded)).not.toContain(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
    // 대조: 사전 행 없이 적격이면 둘 다 막는다
    const eligible = noAssets([]);
    expect(validateStep(3, eligible)).toBe(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
    expect(zodMessages(eligible)).toContain(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
  });

  it("가산세·분납 서식 병존 — 배제로 불성립이면 일반 스트림 하나(분납 희망액 차단 없음) · ⑧ = ⑩ = 엔진", () => {
    const f: FormState = {
      ...startupForm([prior("family_business", "2020-05-02", 20 * EOK, EOK)]),
      giftItems: [cash("s", 3 * EOK, { isSpecialTreatmentAsset: true }), cash("o", EOK, { isSpecialTreatmentAsset: false })],
      splitPaymentEnabled: true,
      splitPaymentAmount: "1000000",
    };
    expect(giftPenaltyStreamFormIssue(f, giftFormSpecialExclusionPriors(f))).toBeNull();
    expect(zodMessages(f).some((m) => m.includes("서식(신고)별로 나눠 계산하세요"))).toBe(false);
    expect(() => calcGiftTax(buildGiftTaxInput(f))).not.toThrow();
    // 대조: 사전 행이 없으면 특례 + 일반 병존 → ⑧ 차단
    const clean = { ...f, priorGifts: [] };
    expect(giftPenaltyStreamFormIssue(clean, giftFormSpecialExclusionPriors(clean))).toContain("서식(신고)별로 나눠 계산하세요");
  });
});

describe("동시증여 교차 — 모든 건의 특례 사전증여 행을 함께 본다(사용자 결정 1 가)", () => {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  const sub: GiftSubFormState = {
    ...base,
    giftDate: "",
    donor: "grandparent",
    isSubstituteGift: true,
    specialTreatment: "family_business",
    familyBusinessYears: "30",
    specialTreatmentDoneeAge: "30",
    specialTreatmentDonorAge: "85",
    giftItems: [fbStock("g", 30 * EOK)],
  };
  // 주 건(부) 일반 현금 3억 — 사전증여 목록에만 창업자금 특례 행(부, 2020)
  const main: FormState = {
    ...INITIAL_FORM,
    giftDate: "2025-01-15",
    donor: "father",
    giftItems: [cash("m", 3 * EOK)],
    priorGifts: [prior("startup", "2020-05-02", 3 * EOK, 0)],
    simultaneousGiftForms: [sub],
  };

  it("추가 건 가업승계 — 주 건 목록의 창업 행 때문에 불성립(엔진 PASS1·PASS2 모두) + 경고 §30의5⑭", () => {
    const results = calcSimultaneousGifts(buildSimultaneousGiftInputs(main));
    /*
     * 손계산 — 추가 건 특례 불성립이면 30억 전액이 일반 스트림이고, 같은 호(직계존속) 증여재산공제 5천만을 과세가액 비율로 안분한다
     * (상증령 §46①2호 — 분모 3억 + 30억). PASS1에서도 배제해야 추가 건 순 과세가액 30억이 주 건 안분 분모로 들어간다.
     *   주 건: 공제 5천만 × 3억/33억 = 4,545,454 → 과세표준 295,454,546 × 20% − 1천만 = 49,090,909 → §69 3% 1,472,727 = 47,618,182
     *   추가 건: 공제 45,454,545 → 2,954,545,455 × 40% − 1.6억 = 1,021,818,182 → §69 3% 30,654,545 = 991,163,637
     *   (사전 특례 행 §47② 미합산 전제 — 반대 방향 근거 확인 필요). 수정 전: 주 건 공제 5천만 전액(추가 건 특례 성립 — 일반분 0).
     */
    expect(results[0].deductionDetail?.apportionment?.denominator).toBe(3_300_000_000);
    expect(results[0].finalTax).toBe(47_618_182);
    expect(results[1].finalTax).toBe(991_163_637);
    expect(results[1].specialTreatmentEligible).toBe(false);
    expect(results[1].warnings.some((w) => w.includes("조특법 §30의5⑭"))).toBe(true);
    // 추가 건 자신의 목록에는 행이 없으므로 단건으로 계산하면 특례가 선다(합집합이 없으면 조용히 성립)
    const alone = calcGiftTax(buildSimultaneousGiftInputs(main)[1]);
    expect(alone.specialTreatmentEligible).toBe(true);
  });

  it("추가 건 총자산 미입력 — 배제로 불성립이면 ⑧·⑫ 모두 막지 않는다(합집합 공용)", () => {
    const noAssets: FormState = { ...main, simultaneousGiftForms: [{ ...sub, giftItems: [fbStock("g", 30 * EOK, { corporateTotalAssets: undefined })] }] };
    expect(validateStep(3, noAssets)).toBeNull();
    const [m, ...subs] = buildSimultaneousGiftInputs(noAssets);
    const parsed = giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify({ ...m, simultaneousGiftForms: subs })));
    expect(parsed.success ? [] : parsed.error.issues.map((i) => i.message)).not.toContain(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
    // 대조: 주 건 목록의 창업 행을 일반 행으로 바꾸면(배제 없음) ⑧·⑫ 모두 막고, ⑫ 경로는 추가 건 위치다
    const clean: FormState = { ...noAssets, priorGifts: [] };
    expect(validateStep(3, clean)).toBe(`동시증여 건 1: ${FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE}`);
    const [m2, ...subs2] = buildSimultaneousGiftInputs(clean);
    const parsed2 = giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify({ ...m2, simultaneousGiftForms: subs2 })));
    expect(parsed2.success).toBe(false);
    const issue = parsed2.success ? undefined : parsed2.error.issues.find((i) => i.message === FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
    expect(issue?.path.slice(0, 3)).toEqual(["simultaneousGiftForms", 0, "giftItems"]);
  });
});
