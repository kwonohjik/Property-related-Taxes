/**
 * 증여세 가산세·분납 서식별 산정 — 특례 자산이 일반 스트림으로 새는 경우의 병존 판정 (⑧ · ⑩ · 엔진) + 동시증여 추가 건
 *
 * 리뷰 지적(2026-12-08): 특례(조특법 §30의5·§30의6) 자산 1건이라도 ① 가업승계 사업무관자산 비율분(§30의5⑬·
 * §30의6⑤ 준용) ② §30의5①·§30의6① 한도 초과 신규분이 있으면 엔진은 일반 스트림을 만든다
 * (`gift-tax-two-stream.ts` effectiveOrdinaryGrossValue > 0). 그런데 ⑧·⑩의 병존 판정은 입력의 귀속 표시만 봐서
 * 「특례 1건 = 스트림 하나」로 보았고, 분납 희망액·과소신고 입력이 ⑧·Zod를 통과한 뒤 엔진만 거부했다(UI 통과 ↔ API 거부).
 * 추가 건(동시증여)에는 ⑧ 호출 자체가 없었다.
 *
 * 격자: 특례 단건 × {사업무관자산 비율분 · 한도 초과 · 둘 다 아님 · 특례 미적격} × {분납 희망액 · 과소신고 · 허용 입력}
 *       → ⑧ 차단 = Zod 거부 = 엔진 거부. 추가 건도 같다.
 *
 * 기대값(엔진 출력 복사 아님 — 손계산):
 *   가업승계 주식 50억 · 총자산 100억 · 사업무관 토지 20억 → 가업자산상당액 40억, 비율분 10억은 일반 스트림.
 *   특례 (40억 − 10억) × 10% = 300,000,000. 일반 (10억 − 5천만) × 30% − 6천만 = 225,000,000 − §69 3% 6,750,000
 *   = 218,250,000. 결정세액 합계 518,250,000.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftSimultaneousRequestSchema, giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const MSG = "서식(신고)별로 나눠 계산하세요";

const fbStock = (over: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "a",
    category: "unlisted_stock",
    name: "가업주식",
    marketValue: 5_000_000_000,
    unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 1_000_000_000 },
    corporateTotalAssets: 10_000_000_000,
    ...over,
  }) as EstateItem;
const LAND_2B = { nonBusinessLand: 2_000_000_000 };
const cash = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, ...extra }) as EstateItem;

const SPLIT = { splitPaymentEnabled: true, splitPaymentAmount: "50000000" } as const;
const UNDER = { filingStatus: "on_time", isUnderReported: true, originalFiledTax: "400000000" } as const;

const fbForm = (items: EstateItem[], over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate: "2025-01-15",
  donor: "father",
  specialTreatment: "family_business",
  familyBusinessYears: "15",
  specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65",
  giftItems: items,
  ...over,
});
const startupForm = (items: EstateItem[], over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate: "2025-01-15",
  donor: "father",
  specialTreatment: "startup",
  startupInvestmentCompleted: true,
  specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65",
  giftItems: items,
  ...over,
});

const fe8 = (f: FormState) => [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;
const zodMessages = (f: FormState) => {
  const r = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
  return r.success ? [] : r.error.issues.map((i) => i.message);
};
const engineThrows = (f: FormState) => {
  try {
    calcGiftTax(buildGiftTaxInput(f));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

describe("특례 단건 + 일반 스트림 이관 → 병존으로 보고 서식별로 나눌 수 없는 입력 차단 (⑧ = ⑩ = 엔진)", () => {
  // P1·P2: 가업주식 + 사업무관자산 비율분 / P3: 창업자금 한도(50억) 초과 / P3b: 가업승계 한도(300억) 초과
  const SPILL: [string, () => FormState][] = [
    ["P1 가업주식 사업무관자산 비율분 + 분납 희망액", () => fbForm([fbStock({ corporateNonBusinessAssets: LAND_2B })], SPLIT)],
    ["P2 가업주식 사업무관자산 비율분 + 과소신고 당초 신고세액", () => fbForm([fbStock({ corporateNonBusinessAssets: LAND_2B })], UNDER)],
    ["P3 창업자금 60억(한도 50억 초과) + 분납 희망액", () => startupForm([cash("c", 6_000_000_000)], SPLIT)],
    [
      "P3b 가업주식 한도(영위 15년 300억) 초과 신규분 + 과소신고",
      () => fbForm([fbStock({ marketValue: 35_000_000_000, corporateTotalAssets: 70_000_000_000 })], UNDER),
    ],
    [
      "P5 특례 귀속 주식 2건(모두 특례) 사업무관자산 비율분 + 분납 희망액",
      () =>
        fbForm(
          [
            fbStock({ id: "a", isSpecialTreatmentAsset: true, corporateNonBusinessAssets: LAND_2B }),
            fbStock({ id: "b", isSpecialTreatmentAsset: true, marketValue: 1_000_000_000 }),
          ],
          SPLIT,
        ),
    ],
  ];
  for (const [name, mk] of SPILL) {
    it(`🔴 ${name}: 세 층 모두 거부`, () => {
      const f = mk();
      expect(fe8(f)).toContain(MSG);
      const msgs = zodMessages(f);
      expect(msgs.some((m) => m.includes(MSG))).toBe(true);
      expect(engineThrows(f)).toContain(MSG);
    });
  }

  // 새지 않는 쌍둥이 — 세 층 모두 통과 (스트림 하나라 분납 희망액·과소신고를 그대로 계산)
  const NO_SPILL: [string, () => FormState][] = [
    ["P4 가업주식 사업무관자산 없음 + 분납 희망액", () => fbForm([fbStock()], SPLIT)],
    ["P4b 가업주식 사업무관자산 없음 + 과소신고", () => fbForm([fbStock()], UNDER)],
    ["P6 창업자금 3억(한도 이내) + 분납 희망액", () => startupForm([cash("c", 300_000_000)], SPLIT)],
    [
      "P7 영위기간 5년(특례 미적격 → 전액 일반 스트림 하나) + 사업무관자산 + 분납 희망액",
      () => fbForm([fbStock({ corporateNonBusinessAssets: LAND_2B })], { ...SPLIT, familyBusinessYears: "5" }),
    ],
  ];
  for (const [name, mk] of NO_SPILL) {
    it(`양성 쌍둥이 — ${name}: 세 층 모두 통과`, () => {
      const f = mk();
      expect(fe8(f) ?? "").not.toContain(MSG);
      expect(zodMessages(f).join()).not.toContain(MSG);
      expect(engineThrows(f)).toBeNull();
    });
  }

  it("P1 허용 입력(최대 분납·기한 내) — 세 층 모두 통과하고 스트림은 일반 218,250,000 + 특례 300,000,000", () => {
    const f = fbForm([fbStock({ corporateNonBusinessAssets: LAND_2B })], { splitPaymentEnabled: true, splitPaymentAmount: "" });
    expect(fe8(f)).toBeNull();
    expect(zodMessages(f)).toEqual([]);
    const r = calcGiftTax(buildGiftTaxInput(f));
    expect(r.finalTax).toBe(518_250_000);
    const streams = Object.fromEntries((r.penaltyStreams ?? []).map((s) => [s.key, s.finalTax]));
    expect(streams).toEqual({ ordinary: 218_250_000, special: 300_000_000 });
  });
});

describe("동시증여 추가 건 — ⑧도 같은 술어로 막는다 (⑩ giftSubFormSchema = giftTaxInputSchema)", () => {
  const mainForm = (sub: GiftSubFormState): FormState => ({
    ...INITIAL_FORM,
    giftDate: "2025-01-01",
    donor: "father",
    giftItems: [cash("m", 300_000_000)],
    simultaneousGiftForms: [sub],
  });
  const makeSub = (items: EstateItem[], over: Partial<GiftSubFormState> = {}): GiftSubFormState => {
    const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
    return { ...base, giftDate: "2025-01-01", donor: "grandparent", giftItems: items, ...over };
  };
  const zodBodyMessages = (f: FormState) => {
    const sub = f.simultaneousGiftForms![0];
    const body = {
      ...buildGiftTaxInput(f),
      simultaneousGiftForms: [buildGiftTaxInput({ ...sub, giftDate: f.giftDate, simultaneousGiftForms: undefined } as FormState)],
    };
    const r = giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify(body)));
    return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  };

  const SUB_CASES: [string, GiftSubFormState][] = [
    ["일반 + 합산배제 + 분납 희망액", makeSub([cash("n", 500_000_000), cash("x", 650_000_000, { isAggregationExcludedGift: true })], SPLIT)],
    [
      "일반 + 합산배제 + 과소신고",
      makeSub([cash("n", 500_000_000), cash("x", 650_000_000, { isAggregationExcludedGift: true })], UNDER),
    ],
    [
      "창업자금 특례 + 일반 자산 + 과소신고",
      makeSub(
        [
          cash("s", 3_000_000_000, { isSpecialTreatmentAsset: true }),
          cash("o", 500_000_000, { isSpecialTreatmentAsset: false }),
        ],
        // isSubstituteGift: 조부모 추가 건이 특례 적격이려면 증여 당시 수증자의 부·모 사망(조특법 §30의5① 괄호, RO2612 별건 2)
        { ...UNDER, specialTreatment: "startup", startupInvestmentCompleted: true, specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65", isSubstituteGift: true },
      ),
    ],
  ];
  for (const [name, sub] of SUB_CASES) {
    it(`🔴 추가 건 ${name}: ⑧ 차단 = Zod simultaneousGiftForms.0 거부`, () => {
      const f = mainForm(sub);
      const err = fe8(f);
      expect(err).toContain(MSG);
      expect(err).toContain("동시증여 건 1");
      const issues = zodBodyMessages(f);
      expect(issues.some((i) => i.path.startsWith("simultaneousGiftForms.0") && i.message.includes(MSG))).toBe(true);
    });
  }

  it("교차 — 주 건 목록에 가업승계 특례 행 + 추가 건 창업자금 특례·일반 자산·분납 희망액: 추가 건 특례가 배제(§30의6⑦)로 서지 않아 병존이 아니므로 ⑧·⑫ 모두 통과", () => {
    // 병존 판정도 모든 건 특례 행 합집합으로 본다(사용자 결정 1 가 — 엔진 calcSimultaneousGifts와 같은 값). 추가 건 자기 목록만 보면
    // 특례 + 일반 병존으로 막혀 엔진(특례 불성립 — 일반 하나)과 어긋난다(리뷰 반영 M8 — gift-penalty-streams.ts 합집합 배선)
    const sub = makeSub(
      [cash("s", 3_000_000_000, { isSpecialTreatmentAsset: true }), cash("o", 500_000_000, { isSpecialTreatmentAsset: false })],
      { ...SPLIT, specialTreatment: "startup", startupInvestmentCompleted: true, specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65", isSubstituteGift: true },
    );
    const fbPrior = {
      giftDate: "2020-05-02",
      isHeir: false,
      giftAmount: 2_000_000_000,
      giftTaxPaid: 0,
      donor: "father",
      specialTreatmentType: "family_business",
      priorSpecialTaxPaid: 100_000_000,
    } as const;
    const f: FormState = { ...mainForm(sub), priorGifts: [fbPrior] };
    expect(validateStep(3, f)).toBeNull();
    expect(zodBodyMessages(f)).toEqual([]);
    // 대조: 주 건 목록 행이 없으면 특례 + 일반 병존 → ⑧·⑫ 모두 막는다
    const clean = mainForm(sub);
    expect(validateStep(3, clean)).toContain(MSG);
    expect(zodBodyMessages(clean).some((i) => i.path.startsWith("simultaneousGiftForms.0") && i.message.includes(MSG))).toBe(true);
  });

  it("양성 쌍둥이 — 추가 건 일반 단독 + 분납 희망액: ⑧·Zod 모두 이 사유로 막지 않는다", () => {
    const f = mainForm(makeSub([cash("n", 500_000_000)], SPLIT));
    expect(fe8(f) ?? "").not.toContain(MSG);
    expect(zodBodyMessages(f).map((i) => i.message).join()).not.toContain(MSG);
  });
});
