/**
 * 비상장주식 물납 한도(상증령 §73④)를 별지9호 ㊸에 반영 (리뷰 묶음 F · N-08, 사용자 결정 Q-2 = 자동 상한)
 *
 * 법령(2026-12-25 KoreanLaw MCP 본문):
 *  - §73④ 「제1항 및 제2항에도 불구하고 … 비상장주식등으로 물납할 수 있는 납부세액은 상속세 납부세액에서 상속세 과세가액[비상장주식등과
 *    상속개시일 현재 상속인이 거주하는 주택 및 그 부수토지의 가액 … 을 차감한 금액]을 차감한 금액을 초과할 수 없다.」
 *  - 대통령령 제28638호 부칙 §11 「제73조제1항 및 제4항의 개정규정은 2018년 4월 1일 이후 물납을 신청하는 경우부터 적용한다.」
 *  - §74② 충당순서 — 비상장주식(5호)은 국채·상장 단서·부동산·그 밖의 유가증권 다음이다.
 *  - 사전-2019-법령해석재산-0284(2019.6.28.) — 과세가액에서 차감하는 비상장주식등에는 상속인에게 증여해 가산한 사전증여재산가액이 포함된다.
 *  - 기획재정부 재산세제과-772(2015.11.20.) — 가산한 사전증여재산가액은 §73①의 상속받은 재산. 상증령 §75② 수납가액 = 상속개시일 현재 평가액.
 *  - 조심2020서0749 — 비상장주식 한도도 물납가능한 비상장주식을 기준으로 한다.
 * 다른 충당 재산 가액을 ④ 한도에 더해 ㊸ 상한으로 보는 방법을 직접 다룬 해석례는 찾지 못했다 → 「확인 필요」 고지.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  inheritancePaymentInKindApplicationDate,
  inheritancePaymentInKindAssessment,
  inheritancePaymentInKindFiling,
  inheritancePaymentInKindFilingAmount,
  inheritanceSplitPaymentFilingAmount,
} from "@/lib/calc/inheritance-split-payment";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { calcPaymentInKindAssessment } from "@/lib/tax-engine/credits/payment-in-kind";
import { calcSecuritiesAcceptance } from "@/lib/tax-engine/credits/payment-in-kind-acceptance";
import type { EstateItem, Heir, InheritanceTaxInput, InheritanceTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const KID = { id: "k", relation: "child", name: "자녀", birthDate: "1970-01-01" } as Heir;
const item = (id: string, category: string, v: number, extra: object = {}) =>
  ({ id, category, name: id, marketValue: v, heirAllocations: [{ heirId: "k", amount: v }], ...extra }) as EstateItem;
const unlisted = (v: number) => item("비상장", "unlisted_stock", v);
const land = (v: number, extra: object = {}) => item("토지", "real_estate_land", v, extra);
const loan = (v: number) => item("대여금", "receivable", v, { receivablePrincipal: v });

type GiftOver = Partial<PriorGift>;
const gift = (over: GiftOver = {}) =>
  ({ giftDate: "2021-05-01", giftAmount: 10 * E, giftTaxPaid: 0, doneeId: "k", isHeir: true, beneficiaryType: "heir", doneeRelation: "lineal_descendant", ...over }) as PriorGift;
const LEGATEE = { id: "g", relation: "legatee", name: "손녀", birthDate: "1998-01-01" } as Heir;
const SIBLING = { id: "s", relation: "sibling", name: "동생", birthDate: "1960-01-01" } as Heir;
function run(items: EstateItem[], deathDate = "2026-05-12", gifts: PriorGift[] = [], over: object = {}): InheritanceTaxResult {
  return calcInheritanceTax({
    decedentType: "resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: gifts, heirs: [KID], deductionInput: { heirs: [KID], deathDate }, creditInput: { isFiledOnTime: true, priorGifts: gifts }, ...over,
  } as unknown as InheritanceTaxInput);
}
const slice = (over: object = {}) => ({
  paymentInKindEnabled: true, paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "",
  paymentInKindApplicationDate: "", lateFilingDate: "", isUnfiled: false, deathDate: "2026-05-12",
  decedentType: "resident" as const, foreignAddressHeir: false, ...over,
});
const b43 = (items: EstateItem[], over: object = {}) => {
  const s = slice(over);
  return inheritancePaymentInKindFilingAmount(run(items, s.deathDate), items, s);
};
const assess = (items: EstateItem[], over: object = {}, ineligible = 0) => {
  const s = slice(over);
  return inheritancePaymentInKindAssessment(run(items, s.deathDate), items, { fromStart: ineligible, later: 0 }, undefined, { applicationDate: inheritancePaymentInKindApplicationDate(s), deathDate: s.deathDate });
};
const assessResult = (r: InheritanceTaxResult, items: EstateItem[], ineligible = 0) =>
  inheritancePaymentInKindAssessment(r, items, { fromStart: ineligible, later: 0 }, undefined, { applicationDate: inheritancePaymentInKindApplicationDate(slice()), deathDate: "2026-05-12" });
const capNotice = (w: string[]) => w.filter((x) => x.includes("비상장주식 한도"));

describe("㊸ = min(한도①, 한도②, 다른 충당 재산 + §73④)", () => {
  it("비상장 40억 + 대여금 15억 — 1,437,363,636 → 481,375,000", () => {
    expect(b43([unlisted(40 * E), loan(15 * E)])).toBe(481_375_000);
  });
  it("비상장 30억 + 토지 3억 + 대여금 20억 — 1,170,176,886 → 토지 3억만", () => {
    expect(b43([unlisted(30 * E), land(3 * E), loan(20 * E)])).toBe(300_000_000);
  });
  it("비상장주식이 없으면 그대로", () => {
    const items = [land(40 * E), loan(15 * E)];
    const r = assess(items);
    expect(b43(items)).toBe(Math.min(r.limit1, r.limit2!));
    expect([r.unlistedLimit, capNotice(r.warnings)]).toEqual([undefined, []]);
  });
  it("한도가 걸리지 않으면 금액도 고지도 그대로 — 비상장만 상속", () => {
    const r = assess([unlisted(50 * E)]);
    expect(r.allowedLimit).toBe(Math.min(r.limit1, r.limit2!));
    expect(capNotice(r.warnings)).toEqual([]);
  });
  it("희망액도 새 한도로 조정된다", () => {
    expect(b43([unlisted(40 * E), loan(15 * E)], { paymentInKindRequestedAmount: "1,000,000,000" })).toBe(481_375_000);
    expect(b43([unlisted(40 * E), loan(15 * E)], { paymentInKindRequestedAmount: "100,000,000" })).toBe(100_000_000);
  });
});

describe("고지", () => {
  it("한도가 걸리면 근거·구성·확인 필요를 알린다", () => {
    const [w, ...rest] = capNotice(assess([unlisted(30 * E), land(3 * E), loan(20 * E)]).warnings);
    expect(rest).toEqual([]);
    expect(w).toContain("상증령 §73④");
    expect(w).toContain("비상장주식으로는 물납할 수 없어, 비상장주식이 아닌 물납 재산 300,000,000원을 한도로");
    expect(w).toContain("확인 필요");
  });
  it("물납할 다른 재산이 없으면 §73④ 한도가 그대로 답이라 「확인 필요」를 달지 않는다", () => {
    const [w] = capNotice(assess([unlisted(40 * E), loan(15 * E)]).warnings);
    expect(w).toContain("비상장주식으로는 481,375,000원까지만 물납할 수 있습니다.");
    expect(w).not.toContain("확인 필요");
  });
  it("두 금액이 모두 있으면 더한 금액이라고 적는다 — 비상장 40억 + 토지 2억 + 대여금 13억", () => {
    const items = [unlisted(40 * E), land(2 * E), loan(13 * E)];
    const r = assess(items);
    expect(r.unlistedLimit).toMatchObject({ otherValue: 2 * E, unlistedCap: 481_375_000, total: 681_375_000, binding: true });
    expect(b43(items)).toBe(681_375_000);
    expect(capNotice(r.warnings)[0]).toContain("비상장주식으로는 481,375,000원까지만 물납할 수 있어, 비상장주식이 아닌 물납 재산 200,000,000원과 더한 금액을 한도로");
  });
  it("별지9호 ㊸ 주석 — 한도가 금액을 정했을 때만", () => {
    const items = [unlisted(40 * E), loan(15 * E)];
    const r = run(items);
    const f = inheritancePaymentInKindFiling(r, items, slice())!;
    const row = (note?: string) => buildFilingForm9Data(r, [KID], "2026-05-12", undefined, undefined, undefined, f.amount, undefined, note).rightRows.find((x) => x.number === "㊸")!;
    expect(row(f.note)).toMatchObject({ amount: 481_375_000, note: expect.stringContaining("상증령 §73④") });
    expect(inheritancePaymentInKindFiling(r, items, slice({ paymentInKindRequestedAmount: "100,000,000" }))).toEqual({ amount: 100_000_000 });
  });
  it("관리·처분 부적당 제외액은 비상장주식부터 뺀 것으로 보고, 남으면 다른 재산에서 뺀다", () => {
    const items = [unlisted(30 * E), land(3 * E), loan(20 * E)];
    // 1억은 비상장에서 — 토지 3억 그대로. 31억이면 비상장 30억을 넘은 1억을 토지에서
    expect(assess(items, {}, 1 * E).unlistedLimit).toMatchObject({ otherValue: 3 * E, total: 3 * E });
    expect(assess(items, {}, 31 * E).unlistedLimit).toMatchObject({ otherValue: 2 * E, total: 2 * E });
    // 물납할 수 없는 비상장주식은 §73④ 금액에서도 뺀다 — 481,375,000 − 1억
    const only = assess([unlisted(40 * E), loan(15 * E)], {}, 1 * E);
    expect(only.unlistedLimit).toMatchObject({ unlistedCap: 381_375_000, capParts: { excludedUnlisted: 1 * E } });
    // 물납 재산이 비상장주식뿐이면 「다른 재산이면 더 적다」고 하지 않는다
    expect(only.warnings.join("\n")).toContain("부적당 재산은 비상장주식 한도에서도 뺐습니다.");
    expect(only.warnings.join("\n")).not.toContain("부동산 등 다른 재산이면");
    expect(assess([unlisted(40 * E), loan(15 * E)], {}, 10 * E).allowedLimit).toBe(0);
    expect(capNotice(assess(items, {}, 1 * E).warnings).join("\n")).toContain("어느 재산인지");
    expect(capNotice(assess(items).warnings).join("\n")).not.toContain("어느 재산인지");
  });
});

describe("적용 시기 — 2018.4.1. 이후 물납 신청분", () => {
  const items = [unlisted(40 * E), loan(15 * E)];
  it("신고기한이 2018.4.1. 전이면 적용하지 않고, 이후면 적용한다", () => {
    expect(assess(items, { deathDate: "2017-08-10" }).unlistedLimit).toBeUndefined(); // 기한 2018-02-28
    // 2018-03-31(토) → 국세기본법 §5①로 2018-04-02 — 신고서 ㊺ 주석과 같은 날로 본다
    expect(assess(items, { deathDate: "2017-09-10" }).unlistedLimit).toBeDefined();
    expect(assess(items, { deathDate: "2017-08-10", foreignAddressHeir: true }).unlistedLimit).toBeDefined(); // 9개월 → 2018-05-31
  });
  it("적용하지 않는 시기에는 충당순서 주의에도 §73④를 적지 않는다", () => {
    expect(assess(items, { deathDate: "2017-08-10" }).fillOrder[4].note).toBe("최후순위·관리처분 부적당 주의(§71②)");
    expect(assess(items).fillOrder[4].note).toContain("§73④ 한도");
  });
  it("물납 신청일을 넣으면 그날로 판정한다", () => {
    const on = { deathDate: "2017-08-10" };
    expect(assess(items, { ...on, paymentInKindApplicationDate: "2018-04-01" }).unlistedLimit).toBeDefined();
    expect(assess(items, { ...on, paymentInKindApplicationDate: "2018-03-31" }).unlistedLimit).toBeUndefined();
  });
  it("시기 때문에 적용하지 않으면 그 사실을 알린다", () => {
    const w = assess(items, { deathDate: "2017-08-10" }).warnings.join("\n");
    expect(w).toContain("2018. 4. 1. 이후 물납을 신청하면");
  });
});

describe("사전증여 — 상속인이 미리 증여받은 재산", () => {
  const items = [unlisted(40 * E), loan(15 * E)];
  const withGift = (over: GiftOver) => {
    const r = run(items, "2026-05-12", [gift(over)]);
    return { r, a: assessResult(r, items), amount: inheritancePaymentInKindFilingAmount(r, items, slice()) };
  };
  it("비상장주식 10억 — 과세가액에서 함께 빼 ㊸ 966,375,000 (빼지 않으면 0)", () => {
    const { r, a, amount } = withGift({ propertyCategory: "unlisted_stock" });
    expect([r.finalTax, r.taxableEstateValue]).toEqual([2_461_375_000, 6_495_000_000]);
    expect(a.unlistedLimit).toMatchObject({ otherValue: 0, unlistedCap: 966_375_000 });
    expect(amount).toBe(966_375_000);
    expect(a.warnings.join("\n")).toContain("미리 증여받은 비상장주식 1,000,000,000원도");
    // 카드가 적는 산식 항으로 다시 셈하면 표시한 한도가 나온다
    const p = a.unlistedLimit!.capParts;
    expect(p.finalTax - (p.taxableEstateValue - p.unlistedStock - p.giftUnlistedStock - p.heirResidence) - p.excludedUnlisted).toBe(966_375_000);
  });
  it("사전-2019-법령해석재산-0284 사실관계(백만원) — 비상장 한도 7,366", () => {
    const M = 1_000_000;
    const assets = {
      realEstateValue: 672 * M, heirResidenceValue: 672 * M, heirResidenceNetOfSecured: 672 * M, unlistedStockValue: 70_110 * M, unlistedStockNetOfSecured: 70_110 * M,
      tradableListedValue: 642 * M, grossFinancialValue: 5_254 * M, eligibleSecuritiesValue: 0, governmentBondValue: 0, restrictedListedValue: 0,
      financialInstitutionDebt: 0, ineligibleManagementValue: 0, laterIneligibleValue: 0,
    };
    const base = { finalTax: 14_168 * M, grossEstateValue: 76_978 * M, exemptAmount: 0, priorGiftToHeirTotal: 11_036 * M, taxableEstateValue: 88_014 * M, assets };
    expect(calcPaymentInKindAssessment({ ...base, gifts: { unlistedStock: 10_430 * M, realEstate: 0, unknownType: 0 } }).unlistedStockCap).toBe(7_366 * M);
    expect(calcPaymentInKindAssessment(base).unlistedStockCap).toBe(0);
  });
  it("토지 10억 — 물납할 수 있는 다른 재산에 넣고 증여 당시 가액임을 알린다", () => {
    const { a, amount } = withGift({ propertyCategory: "real_estate_land" });
    expect(a.unlistedLimit).toMatchObject({ otherValue: 10 * E, unlistedCap: 0 });
    expect(a.fillOrder[2]).toMatchObject({ availableValue: 10 * E, note: "사전증여 1,000,000,000원 포함(증여 당시 가액)" });
    expect(amount).toBe(10 * E);
    expect(a.warnings.join("\n")).toContain("미리 증여받은 부동산 1,000,000,000원을 증여 당시 가액으로");
    expect(a.warnings.join("\n")).toContain("확인 필요");
  });
  it("자산 종류를 고르지 않으면 반영하지 못했다고 알린다", () => {
    const { a } = withGift({});
    expect(a.unlistedLimit).toMatchObject({ otherValue: 0, unlistedCap: 0 });
    expect(a.warnings.join("\n")).toContain("자산 종류를 고르지 않은 사전증여 1,000,000,000원은");
  });
  it("현금·분양권은 물납 재산이 아니고, 상속인·수유자가 아닌 사람과 합산 기간이 지난 증여는 세지 않는다", () => {
    const echo = (over: GiftOver) => run(items, "2026-05-12", [gift(over)]).paymentInKindGifts;
    const none = { total: 10 * E, unlistedStock: 0, realEstate: 0, unknownType: 0 };
    expect(echo({ propertyCategory: "cash" })).toMatchObject(none);
    expect(echo({ propertyCategory: "real_estate_acquisition_right" })).toMatchObject(none);
    const land = { propertyCategory: "real_estate_land" } as const;
    expect(echo({ ...land, giftDate: "2016-05-11" })).toBeUndefined();
    expect(echo({ ...land, giftDate: "2016-05-12" })).toMatchObject({ realEstate: 10 * E });
    expect(echo({ ...land, isHeir: false, beneficiaryType: undefined, doneeId: undefined, giftDate: "2023-05-01" })).toBeUndefined();
    // 「상속인에게 증여」를 끈 행(사위 등)과 후순위 형제는 beneficiaryType이 "legatee"여도 수유자가 아니다 — 유증받은 수유자 카드를 고른 행만
    //   (유증이 없으면 수유자가 아니다 — 상증법 §2 5호, 사용자 결정 2026-12-28)
    const bequest = item("유증", "cash", 1 * E, { heirAllocations: [{ heirId: "g", amount: 1 * E }] });
    const echoOf = (doneeId: string | undefined, estate = items) =>
      run(estate, "2026-05-12", [gift({ ...land, isHeir: false, beneficiaryType: "legatee", doneeId, giftDate: "2023-05-01" })], { heirs: [KID, LEGATEE, SIBLING], deductionInput: { heirs: [KID, LEGATEE, SIBLING] } }).paymentInKindGifts;
    expect(echoOf(undefined)).toBeUndefined();
    expect(echoOf("s")).toBeUndefined();
    expect(echoOf("g")).toBeUndefined();
    expect(echoOf("g", [...items, bequest])).toMatchObject({ realEstate: 10 * E });
  });
});

describe("다른 물납 재산의 종류", () => {
  it("전환사채·국채·처분 제한 상장주식도 ③에 넣는다", () => {
    const items = [
      unlisted(30 * E), loan(20 * E), item("전환사채", "convertible_bond", 0), item("국채", "financial", 0, { isGovernmentBond: true }),
      item("신규상장", "listed_stock", 0, { isNewlyListedDisposalRestricted: true }),
    ];
    const r = run(items);
    const value: Record<string, number> = { 전환사채: 1 * E, 국채: 2 * E, 신규상장: 3 * E };
    // 종류 분류만 본다 — 평가액은 직접 넣는다(과세가액·세액은 그대로)
    const valued = { ...r, valuationResults: r.valuationResults.map((x) => ({ ...x, valuatedAmount: value[x.estateItemId] ?? x.valuatedAmount })) };
    expect(assessResult(valued, items).unlistedLimit!.otherValue).toBe(6 * E);
  });
  it("비과세·출연 재산이 있으면 빼지 않았다고 알린다", () => {
    const items = [unlisted(30 * E), land(5 * E), loan(20 * E)];
    const r = run(items, "2026-05-12", [], { exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 5 * E }] });
    expect(r.exemptAmount).toBe(5 * E);
    expect(assessResult(r, items).warnings.join("\n")).toContain("비과세·공익법인 출연 재산이 어느 재산인지");
    const none = [unlisted(30 * E), loan(20 * E)];
    const zero = assessResult(run(none, "2026-05-12", [], { exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 5 * E }] }), none);
    expect([zero.allowedLimit, zero.warnings.join("\n").includes("비과세·공익법인 출연")]).toEqual([0, false]);
  });
  it("물납 요건을 못 채우면 한도 고지를 내지 않는다", () => {
    const r = assess([unlisted(10 * E), land(1 * E), loan(30 * E)]);
    expect([r.eligible, r.unlistedLimit?.binding]).toEqual([false, true]);
    expect(capNotice(r.warnings)).toEqual([]);
  });
});

describe("유가증권 수납가액 — 비상장주식으로 낼 수 있는 금액", () => {
  const base = {
    applicationDate: "2026-11-30", requestedTax: 4_391_375_000, shares: 100_000, baseTotalValue: 100 * E,
    noticeUnitValue: 5_000, declineReasonApplies: true, otherEstateValue: 15 * E,
  };
  it("미달 세액은 물납신청세액 전체로 재고, 주식 수만 한도로 줄인다", () => {
    const r = calcSecuritiesAcceptance({ ...base, payableByStock: 3_391_375_000 });
    expect([r.shortfallAddition, r.acceptanceTotalValue]).toEqual([2_391_375_000, 2_891_375_000]);
    expect(calcSecuritiesAcceptance(base)).toMatchObject({ shortfallAddition: 2_391_375_000 });
    const plain = { ...base, declineReasonApplies: false };
    expect(calcSecuritiesAcceptance(plain).sharesToPay).toBe(43_913);
    expect(calcSecuritiesAcceptance({ ...plain, payableByStock: 3_391_375_000 })).toMatchObject({ sharesToPay: 33_913, remainingTax: 75_000 });
    expect(calcSecuritiesAcceptance({ ...plain, payableByStock: 0 })).toMatchObject({ sharesToPay: 0, remainingTax: 0 });
  });
});

describe("분납 — 신고기한 9개월이면 분납 신설(2001.1.1.) 뒤", () => {
  it("2000-05-20 개시: 6개월(2000-11-20)이면 분납 없음, 9개월(2001-02-20)이면 있음", () => {
    const s = (foreignAddressHeir: boolean) => ({ installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "", deathDate: "2000-05-20", decedentType: "resident" as const, foreignAddressHeir });
    expect(inheritanceSplitPaymentFilingAmount(50_000_000, s(false))).toBeUndefined();
    expect(inheritanceSplitPaymentFilingAmount(50_000_000, s(true))).toBeGreaterThan(0);
  });
});
