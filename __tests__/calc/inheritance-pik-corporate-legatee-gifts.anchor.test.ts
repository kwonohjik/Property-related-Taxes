/**
 * 유증받은 법인이 생전에 받아 가산된 증여재산을 물납 요건·허용한도에 넣는다 (2027-01-01 사용자 결정 #11)
 *
 * 법령: 상증법 §73①1호 「상속인 및 수유자가 받은 증여재산을 포함」 · §2 5호 가목 「수유자 = 유증을 받은 자」 ·
 *   §3의2①만 「수유자(영리법인은 제외한다)」로 따로 뺀다. 국세청 집행기준 73-70-1 「상속인·수유자 외의 자에게 증여분은 제외」.
 *   영리법인을 직접 다룬 해석례는 찾지 못했다 → 「확인 필요」 고지. 유증 없이 증여만 받은 법인은 종전대로 뺀다.
 */
import { describe, expect, it } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  inheritancePaymentInKindApplicationDate,
  inheritancePaymentInKindAssessment,
  inheritancePaymentInKindFilingAmount,
} from "@/lib/calc/inheritance-split-payment";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const DEATH = "2026-02-10";
const KID = { id: "k", relation: "child", name: "자녀", birthDate: "1970-01-01" } as Heir;
const corp = (isForProfit: boolean) => ({ id: "c", relation: "corporate", name: "법인", isHeir: false, isForProfit }) as Heir;
const item = (id: string, category: string, v: number, heirId = "k", extra: object = {}) =>
  ({ id, category, name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }], ...extra }) as EstateItem;
const corpGift = (v: number, isForProfit: boolean, over: Partial<PriorGift> = {}): PriorGift =>
  ({
    giftDate: "2023-05-01",
    giftAmount: v,
    isHeir: false,
    doneeId: "c",
    propertyCategory: "real_estate_building",
    ...(isForProfit
      ? { beneficiaryType: "corporate", giftTaxPaid: 0, corporateGiftComputedTax: v === 6 * E ? 120_000_000 : 210_000_000 }
      : { beneficiaryType: "legatee", giftTaxPaid: v === 6 * E ? 100_000_000 : 200_000_000, giftTaxBase: v }),
    ...over,
  }) as PriorGift;
function run(items: EstateItem[], gift: PriorGift, isForProfit: boolean) {
  const heirs = [KID, corp(isForProfit)];
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: items,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [gift],
    heirs,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { isFiledOnTime: true, priorGifts: [gift] },
  } as unknown as InheritanceTaxInput);
}
const slice = {
  paymentInKindEnabled: true,
  paymentInKindIneligibleAmount: "",
  paymentInKindLaterIneligibleAmount: "",
  paymentInKindRequestedAmount: "",
  paymentInKindApplicationDate: "",
  lateFilingDate: "",
  isUnfiled: false,
  deathDate: DEATH,
  decedentType: "resident" as const,
  foreignAddressHeir: false,
};
function pik(items: EstateItem[], gift: PriorGift, isForProfit: boolean) {
  const r = run(items, gift, isForProfit);
  const a = inheritancePaymentInKindAssessment(r, items, { fromStart: 0, later: 0 }, undefined, {
    applicationDate: inheritancePaymentInKindApplicationDate(slice),
    deathDate: DEATH,
  });
  return { r, a, b43: inheritancePaymentInKindFilingAmount(r, items, slice) };
}
const CONFIRM = "영리법인이 받은 증여";

/** 시료 1 — 자녀 건물 10억·기타 10억 · 법인 유증 건물 3억 · 법인 사전증여 건물 6억 */
const S1 = [
  item("건물", "real_estate_building", 10 * E),
  item("대여금", "receivable", 10 * E, "k", { receivablePrincipal: 10 * E }),
  item("유증 건물", "real_estate_building", 3 * E, "c"),
];
/** 시료 2 — 자녀 집 8억·예금 2억·대여금 12억 · 법인 유증 집 2억 · 법인 사전증여 토지 9억 */
const S2 = [
  item("집", "real_estate_apartment", 8 * E),
  item("예금", "cash", 2 * E),
  item("대여금", "receivable", 12 * E, "k", { receivablePrincipal: 12 * E }),
  item("유증 집", "real_estate_apartment", 2 * E, "c"),
];
const landGift = (fp: boolean) => corpGift(9 * E, fp, { propertyCategory: "real_estate_land" });
const S3 = [
  item("건물", "real_estate_building", 13 * E),
  item("대여금", "receivable", 10 * E, "k", { receivablePrincipal: 10 * E }),
];

describe("유증받은 법인의 가산 증여 — 물납 요건·허용한도·별지9호 ㊸", () => {
  it.each([
    ["비영리", false, 677_060_000, 443_591_034],
    ["영리", true, 504_305_577, 330_407_102],
  ] as const)("시료 1 %s — 허용한도 (종전 382,686,086 / 285,042,282) · 결정세액 불변", (_n, fp, finalTax, limit) => {
    const { r, a, b43 } = pik(S1, corpGift(6 * E, fp), fp);
    expect(r.finalTax).toBe(finalTax);
    expect([a.eligible, a.allowedLimit, b43]).toEqual([true, limit, limit]);
  });

  it.each([
    ["비영리", false, 735_260_000, 423_331_515],
    ["영리", true, 577_422_433, 332_455_340],
  ] as const)("시료 2 %s — 요건 미충족(10억 대 12억) → 충족(19억 대 16.5억)", (_n, fp, finalTax, limit) => {
    const { r, a, b43 } = pik(S2, landGift(fp), fp);
    expect(r.finalTax).toBe(finalTax);
    expect([a.eligible, a.allowedLimit, b43]).toEqual([true, limit, limit]);
  });

  it.each([["비영리", false], ["영리", true]] as const)("반대 방향 %s — 사전증여가 현금이면 부동산 13억이 절반 14.5억에 못 미쳐 미충족", (_n, fp) => {
    const { a, b43 } = pik(S1, corpGift(6 * E, fp, { propertyCategory: "cash" }), fp);
    expect([a.eligible, b43]).toEqual([false, undefined]);
  });

  it.each([["비영리", false], ["영리", true]] as const)("유증 없이 증여만 받은 %s법인은 종전대로 뺀다", (_n, fp) => {
    const { r, a } = pik(S3, corpGift(6 * E, fp), fp);
    expect(r.paymentInKindGifts).toBeUndefined();
    expect(a.warnings.join("\n")).not.toContain(CONFIRM);
  });

  it("영리법인 것을 넣었을 때만 「확인 필요」를 알린다 — 요건을 못 채워도", () => {
    const warn = (fp: boolean, g: PriorGift) => pik(S1, g, fp).a.warnings.filter((w) => w.includes(CONFIRM));
    expect(warn(false, corpGift(6 * E, false))).toEqual([]);
    for (const g of [corpGift(6 * E, true), corpGift(6 * E, true, { propertyCategory: "cash" })]) {
      const [w, ...rest] = warn(true, g);
      expect(rest).toEqual([]);
      expect(w).toContain("600,000,000원");
      expect(w).toContain("확인 필요");
    }
  });

  it("2016.1.1.~2017.12.31. 신청분은 받은 사람과 관계없이 넣는 법문이라 안내하지 않는다", () => {
    const r = run(S1, corpGift(6 * E, true), true);
    const a = inheritancePaymentInKindAssessment(r, S1, { fromStart: 0, later: 0 }, undefined, { applicationDate: "2017-06-01", deathDate: DEATH });
    expect(a.warnings.join("\n")).not.toContain(CONFIRM);
  });
});
