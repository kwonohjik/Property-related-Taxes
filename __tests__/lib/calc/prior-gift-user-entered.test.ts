/**
 * 사전증여 행 — 저장값만으로 「사용자가 친 값」을 가르는 술어 (RO2612 별건 L1, 2026-12-11)
 *
 * GiftRowEditor의 지역 플래그(userTouchedTax·userTouchedBaseTax)는 마운트마다 초기화된다. 그 초기값을 이 술어로 정해
 * 다시 연 대화상자에서도 신고서에서 옮긴 ⑤·⑦·기납부를 가액·증여자·관계 수정이 덮지 않게 한다
 * (화면 경로: __tests__/components/calc/prior-gift-reopen-amount-edit.test.tsx).
 */
import { describe, it, expect } from "vitest";
import { isUserEnteredPriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax";
import { isUserEnteredPriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { isReplaceablePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { refreshAggregatedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const gRow = (p: Partial<PriorGift>) => ({ giftDate: "2020-06-01", isHeir: true, donor: "father", giftAmount: 2 * EOK, giftTaxPaid: 0, ...p }) as PriorGift;
const iRow = (p: Partial<PriorGift>) =>
  ({ giftDate: "2020-06-01", isHeir: true, doneeId: "h1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "auto", giftAmount: 2 * EOK, ...p }) as PriorGift;
const corp = (cgct: number | undefined) =>
  ({ giftDate: "2020-06-01", isHeir: false, beneficiaryType: "corporate", giftAmount: 3 * EOK, giftTaxPaid: 0, corporateGiftComputedTax: cgct }) as PriorGift;

describe("isUserEnteredPriorGiftBaseTax — 증여 모드 ⑤·⑦", () => {
  it("자동 채움 값(표지 true·지금 추정과 같음) → false", () => {
    expect(isUserEnteredPriorGiftBaseTax(gRow({ giftTaxBase: 1.5 * EOK, computedTax: 20_000_000, baseTaxPrefilled: true }))).toBe(false);
  });
  it("어느 시기 추정값과 같은 값(표지 없음) → false — 구조적 한계: 사용자가 우연히 같은 값을 쳐도 덮인다", () => {
    expect(isUserEnteredPriorGiftBaseTax(gRow({ giftTaxBase: 1.5 * EOK, computedTax: 20_000_000 }))).toBe(false);
  });
  it("⑤·⑦ 빈칸 → false", () => {
    expect(isUserEnteredPriorGiftBaseTax(gRow({}))).toBe(false);
  });
  it("신고서에서 옮긴 ⑤ 250,000,000·⑦ 40,000,000(표지 없음) → true", () => {
    expect(isUserEnteredPriorGiftBaseTax(gRow({ giftTaxBase: 2.5 * EOK, computedTax: 40_000_000 }))).toBe(true);
  });
  it("낡은 자동 채움 값(표지 true·지금 추정과 다름) → false — 가액을 다시 입력하면 갱신(⑧ 조건 3 안내와 맞음)", () => {
    expect(isUserEnteredPriorGiftBaseTax(gRow({ giftTaxBase: 1.6 * EOK, computedTax: 22_000_000, baseTaxPrefilled: true }))).toBe(false);
  });
});

describe("isUserEnteredPriorGiftTax — 상속 모드 기납부 증여세·영리법인 산출세액 상당액", () => {
  it("단건 자동값 20,000,000 → false · 직접 친 35,000,000 → true", () => {
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 20_000_000 })], 0)).toBe(false);
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 35_000_000 })], 0)).toBe(true);
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 0 })], 0)).toBe(false);
  });

  it("목록 합산 자동값(같은 수증자 2회차 35,000,000) → false — 단건 추정 술어(isReplaceable)로는 못 가린다", () => {
    const r0 = iRow({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: 5_000_000 });
    const list = [r0, iRow({ giftTaxPaid: 0 })];
    list[1] = { ...list[1], giftTaxPaid: autoComputePriorGiftTaxInList(list, 1) };
    expect(list[1].giftTaxPaid).toBe(35_000_000);
    expect(isReplaceablePriorGiftTax(35_000_000, 2 * EOK, "lineal_descendant")).toBe(false);
    expect(isUserEnteredPriorGiftTax(list, 1)).toBe(false);
  });

  it("이력 링크(sourceCalculationId) → false — 결정 H 1-1: 가액·관계를 고치면 재계산", () => {
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 35_000_000, sourceCalculationId: "R", priorGiftTaxBaseInputMode: "manual", giftTaxBase: 2 * EOK })], 0)).toBe(false);
  });

  it("이력 표지(모드 미설정 + giftTaxBase) → false — K4-1과 같은 표지(남은 결함 L1-1: 이 행에 직접 친 값도 false)", () => {
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 35_000_000, priorGiftTaxBaseInputMode: undefined, giftTaxBase: 2 * EOK })], 0)).toBe(false);
    // 모드가 있으면 표지가 아니다
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 35_000_000, priorGiftTaxBaseInputMode: "manual", giftTaxBase: 2 * EOK })], 0)).toBe(true);
  });

  it("영리법인: 0·undefined → false(진입 자동값 복원) · 자동값 → false · 직접 친 33,000,000 → true", () => {
    expect(isUserEnteredPriorGiftTax([corp(0)], 0)).toBe(false);
    expect(isUserEnteredPriorGiftTax([corp(undefined)], 0)).toBe(false);
    expect(isUserEnteredPriorGiftTax([corp(33_000_000)], 0)).toBe(true);
    const auto = autoComputePriorGiftTax(3 * EOK, undefined, "2020-06-01");
    expect(auto).toBe(50_000_000);
    expect(isUserEnteredPriorGiftTax([corp(auto)], 0)).toBe(false);
  });

  it("남은 결함 L1-2 — 의도된 동작 아님: 예전 산식 자동값 32,000,000(현행 27,200,000)은 true · 목록 갱신과 같은 판정", () => {
    // 상속 모드에는 증여 모드 baseTaxPrefilled 같은 자동 채움 표지가 없다(별건). 목록 갱신도 이 값을 갱신하지 않는다.
    const rows = [iRow({ giftDate: "2010-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftDate: "2015-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftTaxPaid: 0 })];
    rows[0] = { ...rows[0], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 0) };
    rows[1] = { ...rows[1], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 1) };
    rows[2] = { ...rows[2], giftTaxPaid: 32_000_000 };
    expect(autoComputePriorGiftTaxInList(rows, 2)).toBe(27_200_000);
    expect(isUserEnteredPriorGiftTax(rows, 2)).toBe(true);
    const next = [{ ...rows[0], giftAmount: 110_000_000 }, rows[1], rows[2]];
    expect(refreshAggregatedPriorGiftTaxes(rows, next)[2].giftTaxPaid).toBe(32_000_000);
  });

  it("남은 결함 L1-2 같은 별건 — 의도된 동작 아님: 수증 상속인을 지워 doneeId가 빠진 2회차 합산 자동값 35,000,000은 true", () => {
    // 1단계 상속인 삭제 → pruneOrphanHeirReferences가 doneeId를 지운다. 같은 수증자로 묶이지 않아 자동값이 단건 20,000,000이 되고,
    // 저장된 35,000,000은 「사용자 값」으로 분류된다 — 다시 열어 수증자·가액을 고쳐도 재계산하지 않고 목록 갱신도 건너뛴다.
    // 상속 모드 자동 채움 표지 필드(별건)가 생기면 함께 해소된다. 고치면 이 단언을 false로 바꾼다.
    const r0 = iRow({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: 5_000_000 });
    const r1 = iRow({ giftTaxPaid: 35_000_000 });
    expect(autoComputePriorGiftTaxInList([r0, r1], 1)).toBe(35_000_000);
    expect(isUserEnteredPriorGiftTax([r0, r1], 1)).toBe(false);
    const pruned = [r0, r1].map((g) => ({ ...g, doneeId: undefined }));
    expect(autoComputePriorGiftTaxInList(pruned, 1)).toBe(20_000_000);
    expect(isUserEnteredPriorGiftTax(pruned, 1)).toBe(true);
  });
});
