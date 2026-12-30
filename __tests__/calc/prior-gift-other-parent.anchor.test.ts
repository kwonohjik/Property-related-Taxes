/**
 * 상속세 사전증여 — 다른 부모(피상속인의 배우자) 증여와 §47② 합산한 회차의 기납부 증여세 = 합산 산출세액 × 피상속인 증여가액 비율.
 * 재산세과-1658(2008.7.15.)·재산세과-81(2013.3.18.). 교재 사례: 父 2019.7.1. 2억 · 母 2020.7.1. 3억 → 80,000,000 × 2/5 = 32,000,000.
 */
import { describe, expect, it } from "vitest";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { priorGiftsOtherParentError } from "@/lib/calc/prior-gift-other-parent";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const row = (patch: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2019-07-01",
  isHeir: true,
  giftAmount: 2 * EOK,
  giftTaxPaid: 0,
  doneeId: "child",
  doneeRelation: "lineal_descendant",
  ...patch,
});
const tax = (g: PriorGift, rest: PriorGift[] = []) => autoComputePriorGiftTaxInList([g, ...rest], 0);
const mother = (date: string, amount: number) => ({ otherParentGiftDate: date, otherParentGiftAmount: amount });

describe("다른 부모 합산 회차의 기납부 증여세", () => {
  it("교재 사례 — 뒤의 모 3억 합산: 32,000,000", () => {
    expect(tax(row(mother("2020-07-01", 3 * EOK)))).toBe(32_000_000);
  });
  it("앞선 모 증여도 같은 비율", () => {
    expect(tax(row(mother("2018-07-01", 3 * EOK)))).toBe(32_000_000);
  });
  it("칸이 비면 종전 단건값 20,000,000", () => {
    expect(tax(row())).toBe(20_000_000);
  });
  it("합산기간(10년) 밖·앞 증여 1천만원 미만은 합산하지 않는다", () => {
    expect(tax(row(mother("2030-07-02", 3 * EOK)))).toBe(20_000_000);
    expect(tax(row(mother("2018-07-01", 9_999_999)))).toBe(20_000_000);
  });
  it("배우자 수증 행·특례 행에는 적용하지 않는다", () => {
    const spouse = row({ doneeRelation: "spouse", giftAmount: 7 * EOK });
    expect(tax({ ...spouse, ...mother("2020-07-01", 3 * EOK) })).toBe(tax(spouse));
  });
  it("같은 수증자의 다른 행이 있으면 자동 안분하지 않는다", () => {
    const later = row({ giftDate: "2021-07-01", giftAmount: EOK });
    expect(tax(row(mother("2020-07-01", 3 * EOK)), [later])).toBe(20_000_000);
  });
  it("날짜·가액 중 하나만 있으면 검증 오류", () => {
    expect(priorGiftsOtherParentError([row({ otherParentGiftAmount: EOK })])).toContain("다른 부모");
    expect(priorGiftsOtherParentError([row({ otherParentGiftDate: "2020-07-01" })])).toContain("다른 부모");
    expect(priorGiftsOtherParentError([row(mother("2020-07-01", EOK)), row()])).toBeNull();
  });
});
