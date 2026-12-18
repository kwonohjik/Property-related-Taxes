/**
 * 증여세 §54 재해손실공제 — ⑧ validate · ⑦ 결과 카드·특례분 ㉓ 행·산식 라벨 · 카테고리 변경 anchor (2026-12-19).
 *
 * 공통: 증여 2025-03-10 · 부 → 성년 자녀 · 건물 3억 · 신고기한(연장 전) 2025-06-30. 손실 4천만·보전 1천만·재난 2025-04-20 → ㉛ 30,000,000.
 *
 * | # | 주장 |
 * |---|---|
 * | V-1 | ⑧ step 1: 손실가액 0 · 재난일 없음 · 보전 > 손실 · 기한 밖(06-30 통과·07-01 차단·증여 전일 차단) 차단 — ⑫ 술어와 같은 문구 |
 * | V-2 | ⑧ 평가액 상한: 손실 > 평가액 차단(인수 채무 상한은 엔진) · 평가액과 같으면 통과 · 주식 재산도 검사 |
 * | V-3 | ⑧ 대상 밖 재산(합산배제·이관 법정산식)은 막지 않는다(UI가 숨기고 ④가 strip) · 입력 없는 폼은 영향 없음 |
 * | V-4 | ⑧ step 3 재검사: 증여일을 고친 뒤 계산하면 기한이 어긋난 재난일을 다시 막는다 |
 * | V-5 | ⑧ 동시증여 추가 건 재산도 같은 검사 — 「동시증여 건 N」 접두 |
 * | V-6 | ⑧↔④ 일치: ⑧을 통과한 폼은 ④가 만든 입력이 ⑫ 술어도 통과(평가액 포함) |
 * | R-1 | 결과 카드: 재산별 내역·합계 · 공제 없는 결과는 카드 없음 · 기한 밖은 사유 · 평가액 상한 제한 표시 |
 * | R-2 | 특례(창업자금) 특례 자산 손실 → 특례분 ㉓ 행 + 산식 라벨 「− 재해손실공제」(수수료보다 앞) |
 * | R-3 | 카테고리 그룹 간 변경은 §54 입력을 비운다 · 같은 그룹 변경은 보존 · 손실 필드 목록에 뜬다 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { giftDisasterLossFormError } from "@/components/calc/gift-tax-form-validate-items";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { giftDisasterLossIssue } from "@/lib/calc/gift-required-inputs";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { GiftDisasterLossDetailCard } from "@/components/calc/results/GiftDisasterLossDetailCard";
import { GiftTwoStreamDetailSection } from "@/components/calc/results/GiftTwoStreamDetailSection";
import { specialStreamFormulaLabel } from "@/lib/calc/special-treatment-era-rule";
import { pickPreservedFields, computeLossFields, LOSS_FIELD_LABELS } from "@/lib/calc/category-change-policy";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const GIFT_DATE = "2025-03-10";
const OK_DATE = "2025-04-20";

const item = (extra: Record<string, unknown> = {}): EstateItem =>
  ({ id: "b1", category: "real_estate_building", name: "건물", marketValue: 300_000_000, ...extra }) as unknown as EstateItem;
const lossOf = (extra: Record<string, unknown> = {}) => ({ lossValue: 40_000_000, compensatedValue: 10_000_000, disasterDate: OK_DATE, ...extra });
const form = (giftItems: EstateItem[], extra: Partial<FormState> = {}, stockItems: EstateItem[] = []): FormState =>
  ({ ...INITIAL_FORM, giftDate: GIFT_DATE, donor: "father", giftItems, stockItems, ...extra }) as FormState;

describe("V 증여 §54 ⑧ validate", () => {
  it("V-1 step 1: 손실가액 0 · 재난일 없음 · 보전 > 손실 · 기한 경계", () => {
    const err = (loss: Record<string, unknown>) => validateStep(1, form([item({ giftDisasterLoss: loss })]));
    expect(err({ lossValue: 40_000_000, disasterDate: OK_DATE })).toBeNull();
    expect(err({ lossValue: 0, disasterDate: OK_DATE })).toContain("재난으로 손실된 재산가액을 입력하세요");
    expect(err({ lossValue: 40_000_000 })).toContain("재난 발생일을 입력하세요");
    expect(err(lossOf({ compensatedValue: 40_000_001 }))).toContain("보전 가능 금액이 손실가액을 초과");
    expect(err(lossOf({ compensatedValue: 40_000_000 }))).toBeNull(); // 전액 보전 = 같은 값은 통과(엔진 max(0, …))
    expect(err(lossOf({ disasterDate: "2025-06-30" }))).toBeNull();
    expect(err(lossOf({ disasterDate: GIFT_DATE }))).toBeNull();
    expect(err(lossOf({ disasterDate: "2025-07-01" }))).toContain("신고기한(2025-06-30) 이내");
    expect(err(lossOf({ disasterDate: "2025-03-09" }))).toContain("증여일(2025-03-10) 이후");
    // 문구가 ⑫와 같은 술어에서 나온다 — 재산 이름 포함
    expect(err({ lossValue: 0 })).toContain("건물");
  });

  it("V-2 평가액 상한: 손실 > 평가액 차단 · 같으면 통과 · 주식 재산도 검사", () => {
    const at = (lossValue: number, extra: Record<string, unknown> = {}) =>
      validateStep(1, form([item({ giftDisasterLoss: lossOf({ lossValue, compensatedValue: undefined }), ...extra })]));
    expect(at(300_000_000)).toBeNull();
    expect(at(300_000_001)).toContain("그 재산 평가액(300,000,000원)을 초과");
    // 인수 채무 4천만 — ⑧은 평가액까지 받는다(인수 채무를 뺀 상한은 엔진이 자르고 경고)
    expect(at(280_000_000, { assumedDebtForGift: 40_000_000 })).toBeNull();
    expect(at(300_000_001, { assumedDebtForGift: 40_000_000 })).toContain("300,000,000원");
    // 주식 재산(stockItems)도 같은 검사 — 이름 없는 현금 재산 취급이 아니라 평가액 5천만 기준
    const stock = item({ id: "s1", category: "other", name: "기타재산", marketValue: 50_000_000, giftDisasterLoss: lossOf({ lossValue: 50_000_001, compensatedValue: undefined }) });
    expect(validateStep(1, form([item()], {}, [stock]))).toContain("50,000,000원");
  });

  it("V-3 대상 밖 재산은 막지 않는다 · 입력 없는 폼은 영향 없음", () => {
    for (const flag of ["isAggregationExcludedGift", "isStatutoryFormulaValue"]) {
      const f = form([item({ [flag]: true, giftDisasterLoss: { lossValue: 0 } })]);
      expect(giftDisasterLossFormError(f), flag).toBeNull();
    }
    expect(giftDisasterLossFormError(form([item()]))).toBeNull();
    expect(validateStep(1, form([item()]))).toBeNull();
  });

  it("V-4 step 3 재검사: 증여일을 고친 뒤 계산하면 기한이 어긋난 재난일을 막는다", () => {
    const f = form([item({ giftDisasterLoss: lossOf() })]);
    expect(validateStep(3, f)).toBeNull();
    // 증여일 2025-02-10 → 신고기한 2025-05-31 · 재난일 2025-04-20은 그대로 통과, 2024-12-01 증여면 기한 2025-03-31 → 04-20 밖
    expect(validateStep(3, { ...f, giftDate: "2024-12-01" })).toContain("신고기한(2025-03-31) 이내");
  });

  it("V-5 동시증여 추가 건 재산도 같은 검사 — 「동시증여 건 N」 접두", () => {
    // 다른 동일인 그룹(조부모, 그룹 B)이라 동일인 병합 차단에 걸리지 않는다
    const sub = { ...form([item({ id: "x", name: "추가건물", giftDisasterLoss: lossOf({ disasterDate: "2025-07-01" }) })]), simultaneousGiftForms: undefined, donor: "grandparent" };
    const main = form([item()], { simultaneousGiftForms: [sub as never] });
    const msg = validateStep(3, main);
    expect(msg).toContain("동시증여 건 1:");
    expect(msg).toContain("추가건물");
    expect(msg).toContain("신고기한(2025-06-30)");
  });

  it("V-6 ⑧을 통과한 폼은 ④ 입력이 ⑫ 술어(평가액 포함)도 통과한다", () => {
    const f = form([item({ giftDisasterLoss: lossOf({ lossValue: 300_000_000, compensatedValue: undefined }) })]);
    expect(giftDisasterLossFormError(f)).toBeNull();
    const built = buildGiftTaxInput(f);
    const valuated = evaluateAllEstateItems(built.giftItems, built.giftDate).map((v) => v.valuatedAmount);
    built.giftItems.forEach((it, i) => expect(giftDisasterLossIssue(it, built.giftDate, valuated[i])).toBeNull());
    // 반대로 ⑧이 막는 폼은 ⑫ 술어도 막는다
    const bad = form([item({ giftDisasterLoss: lossOf({ lossValue: 300_000_001, compensatedValue: undefined }) })]);
    const builtBad = buildGiftTaxInput(bad);
    const v2 = evaluateAllEstateItems(builtBad.giftItems, builtBad.giftDate).map((v) => v.valuatedAmount);
    expect(giftDisasterLossFormError(bad)).not.toBeNull();
    expect(giftDisasterLossIssue(builtBad.giftItems[0], builtBad.giftDate, v2[0])?.message).toBe(giftDisasterLossFormError(bad));
  });
});

const gift = (items: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.parse(
    JSON.stringify(
      calcGiftTax({
        giftDate: GIFT_DATE, donorRelation: "lineal_descendant", donor: "father", giftItems: items, priorGiftsWithin10Years: [],
        isGenerationSkip: false, isMinorDonee: false, deductionInput: { donorRelation: "lineal_descendant" },
        creditInput: { isFiledOnTime: true, ...((extra.creditInput as object) ?? {}) },
      } as unknown as GiftTaxInput),
    ),
  ) as ReturnType<typeof calcGiftTax>;

const text = (c: HTMLElement) => (c.textContent ?? "").replace(/\s+/g, " ");

describe("R 증여 §54 ⑦ 결과 표시", () => {
  it("R-1 결과 카드: 재산별 내역·합계 · 공제 없는 결과는 카드 없음", () => {
    const r = gift([item({ giftDisasterLoss: lossOf({ disasterType: "fire" }) })]);
    expect(r.disasterLossDeduction).toBe(30_000_000);
    const { container } = render(<GiftDisasterLossDetailCard result={r} />);
    const t = text(container);
    expect(t).toContain("재해손실공제 (상증법 §54) — 재산별 내역");
    expect(t).toContain("건물");
    expect(t).toContain("화재 · 재난 발생일 2025-04-20");
    expect(t).toContain("재해손실재산가액40,000,000");
    expect(t).toContain("보전 가능 금액- 10,000,000");
    expect(t).toContain("공제액30,000,000");
    expect(container.querySelector('[data-testid="gift-disaster-loss-detail-total"]')?.textContent).toBe("30,000,000");
    cleanup();
    const none = render(<GiftDisasterLossDetailCard result={gift([item()])} />);
    expect(none.container.innerHTML).toBe("");
  });

  it("R-1b 기한 밖은 공제 0 + 사유 · 평가액 상한이면 제한 금액 표시", () => {
    const late = gift([item({ giftDisasterLoss: lossOf({ disasterDate: "2025-07-01" }) })]);
    const a = render(<GiftDisasterLossDetailCard result={late} />);
    expect(text(a.container)).toContain("증여일~신고기한 밖이라 공제하지 않음");
    expect(a.container.querySelector('[data-testid="gift-disaster-loss-detail-total"]')?.textContent).toBe("0");
    cleanup();
    // 직접 API 입력으로 평가액(1억)을 넘는 손실 1.5억 → 1억으로 제한
    const capped = gift([item({ marketValue: 100_000_000, giftDisasterLoss: { lossValue: 150_000_000, disasterDate: OK_DATE } }), item({ id: "c", category: "cash", name: "현금", marketValue: 200_000_000 })]);
    const b = render(<GiftDisasterLossDetailCard result={capped} />);
    const t = text(b.container);
    expect(t).toContain("제한 후 재해손실재산가액100,000,000");
    expect(t).toContain("재산 평가액에서 인수 채무를 뺀 금액(100,000,000원)으로 제한");
  });

  it("R-2 특례 자산 손실 → 특례분 ㉓ 행 + 산식 라벨 「− 재해손실공제」가 수수료보다 앞", () => {
    const r = gift(
      [{ id: "st", category: "other", name: "창업자금", marketValue: 1_500_000_000, isSpecialTreatmentAsset: true, giftDisasterLoss: { lossValue: 100_000_000, disasterDate: OK_DATE } }],
      { creditInput: { specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 } },
    );
    expect(r.specialStreamDisasterLoss).toBe(100_000_000);
    const { container } = render(<GiftTwoStreamDetailSection result={r} giftDate={GIFT_DATE} />);
    const t = text(container);
    expect(t).toContain("특례분 재해손실공제 (상증법 §54 · 별지 제10호의2서식 ㉓)");
    expect(t).toMatch(/특례분 재해손실공제[^-]*- 100,000,000/);
    expect(t).toContain("(창업자금 한도 안 과세가액 − 공제 5억원 − 재해손실공제) × 10%");
    // 라벨 단위: 재해손실공제 → 감정평가수수료 순
    expect(specialStreamFormulaLabel("startup", GIFT_DATE, { eligibleValue: 1, appraisalFee: 1, disasterLoss: 1 })).toBe(
      "(창업자금 한도 안 과세가액 − 공제 5억원 − 재해손실공제 − 감정평가수수료) × 10%",
    );
    expect(specialStreamFormulaLabel("startup", GIFT_DATE, { eligibleValue: 1, disasterLoss: 0 })).not.toContain("재해손실공제");
  });
});

describe("R-3 카테고리 변경 정책", () => {
  const withLoss = item({ giftDisasterLoss: lossOf() });
  it("그룹 간(부동산→현금) 변경은 §54 입력을 비우고 손실 목록에 뜬다", () => {
    const preserved = pickPreservedFields({ item: withLoss, newCategory: "cash" });
    expect(Object.hasOwn(preserved, "giftDisasterLoss")).toBe(true);
    expect(preserved.giftDisasterLoss).toBeUndefined();
    expect({ ...withLoss, ...preserved }.giftDisasterLoss).toBeUndefined();
    expect(computeLossFields(withLoss, preserved)).toContain("giftDisasterLoss");
    expect(LOSS_FIELD_LABELS.giftDisasterLoss).toBe("증여 재해손실공제 (§54)");
  });
  it("같은 그룹(건물→토지) 변경은 보존한다", () => {
    const preserved = pickPreservedFields({ item: withLoss, newCategory: "real_estate_land" });
    expect(preserved.giftDisasterLoss).toEqual(lossOf());
    expect(computeLossFields(withLoss, preserved)).not.toContain("giftDisasterLoss");
  });
});
