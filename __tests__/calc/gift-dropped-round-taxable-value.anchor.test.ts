/**
 * 증여세 R-6 탈락 회차 — 입력하지 않은 더 이른 증여를 「그 회차 증여세 과세가액」으로 찾는다(사용자 결정 2026-12-22 「1번으로 구현해」)
 *
 * 빠진 증여가 탈락 회차 증여재산공제 이하이면 탈락 회차 ⑤가 입력 가액 합보다 커지지 않아 엔진 판정(earlier_rows)이 놓친다.
 * 역산 공제(합산 행 가액 합 − ⑤)가 그 회차 §53 한도보다 작으면 그 회차 과세가액을 요구하고, 과세가액 > 합이면 빠진 행 입력을 요구한다.
 * 운영 경로: 폼 → ⑧ validateStep(2·3단계) · ④ buildGiftTaxInput → ⑫ giftTaxInputSchema → calcGiftTax.
 *
 * 사실관계(실측 사례): 부 2004-06-01 4,500만(공제 3천만 → ⑤ 1,500만 · ⑦ 150만) · 2014-03-01 1억(합산 1.45억 − 5천만 = ⑤ 9,500만 ·
 * ⑦ 950만) · 2018-03-01 1억(2014 + 2018 − 5천만 = ⑤ 1.5억 · ⑦ 2천만 · 그 회차 납부세액공제 800만) · 이번 2025-01-01 3억.
 * 2004는 2018 합산기간 밖 → 겹쳐 쌓이지 않는 합산(재산세과-602): ⑭ = 2천만 − 800만 = 1,200만.
 * Pre-Do(수정 전 c88a307b5): 2004 행 없음 → ⑧·⑫ 통과 · ⑭ 1,050만 · 결정세액 48,015,000 (2004 행 입력 시 46,560,000).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { droppedRoundTaxableValueCheck } from "@/lib/calc/gift-dropped-round-taxable-value";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftTaxWithDonorPaidTax } from "@/lib/tax-engine/gift-tax-grossup";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";

const M = 1_000_000;
const GIFT_DATE = "2025-01-01";

const row = (d: string, g: number, tb: number, tax: number, extra: Partial<PriorGift> = {}): PriorGift =>
  ({ giftDate: d, giftAmount: g, donor: "father", giftTaxBase: tb, computedTax: tax, giftTaxPaid: 0, isHeir: true, ...extra }) as PriorGift;
const R2004 = row("2004-06-01", 45 * M, 15 * M, 1_500_000);
const r2014 = (extra: Partial<PriorGift> = {}) => row("2014-03-01", 100 * M, 95 * M, 9_500_000, extra);
const R2018 = row("2018-03-01", 100 * M, 150 * M, 20 * M, { roundPriorTaxCredit: 8 * M });

const formOf = (priorGifts: PriorGift[]): FormState =>
  ({
    ...INITIAL_FORM,
    giftDate: GIFT_DATE,
    donor: "father",
    giftItems: [{ id: "c", category: "cash", name: "c", marketValue: 300 * M } as EstateItem],
    priorGifts,
  }) as FormState;

function run(form: FormState): GiftTaxResult {
  for (let s = 0; s <= 5; s++) expect(validateStep(s, form)).toBeNull();
  const input = buildGiftTaxInput(form);
  expect(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))).success).toBe(true);
  return calcGiftTax(input);
}

function expectBlocked(form: FormState, needle: string): void {
  expect(validateStep(2, form)).toContain(needle);
  expect(validateStep(3, form)).toContain(needle);
  const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
  expect(parsed.success).toBe(false);
  expect(parsed.error?.issues.some((i) => i.message.includes(needle))).toBe(true);
}

describe("탈락 회차 역산 공제 < 그 회차 한도 — 「그 회차 증여세 과세가액」", () => {
  it("2004 행 없음 · 과세가액 공란 → 역산 공제 5,000,000 < 2014 한도 50,000,000 → ⑧·⑫가 과세가액 입력 요구", () => {
    const priors = [r2014(), R2018];
    expect(droppedRoundTaxableValueCheck(GIFT_DATE, "father", priors)).toEqual({
      droppedDate: "2014-03-01",
      rowsSum: 100 * M,
      derivedDeduction: 5 * M,
      limit: 50 * M,
      status: "needs_value",
    });
    expectBlocked(formOf(priors), "역산한 증여재산공제 5,000,000원이 그 회차 공제 한도 50,000,000원보다 작습니다");
  });

  it("과세가액 1.45억(실제 — 2004분 포함) > 입력 가액 1억 → 빠진 증여 행 입력 요구", () => {
    expectBlocked(formOf([r2014({ roundGiftTaxableValue: 145 * M }), R2018]), "그 과세가액에 포함된 더 이른 증여");
  });

  it("2004 행을 입력하면 겹쳐 쌓이지 않는 합산 → 재산세과-602 ⑭ 1,200만 · 결정세액 46,560,000", () => {
    const r = run(formOf([R2004, r2014(), R2018]));
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(12 * M);
    expect(r.finalTax).toBe(46_560_000);
  });

  it("과세가액 = 입력 가액 1억(앞 회차 가산 없음 — 공제가 다른 증여에 쓰여 작았던 경우) → 통과 · 뺄셈 ⑭ 1,050만 · 한도 9,428,571(가산 과세표준 5,500만) · 결정세액 49,054,287", () => {
    const r = run(formOf([r2014({ roundGiftTaxableValue: 100 * M }), R2018]));
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(10_500_000);
    expect(r.finalTax).toBe(49_054_287);
  });

  it("같은 날 행끼리 과세가액이 다르면 다시 입력 요구", () => {
    const priors = [r2014({ roundGiftTaxableValue: 100 * M }), row("2014-03-01", 0, 95 * M, 9_500_000, { roundGiftTaxableValue: 90 * M }), R2018];
    expect(droppedRoundTaxableValueCheck(GIFT_DATE, "father", priors)?.status).toBe("needs_value");
  });

  /**
   * §36 증여세 대납 회차: 신고서 과세가액에는 대납 재차증여 가산이 들어 있고, 행 가액에도 대납액을 더한다.
   * 2014 부 1억 대납 → 과세가액 104,945,055 · ⑤ 54,945,055 · ⑦ 5,494,505(엔진 실측). 행과 과세가액이 같은 기준이면 통과,
   * 행에만 대납액이 빠지면 문구가 행에 더하라고 안내한다. 이력 불러오기는 두 값 모두 대납액을 넣어 채운다.
   */
  it("대납 회차: 행·과세가액이 같은 기준이면 통과 · 행에만 대납액이 없으면 차단 · 이력 불러오기는 104,945,055", () => {
    const grossed = calcGiftTaxWithDonorPaidTax(buildGiftTaxInput({ ...formOf([]), giftDate: "2014-03-01", giftItems: [{ id: "c", category: "cash", name: "c", marketValue: 100 * M } as EstateItem], donorPaysGiftTax: true } as FormState));
    expect([grossed.aggregatedGiftValue, grossed.taxBase, grossed.computedTax]).toEqual([104_945_055, 54_945_055, 5_494_505]);
    const r2014dp = (tv: number) => row("2014-03-01", 100 * M, 54_945_055, 5_494_505, { roundGiftTaxableValue: tv });
    expect(droppedRoundTaxableValueCheck(GIFT_DATE, "father", [r2014dp(100 * M), R2018])?.status).toBe("ok");
    expectBlocked(formOf([r2014dp(104_945_055), R2018]), "그 금액을 그 회차 행의 증여재산가액(감면 농지는 과세부분 ㉯에도)에 더하세요");
    // 행에 더하면 역산 공제 = 104,945,055 − 54,945,055 = 한도 5천만원 → 판정 대상이 아니다
    expect(droppedRoundTaxableValueCheck(GIFT_DATE, "father", [{ ...r2014dp(104_945_055), giftAmount: 104_945_055 }, R2018])).toBeUndefined();

    const record = {
      id: "DP", userId: "local", taxType: "gift", clientId: null, title: "DP", taxLawVersion: "", linkedCalculationId: null,
      createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
      inputData: JSON.parse(JSON.stringify({ ...formOf([]), giftDate: "2014-03-01", donorPaysGiftTax: true })),
      resultData: JSON.parse(JSON.stringify(grossed)),
    } as unknown as CalculationRecord;
    // 이력 목록은 이번 합산기간 안 회차만 보여 준다(탈락 회차는 직접 입력) — 2014가 아직 합산기간 안인 2020 증여 기준으로 채움값을 본다
    const [c] = filterPriorGiftCandidates([record], "2020-01-01", null, [], "father").candidates;
    const [loaded] = candidateToPriorGifts(c);
    expect([loaded.giftAmount, loaded.roundGiftTaxableValue]).toEqual([104_945_055, 104_945_055]);
  });

  /**
   * 리뷰 반영 — 일반 회차의 앞 감면 농지(㉯ < 가액)는 ㉯만 합산됐다(§71⑥). 총액으로 더하면 역산 공제가 부풀어 빠진 증여를 놓쳤다.
   * 2010 농지 2억(㉯ 1억) · 2014 1억(과세가액 1억 + ㉯ 1억 + 빠진 2005분 4천만 = 2.4억 − 5천만 = ⑤ 1.9억) · 2018 1억.
   * 수정 전: 합 3억 → 역산 공제 1.1억 ≥ 한도 → 판정 없음 · 통과. 수정 후: 합 2억 → 역산 공제 1천만 < 5천만 → 과세가액 2.4억 > 2억 → 차단.
   */
  it("앞 감면 농지는 ㉯로 더한다 — 빠진 2005분을 찾는다", () => {
    const farm = row("2010-06-01", 200 * M, 0, 0, { farmlandReductionApplied: true, farmlandTaxablePortion: 100 * M, farmlandReductionAmount: 10 * M });
    const priors = [farm, row("2014-03-01", 100 * M, 190 * M, 28 * M, { roundGiftTaxableValue: 240 * M }), row("2018-03-01", 100 * M, 250 * M, 40 * M, { roundPriorTaxCredit: 20 * M })];
    expect(droppedRoundTaxableValueCheck(GIFT_DATE, "father", priors)).toMatchObject({ rowsSum: 200 * M, derivedDeduction: 10 * M, status: "missing_rows" });
    expectBlocked(formOf(priors), "그 과세가액에 포함된 더 이른 증여");
  });

  it("비해당: 역산 공제 = 한도(2014 ⑤ 5천만 · 가액 1억) → 판정 없음 · 통과", () => {
    const priors = [row("2014-03-01", 100 * M, 50 * M, 5 * M), row("2018-03-01", 100 * M, 150 * M, 20 * M)];
    expect(droppedRoundTaxableValueCheck(GIFT_DATE, "father", priors)).toBeUndefined();
    run(formOf(priors));
  });
});
