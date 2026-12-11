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

  it("이력 표지(모드 미설정 + giftTaxBase)·표지 없음 → false — K4-1과 같은 표지(표지 도입 전 저장분 한계 L1-1: 이 행에 직접 친 값도 false)", () => {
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

  it("표지 도입 전 저장분 한계 L1-2: 표지 없는 예전 산식 자동값 32,000,000(현행 27,200,000)은 true · 목록 갱신과 같은 판정", () => {
    // 저장값에 산식 흔적이 없어 사용자 값과 가를 수 없다(RO2612 별건 M 사용자 결정 M-1 — 휴리스틱 유지). 그 칸을 비우면 자동 복귀.
    // 표지(priorGiftTaxSource)가 있는 행은 아래 「표지 우선」 describe에서 해소를 단언한다.
    const rows = [iRow({ giftDate: "2010-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftDate: "2015-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftTaxPaid: 0 })];
    rows[0] = { ...rows[0], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 0) };
    rows[1] = { ...rows[1], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 1) };
    rows[2] = { ...rows[2], giftTaxPaid: 32_000_000 };
    expect(autoComputePriorGiftTaxInList(rows, 2)).toBe(27_200_000);
    expect(isUserEnteredPriorGiftTax(rows, 2)).toBe(true);
    const next = [{ ...rows[0], giftAmount: 110_000_000 }, rows[1], rows[2]];
    expect(refreshAggregatedPriorGiftTaxes(rows, next)[2].giftTaxPaid).toBe(32_000_000);
  });

  it("표지 도입 전 저장분 한계: 표지 없이 doneeId가 이미 빠진 채 저장된 2회차 합산 자동값 35,000,000은 true", () => {
    // 지금은 상속인 삭제·「선택 안 함」 순간 지우기 전 목록으로 auto 표지를 붙인다(priorGiftTaxSourceBeforeDoneeClear — 사용자 결정 M-1,
    // __tests__/components/inheritance-prune-orphan-heir-references.test.ts). 표지 없이 doneeId가 이미 지워진 채 저장된 행만 남는 한계다.
    const r0 = iRow({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: 5_000_000 });
    const r1 = iRow({ giftTaxPaid: 35_000_000 });
    expect(autoComputePriorGiftTaxInList([r0, r1], 1)).toBe(35_000_000);
    expect(isUserEnteredPriorGiftTax([r0, r1], 1)).toBe(false);
    const pruned = [r0, r1].map((g) => ({ ...g, doneeId: undefined }));
    expect(autoComputePriorGiftTaxInList(pruned, 1)).toBe(20_000_000);
    expect(isUserEnteredPriorGiftTax(pruned, 1)).toBe(true);
  });
});

describe("isUserEnteredPriorGiftTax — 표지(priorGiftTaxSource) 우선 (RO2612 별건 M)", () => {
  it("manual → true: 이력 링크·이력 표지(모드 미설정 + giftTaxBase)·지금 자동값과 우연히 같은 값이어도", () => {
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 35_000_000, sourceCalculationId: "R", priorGiftTaxSource: "manual" })], 0)).toBe(true);
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 33_000_000, priorGiftTaxBaseInputMode: undefined, giftTaxBase: 2 * EOK, priorGiftTaxSource: "manual" })], 0)).toBe(true);
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 20_000_000, priorGiftTaxSource: "manual" })], 0)).toBe(true);
    expect(isUserEnteredPriorGiftTax([{ ...corp(33_000_000), sourceCalculationId: "RC", giftTaxBase: 2.5 * EOK, priorGiftTaxSource: "manual" }], 0)).toBe(true);
  });

  it("auto → false: 예전 산식 값 32,000,000·수증자를 잃은 합산값 35,000,000도", () => {
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 32_000_000, priorGiftTaxSource: "auto" })], 0)).toBe(false);
    expect(isUserEnteredPriorGiftTax([iRow({ giftTaxPaid: 35_000_000, doneeId: undefined, priorGiftTaxSource: "auto" })], 0)).toBe(false);
  });

  it("영리법인 ⑩a 0·빈칸은 표지보다 먼저 false(진입 자동값 복원 — 결정 L1)", () => {
    expect(isUserEnteredPriorGiftTax([{ ...corp(0), priorGiftTaxSource: "manual" }], 0)).toBe(false);
    expect(isUserEnteredPriorGiftTax([{ ...corp(undefined), priorGiftTaxSource: "manual" }], 0)).toBe(false);
  });
});

describe("refreshAggregatedPriorGiftTaxes — 표지 우선 (RO2612 별건 M)", () => {
  it("auto 표지 예전 산식 값 32,000,000은 앞 회차 수정 시 다시 계산·auto 유지 · manual은 지금 자동값과 우연히 같아도 유지", () => {
    const rows = [iRow({ giftDate: "2010-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftDate: "2015-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftTaxPaid: 0 })];
    rows[0] = { ...rows[0], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 0) };
    rows[1] = { ...rows[1], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 1) };
    const stale = [rows[0], rows[1], { ...rows[2], giftTaxPaid: 32_000_000, priorGiftTaxSource: "auto" as const }];
    const next = [{ ...stale[0], giftAmount: 110_000_000 }, stale[1], stale[2]];
    const out = refreshAggregatedPriorGiftTaxes(stale, next);
    expect(out[2]).toMatchObject({ giftTaxPaid: autoComputePriorGiftTaxInList(out, 2), priorGiftTaxSource: "auto" });
    expect(out[2].giftTaxPaid).not.toBe(32_000_000);

    const r0 = iRow({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: 5_000_000 });
    const r1 = iRow({ giftTaxPaid: 35_000_000, priorGiftTaxSource: "manual" });
    expect(autoComputePriorGiftTaxInList([r0, r1], 1)).toBe(35_000_000);
    expect(refreshAggregatedPriorGiftTaxes([r0, r1], [{ ...r0, giftAmount: 1.2 * EOK }, r1])[1].giftTaxPaid).toBe(35_000_000);
  });

  it("표지 없는 자동값 행(옛 저장분)이 다시 계산되면 auto 표지를 얻는다 · 이력 링크 행은 auto 표지여도 다시 계산하지 않는다(결정 H)", () => {
    const r0 = iRow({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: 5_000_000 });
    const r1 = iRow({ giftTaxPaid: 35_000_000 });
    const out = refreshAggregatedPriorGiftTaxes([r0, r1], [{ ...r0, giftAmount: 1.2 * EOK }, r1]);
    expect(out[1].giftTaxPaid).not.toBe(35_000_000);
    expect(out[1]).toMatchObject({ giftTaxPaid: autoComputePriorGiftTaxInList(out, 1), priorGiftTaxSource: "auto" });
    // 이력 영리법인 행을 일반 수증자로 바꿔 자동값 0이면 링크가 남은 채 auto가 될 수 있다 — 링크 행 제외 항은 표지보다 앞선다
    const linked = iRow({ giftTaxPaid: 35_000_000, sourceCalculationId: "R", priorGiftTaxSource: "auto" });
    expect(refreshAggregatedPriorGiftTaxes([r0, linked], [{ ...r0, giftAmount: 1.2 * EOK }, linked])[1].giftTaxPaid).toBe(35_000_000);
  });

  it("값이 그대로면 표지를 쓰지 않는다 — 객체 동일성 유지(표지 없는 행이 추정 판정으로 표지를 얻지 않음)", () => {
    const r0 = iRow({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: 5_000_000 });
    const r1 = iRow({ giftTaxPaid: 35_000_000 });
    const out = refreshAggregatedPriorGiftTaxes([r0, r1], [r0, r1]);
    expect(out[1]).toBe(r1);
    expect("priorGiftTaxSource" in out[1]).toBe(false);
  });
});
