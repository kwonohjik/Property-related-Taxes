/**
 * 물납 요건·한도 (별지9호 리뷰 묶음 F · N-49~N-53 · N-56)
 *
 * 법령·해석(2026-12-25 KoreanLaw MCP 본문):
 *  - 상증법 §73①1호 「상속재산(제13조에 따라 상속재산에 가산하는 증여재산 중 상속인 및 수유자가 받은 증여재산을 포함한다) 중 부동산과
 *    유가증권 … 의 가액이 해당 상속재산가액의 2분의 1을 초과할 것」
 *  - 기준-2018-법령해석재산-0240(2019.2.10.) — 상증령 §73①의 상속재산은 사전증여재산가액을 포함한다(한도①).
 *  - 재재산46014-66(2001.3.8.) — 「상속받은 재산」에 §15 추정상속재산은 포함하지 않는다(재삼46014-2202를 바꿈). 그래서 분모에 넣지 않고,
 *    물납액이 물납할 재산의 가액을 넘지 않게만 한다(상증령 §75① 수납가액).
 *  - 상증령 §74①2호나목 단서 「제2항제1호부터 제3호까지의 상속재산으로 상속세 물납에 충당하더라도 부족하면」, ②3호 「제6호의 재산을 제외한다」 · 재산세과-1188.
 *  - 상증령 §73①2호 「제10조제1항제1호에 따라 증명되는 금융회사등에 대한 채무의 금액을 차감한 금액」.
 *  - 적용 시기(물납 신청일): 2천만원 = 법률 제12168호 부칙 §7(2014.1.1.) · 금융재산 요건 = 법률 제13557호 부칙 §6(2016.1.1.) ·
 *    상속인·수유자 증여만 = 법률 제15224호 부칙 §7(2018.1.1., 그 전 2016.1.1.부터는 §13 증여 전부) · 한도②·§73④ = 영 제28638호 부칙 §11(2018.4.1.).
 *    비상장주식 제외 원칙 = 법률 제8828호 부칙 §9(2008.1.1. 이후 상속개시분).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  inheritancePaymentInKindApplicationDate,
  inheritancePaymentInKindAssessment,
  inheritancePaymentInKindFiling,
} from "@/lib/calc/inheritance-split-payment";
import { calcPaymentInKindAssessment } from "@/lib/tax-engine/credits/payment-in-kind";
import type { EstateItem, Heir, InheritanceTaxInput, InheritanceTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const D = "2026-03-05";
const KID = { id: "k", relation: "child", name: "자녀", birthDate: "1970-01-01" } as Heir;
const LEGATEE = { id: "g", relation: "legatee", name: "지인", birthDate: "1980-01-01" } as Heir;
const item = (id: string, category: string, v: number, x: object = {}, heirId = "k") =>
  ({ id, category, name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }], ...x }) as EstateItem;
const land = (v: number, x: object = {}, heirId = "k") => item(`토지${heirId}`, "real_estate_land", v, x, heirId);
const home = (v: number) => item("거주주택", "real_estate_apartment", v, { isHeirResidenceProperty: true });
const unlisted = (v: number) => item("비상장", "unlisted_stock", v);
const loan = (v: number) => item("대여금", "receivable", v, { receivablePrincipal: v });
const deposit = (v: number) => item("예금", "financial", v);
const gift = (v: number, x: Partial<PriorGift> = {}) =>
  ({ giftDate: "2020-05-01", isHeir: true, beneficiaryType: "heir", doneeId: "k", doneeRelation: "lineal_descendant", giftAmount: v, giftTaxPaid: 0, giftTaxBase: v - 0.5 * E, propertyCategory: "real_estate_land", ...x }) as PriorGift;

const run = (items: EstateItem[], over: Record<string, unknown> = {}, gifts: PriorGift[] = [], heirs: Heir[] = [KID]): InheritanceTaxResult => {
  const deathDate = (over.deathDate as string | undefined) ?? D;
  return calcInheritanceTax({
    decedentType: "resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0, heirs,
    preGiftsWithin10Years: gifts, deductionInput: { heirs, deathDate }, creditInput: { isFiledOnTime: true, priorGifts: gifts }, ...over,
  } as unknown as InheritanceTaxInput);
};
const slice = (over: object = {}) => ({
  paymentInKindEnabled: true, paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "", paymentInKindApplicationDate: "",
  lateFilingDate: "", isUnfiled: false, deathDate: D, decedentType: "resident" as const, foreignAddressHeir: false, ...over,
});
/** 카드와 별지9호가 같은 값을 쓰는지까지 함께 본다 */
const pik = (r: InheritanceTaxResult, items: EstateItem[], over: object = {}) => {
  const s = slice(over);
  const a = inheritancePaymentInKindAssessment(r, items, { fromStart: Number(s.paymentInKindIneligibleAmount || 0), later: Number(s.paymentInKindLaterIneligibleAmount || 0) }, undefined, {
    applicationDate: inheritancePaymentInKindApplicationDate(s), deathDate: s.deathDate,
  });
  const f = inheritancePaymentInKindFiling(r, items, s);
  expect(f?.amount).toBe(a.eligible ? a.allowedLimit : undefined);
  return { a, amount: f?.amount, note: f?.note ?? "", warnings: a.warnings.join("\n") };
};

describe("N-49 사전증여 부동산·비상장주식은 물납 재산(분자)에도 든다", () => {
  it("토지 5억 + 대여금 6억 + 자녀에게 미리 준 토지 10억 — 요건 미충족 → 충족", () => {
    const items = [land(5 * E), loan(6 * E)];
    const r = run(items, {}, [gift(10 * E)]);
    const { a, amount, note } = pik(r, items);
    expect(a.requirement).toMatchObject({ realEstateSecuritiesValue: 15 * E, halfThreshold: 10.5 * E, meetsOverHalf: true });
    expect(r.finalTax).toBe(463_660_000);
    expect(amount).toBe(331_185_714); // 463,660,000 × 15억 ÷ 21억
    expect(note).toContain("미리 증여받은 부동산 1,000,000,000원을 증여 당시 가액으로");
  });
  it("자산 종류가 현금이면 분모에만, 비어 있으면 분모에만 넣고 알린다", () => {
    const items = [land(5 * E), loan(6 * E)];
    const cash = pik(run(items, {}, [gift(10 * E, { propertyCategory: "cash" })]), items);
    expect(cash.a.requirement).toMatchObject({ realEstateSecuritiesValue: 5 * E, halfThreshold: 10.5 * E, meetsOverHalf: false });
    expect(cash.warnings).not.toContain("자산 종류를 고르지 않은");
    const none = pik(run(items, {}, [gift(10 * E, { propertyCategory: undefined })]), items);
    expect(none.amount).toBeUndefined();
    expect(none.warnings).toContain("자산 종류를 고르지 않은 사전증여 1,000,000,000원은");
  });
  it("비상장주식은 상속재산에 없고 미리 증여받은 것만 있어도 §73④ 한도까지 걸린다", () => {
    const items = [land(3 * E), loan(20 * E)];
    const { a } = pik(run(items, {}, [gift(30 * E, { propertyCategory: "unlisted_stock" })]), items);
    expect(a.requirement.realEstateSecuritiesValue).toBe(33 * E);
    expect(a.unlistedLimit).toMatchObject({ otherValue: 3 * E });
    expect(a.fillOrder[4].availableValue).toBe(30 * E);
  });
  it("미리 증여받은 상장주식은 물납 재산이 아니다(§74①2호가목)", () => {
    const items = [land(5 * E), loan(6 * E)];
    expect(pik(run(items, {}, [gift(10 * E, { propertyCategory: "listed_stock" })]), items).a.requirement.realEstateSecuritiesValue).toBe(5 * E);
  });
});

describe("N-50 추정상속재산 — 분모에 넣지 않고, 물납할 재산의 가액까지만", () => {
  it("토지 20억 + 추정상속재산 58억 — 3,091,875,000 → 토지 가액 20억", () => {
    const items = [land(20 * E)];
    const r = run(items, { presumedItems: [{ id: "p", category: "deposit", amountWithin1Y: 30 * E, amountWithin2Y: 30 * E, verifiedUseAmount: 0 }] });
    expect(r.presumedInheritanceDetail?.total).toBe(58 * E);
    const { a, amount, note, warnings } = pik(r, items);
    expect([a.estateBase, a.limit1]).toEqual([20 * E, 3_091_875_000]);
    expect(amount).toBe(20 * E);
    expect(note).toContain("물납할 수 있는 재산의 가액이 2,000,000,000원이라");
    expect(warnings).toContain("추정상속재산 5,800,000,000원은");
    expect(warnings).toContain("재재산46014-66");
  });
});

describe("N-51 비상장주식을 넣을지 — 제2항 1~3호 재산으로 부족한지만 본다", () => {
  it("거주주택 45억 + 비상장 50억 — 요건 미충족 → 3,916,375,000", () => {
    const items = [home(45 * E), unlisted(50 * E)];
    const { a, amount } = pik(run(items), items);
    expect(a.requirement).toMatchObject({ realEstateSecuritiesValue: 95 * E, meetsOverHalf: true });
    expect(amount).toBe(3_916_375_000);
  });
  it("그 밖의 유가증권(4호)도 부족 여부에 세지 않는다", () => {
    const items = [item("전환사채", "convertible_bond", 0), unlisted(50 * E)];
    const r = run(items);
    const valued = { ...r, valuationResults: r.valuationResults.map((v) => (v.estateItemId === "전환사채" ? { ...v, valuatedAmount: 45 * E } : v)) };
    expect(pik(valued, items).a.requirement.realEstateSecuritiesValue).toBe(95 * E);
  });
  it("거주주택이 아니면 지금처럼 넣지 않고 이유를 알린다 · 부적당 재산을 빼면 부족할 때는 확인 필요", () => {
    const items = [land(45 * E), unlisted(50 * E)];
    const { a, warnings } = pik(run(items), items);
    expect(a.requirement.realEstateSecuritiesValue).toBe(45 * E);
    expect(warnings).toContain("비상장주식은 물납 재산에 넣지 않았습니다");
    expect(pik(run(items), items, { paymentInKindLaterIneligibleAmount: "3000000000" }).warnings).toContain("상속 뒤에 부적당해진 재산이 부동산이면");
  });
});

describe("N-52 한도②에서 채무 행의 금융회사 채무도 뺀다", () => {
  const debt = (x: object = {}) => ({ debtItems: [{ id: "b", category: "financial", name: "은행 대출", amount: 5 * E, heirAllocations: [{ heirId: "k", amount: 5 * E }], ...x }] });
  const items = [land(30 * E), deposit(6 * E)];
  it("251,660,000 → 709,716,666 (저당 자동공제로 넣은 값과 같다)", () => {
    const r = run(items, debt());
    expect(r.finalTax).toBe(851_660_000);
    const { a, amount } = pik(r, items);
    expect(a.limit2).toBe(751_660_000);
    expect(amount).toBe(709_716_666);
    const viaMortgage = [land(30 * E, { mortgageAmount: 5 * E, deductSecuredClaimAsDebt: true, securedClaimIsFinancialDebt: true }), deposit(6 * E)];
    expect(pik(run(viaMortgage), viaMortgage).amount).toBe(709_716_666);
  });
  it("금융회사 채무가 아니라고 끈 행과 사적 채무는 빼지 않는다", () => {
    expect(pik(run(items, debt({ isFinancialDebtForDeduction: false })), items).a.limit2).toBe(run(items, debt({ isFinancialDebtForDeduction: false })).finalTax - 6 * E);
    const priv = run(items, debt({ category: "personal" }));
    expect(pik(priv, items).a.limit2).toBe(priv.finalTax - 6 * E);
  });
});

describe("N-53 물납 신청일의 규정을 쓴다", () => {
  it("2015-03-05 개시, 토지 15억 + 예금 10억 — 금융재산 요건·한도②가 없다 → 344,520,000", () => {
    const items = [land(15 * E), deposit(10 * E)];
    const { a, amount, warnings } = pik(run(items, { deathDate: "2015-03-05" }), items, { deathDate: "2015-03-05" });
    expect([a.requirement.financialApplies, a.limit2]).toEqual([false, null]);
    expect(amount).toBe(344_520_000);
    expect(warnings).toContain("법률 제13557호 부칙 §6");
  });
  it("같은 날, 토지 15억 + 예금 3억 — 22,200,000 → 268,500,000", () => {
    const items = [land(15 * E), deposit(3 * E)];
    expect(pik(run(items, { deathDate: "2015-03-05" }), items, { deathDate: "2015-03-05" }).amount).toBe(268_500_000);
  });
  it("2012-03-05 개시, 토지 6.4억 — 1천만원 초과 기준 → 15,300,000", () => {
    const items = [land(6.4 * E)];
    const { a, amount } = pik(run(items, { deathDate: "2012-03-05" }), items, { deathDate: "2012-03-05" });
    expect(a.requirement.taxThreshold).toBe(10_000_000);
    expect(amount).toBe(15_300_000);
  });
  it("경계 — 신청일 2013-12-31/2014-01-01 · 2015-12-31/2016-01-01 · 2018-03-31/2018-04-01", () => {
    const items = [land(15 * E), deposit(3 * E)];
    const r = run(items, { deathDate: "2012-03-05" });
    const at = (d: string) => pik(r, items, { deathDate: "2012-03-05", paymentInKindApplicationDate: d }).a;
    expect([at("2013-12-31").requirement.taxThreshold, at("2014-01-01").requirement.taxThreshold]).toEqual([10_000_000, 20_000_000]);
    expect([at("2015-12-31").requirement.financialApplies, at("2016-01-01").requirement.financialApplies]).toEqual([false, true]);
    expect([at("2018-03-31").limit2, at("2018-04-01").limit2]).toEqual([null, r.finalTax - 3 * E]);
  });
  it("2016.1.1.~2017.12.31. 신청분은 상속인·수유자가 아닌 사람이 받은 증여도 상속재산에 든다", () => {
    const items = [land(10 * E), loan(5 * E)];
    const son = gift(20 * E, { giftDate: "2014-05-01", isHeir: false, beneficiaryType: "legatee", doneeId: undefined, propertyCategory: "cash" });
    const r = run(items, { deathDate: "2016-06-10" }, [son]);
    const at = (d: string) => pik(r, items, { deathDate: "2016-06-10", paymentInKindApplicationDate: d }).a.estateBase;
    expect([at("2017-12-31"), at("2018-01-01"), at("2015-12-31")]).toEqual([35 * E, 15 * E, 15 * E]);
  });
  it("2008.1.1. 전 상속개시분은 비상장주식을 부족 여부와 관계없이 넣는다", () => {
    const items = [land(45 * E), unlisted(50 * E)];
    const v = (deathDate: string) => pik(run(items, { deathDate }), items, { deathDate }).a.requirement.realEstateSecuritiesValue;
    expect([v("2007-12-31"), v("2008-01-01")]).toEqual([95 * E, 45 * E]);
  });
  it("신청일 — 넣은 날 > 기한 후 신고일 > 신고기한. 지금 규정이면 시기 고지가 없다", () => {
    const date = (over: object) => inheritancePaymentInKindApplicationDate(slice(over));
    expect(date({})).toBe("2026-09-30");
    expect(date({ lateFilingDate: "2026-12-20" })).toBe("2026-12-20");
    expect(date({ lateFilingDate: "2026-12-20", paymentInKindApplicationDate: "2027-02-01" })).toBe("2027-02-01");
    const items = [land(15 * E)];
    expect(pik(run(items), items).warnings).not.toContain("물납 신청일");
  });
});

describe("N-56 수유자가 받은 사전증여도 상속재산가액(분모)에 든다", () => {
  const heirs = [KID, LEGATEE];
  const items = [land(15 * E), loan(5 * E), land(1 * E, {}, "g")];
  const g = (x: Partial<PriorGift>) => gift(15 * E, { giftDate: "2023-05-01", isHeir: false, beneficiaryType: "legatee", doneeId: "g", doneeRelation: "none", ...x } as Partial<PriorGift>);
  it("현금 15억 — 분모 21억 → 36억, 요건1 미충족", () => {
    const { a, amount } = pik(run(items, {}, [g({ propertyCategory: "cash" })], heirs), items);
    expect([a.estateBase, a.requirement.meetsOverHalf, amount]).toEqual([36 * E, false, undefined]);
  });
  it("토지 15억이면 분자에도 — 31억 ÷ 36억", () => {
    const r = run(items, {}, [g({})], heirs);
    const { a } = pik(r, items);
    expect([a.requirement.realEstateSecuritiesValue, a.estateBase, a.requirement.meetsOverHalf]).toEqual([31 * E, 36 * E, true]);
    // 상속공제에 쓰는 「상속인 증여」는 그대로
    expect(r.priorGiftToHeirTotal).toBe(0);
  });
  it("옛 이력(종류별 합계 없음)은 상속인 증여 합계로 계산한다", () => {
    const r = run(items, {}, [gift(10 * E, { propertyCategory: "cash" })], heirs);
    expect(pik({ ...r, paymentInKindGifts: undefined }, items).a.estateBase).toBe(31 * E);
  });
});

describe("1차 검토 — 시기별 비상장·상장주식과 한도의 상한", () => {
  const at = (items: EstateItem[], deathDate: string, over: object = {}, body: object = {}) =>
    pik(run(items, { deathDate, ...body }), items, { deathDate, ...over });
  it("2016.1.1. 전 신청 — 상속받은 예금으로 다 낼 수 있으면 비상장주식은 물납 재산이 아니다(서면-2015-법령해석재산-2066)", () => {
    const full = at([deposit(45 * E), unlisted(55 * E)], "2015-03-05");
    expect([full.a.requirement.realEstateSecuritiesValue, full.amount]).toEqual([0, undefined]);
    expect(full.warnings).toContain("상속받은 금융재산으로 납부세액을 모두 낼 수 있어");
    // 예금이 모자라면 넣는다
    expect(at([deposit(30 * E), unlisted(55 * E)], "2015-03-05").amount).toBe(2_060_073_529);
  });
  it("2015.2.3. 전 상속개시 — 한도① 분자에 상장·비상장주식을 모두 넣는다(법규과-992)", () => {
    const listed = (v: number) => item("상장", "listed_stock", v);
    const a = at([land(15 * E), listed(5 * E)], "2012-03-05");
    expect([a.a.requirement.realEstateSecuritiesValue, a.amount]).toEqual([15 * E, 394_200_000]);
    expect(a.warnings).toContain("한도①의 분자에는 상장주식과 비상장주식을 모두 넣었습니다");
    expect(at([land(55 * E), unlisted(40 * E)], "2012-03-05").amount).toBe(3_633_750_000);
    expect(at([land(15 * E), listed(5 * E)], "2015-02-03").amount).toBe(295_650_000); // 15/20
    // 영 제28638호 부칙 §11은 §73① 전부를 2018.4.1. 이후 신청분부터 바꾼다 — 상속개시가 그 전이어도 새 분자(55/95)
    const old = (d: string) => at([land(55 * E), unlisted(40 * E)], "2012-03-05", { paymentInKindApplicationDate: d }).amount;
    expect([old("2018-03-31"), old("2018-04-01")]).toEqual([3_633_750_000, 2_103_750_000]);
    expect(at([land(55 * E), unlisted(40 * E)], "2012-03-05", { isUnfiled: true }).amount).toBe(2_103_750_000);
  });
  it("부족한지 — 2015.2.3. 전 상속개시는 물납할 수 있는 세액과 견주고, 그 뒤는 납부세액과 견주되 알린다", () => {
    const items = [land(35 * E), unlisted(20 * E), loan(45 * E)];
    expect(at(items, "2012-03-05").a).toMatchObject({ unlistedIncluded: false, eligible: false });
    const now = at(items, "2026-03-05");
    expect([now.a.unlistedIncluded, now.amount]).toEqual([true, 2_287_381_250]);
    expect(now.warnings).toContain("부족하다고 보아 넣었지만");
    expect(at([land(3 * E), unlisted(30 * E), loan(20 * E)], "2026-03-05").warnings).not.toContain("부족하다고 보아 넣었지만");
  });
  it("2013.2.15. 전 신청 — 상장주식만 상속받았으면 상장주식도 물납 재산이다", () => {
    const only = [item("상장", "listed_stock", 30 * E)];
    expect(at(only, "2009-03-05").amount).toBe(run(only, { deathDate: "2009-03-05" }).finalTax);
    expect(at(only, "2012-03-05", { paymentInKindApplicationDate: "2013-02-15" }).amount).toBeUndefined();
    expect(at([...only, loan(1 * E)], "2009-03-05").a.requirement.realEstateSecuritiesValue).toBe(0);
    expect(at(only, "2009-03-05").a.fillOrder[1].availableValue).toBe(30 * E);
    // 다른 재산이 있는지는 비과세·출연액을 빼기 전으로 본다
    const give = { exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 5 * E }] };
    expect(at(only, "2012-03-05", {}, give).amount).toBe(574_200_000);
    expect(at([...only, loan(5 * E)], "2012-03-05", {}, give).amount).toBeUndefined();
  });
  it("비과세·출연 재산이 있어도 물납액은 납부세액을 넘지 않는다 — 689,040,000 → 574,200,000", () => {
    const give = { exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 5 * E }] };
    const r = at([land(30 * E)], "2015-03-05", {}, give);
    expect([r.a.limit1, r.amount, r.a.cappedByTax]).toEqual([689_040_000, 574_200_000, true]);
    expect(at([land(30 * E), loan(10 * E)], "2026-03-05", {}, give).note).toContain("비과세·공익법인 출연 재산이 어느 재산인지");
  });
  it("무신고는 신고기한에 신청한 것으로 보지 않는다 — 현행 규정 + 신청일을 넣으라는 고지", () => {
    const items = [land(15 * E), deposit(3 * E)];
    const noCredit = { creditInput: { isFiledOnTime: false } };
    const none = at(items, "2017-08-10", { isUnfiled: true }, noCredit);
    expect(none.amount).toBe(58_000_000);
    expect(none.warnings).toContain("신고하지 않아 물납 신청일을 알 수 없으므로");
    expect(at(items, "2017-08-10", {}, noCredit).amount).toBe(298_333_333);
    expect(at(items, "2017-08-10", { isUnfiled: true, paymentInKindApplicationDate: "2018-03-31" }, noCredit).amount).toBe(298_333_333);
    expect(at(items, "2026-03-05", { isUnfiled: true }).warnings).not.toContain("신고하지 않아");
  });
  it("비거주자의 무담보 은행 채무는 과세가액에서 빼지 않으므로 한도②에서도 세지 않는다", () => {
    const items = [land(30 * E), deposit(6 * E)];
    const debts = { decedentType: "non_resident", debtItems: [{ id: "b", category: "financial", name: "은행 대출", amount: 5 * E, heirAllocations: [{ heirId: "k", amount: 5 * E }] }] };
    const r = run(items, debts);
    expect(r.deductedBeforeAggregation).toBe(0);
    expect(pik(r, items, { decedentType: "non_resident" }).amount).toBe(r.finalTax - 6 * E);
  });
});

describe("1차 검토 — 고지가 계산과 맞는다", () => {
  it("비상장주식을 넣지 않았으면 사전증여 비상장주식을 「넣었습니다」라고 하지 않는다", () => {
    const items = [land(45 * E), loan(1 * E)];
    const { a, amount, note, warnings } = pik(run(items, {}, [gift(10 * E, { propertyCategory: "unlisted_stock" })]), items);
    expect([a.unlistedIncluded, a.unlistedLimit, amount]).toEqual([false, undefined, 1_627_131_696]);
    expect(a.fillOrder[4]).toMatchObject({ availableValue: 0, note: "물납 재산 아님(상증령 §74①2호나목)" });
    expect(note).not.toContain("비상장주식");
    expect(warnings).toContain("비상장주식은 물납 재산에 넣지 않았습니다");
  });
  it("사전증여 현금은 한도②에서 빼지 않는다(조심2019서2086) — 고지도 없다", () => {
    const items = [land(20 * E), deposit(3 * E)];
    const r = run(items, {}, [gift(5 * E, { propertyCategory: "cash" })]);
    const { a, note } = pik(r, items);
    expect(a.limit2).toBe(r.finalTax - 3 * E);
    expect(note).toBe("");
  });
  it("2016.1.1. 전 신청분은 당시 없던 조문을 근거로 적지 않는다", () => {
    const items = [land(20 * E), loan(3 * E)];
    const { note } = pik(run(items, { deathDate: "2015-03-05" }, [gift(10 * E, { giftDate: "2010-05-01" })]), items, { deathDate: "2015-03-05" });
    expect(note).toContain("재산세제과-772");
    expect(note).not.toContain("§73①1호");
    expect(note).not.toContain("§75②");
  });
  it("종류를 고르지 않은 사전증여는 카드에 한 번, 요건을 갖추면 ㊸ 주석에도 싣는다", () => {
    const items = [unlisted(60 * E)];
    const { note, warnings } = pik(run(items, {}, [gift(5 * E, { propertyCategory: undefined })]), items);
    expect(note).toContain("자산 종류를 고르지 않은 사전증여 500,000,000원은");
    expect(warnings.split("자산 종류를 고르지 않은")).toHaveLength(2);
  });
  it("허용한도가 0원이면 「넘는 세액도 허가」라고 하지 않는다", () => {
    const zero = [land(30 * E), item("상장", "listed_stock", 25 * E)];
    expect(pik(run(zero), zero)).toMatchObject({ amount: 0, warnings: expect.not.stringContaining("§73②") });
    const some = [land(30 * E), loan(10 * E)];
    expect(pik(run(some), some).warnings).toContain("§73②");
    const all = [land(15 * E)]; // 허용한도 = 납부세액 전액
    expect(pik(run(all), all).warnings).not.toContain("§73②");
  });
});

describe("관리·처분 부적당 재산 — 처음부터(§71)와 상속 뒤(§73③)를 나눈다", () => {
  const items = [land(20 * E), loan(10 * E)];
  const run8 = (over: object) => pik(run(items), items, over);
  it("처음부터 부적당 8억 — 절반 판정에서도 빼서 요건 미충족(조심2018서2437) · 확인 필요로 알린다", () => {
    const { a, amount, warnings } = run8({ paymentInKindIneligibleAmount: String(8 * E) });
    expect(a.requirement).toMatchObject({ realEstateSecuritiesValue: 12 * E, halfThreshold: 15 * E, meetsOverHalf: false });
    expect(amount).toBeUndefined();
    expect(warnings).toContain("조심2018서2437");
    expect(warnings).toContain("국심2004서4716");
    expect(warnings).not.toContain("절반 판정에서는 빼지 않았습니다");
  });
  it("상속 뒤 부적당 8억 — 절반 판정에서는 빼지 않고 한도에서만 뺀다", () => {
    const { a, amount, warnings } = run8({ paymentInKindLaterIneligibleAmount: String(8 * E) });
    expect(a.requirement).toMatchObject({ realEstateSecuritiesValue: 20 * E, meetsOverHalf: true });
    expect(amount).toBe(325_144_000); // 812,860,000 × 12억 ÷ 30억
    expect(warnings).toContain("절반 판정에서는 빼지 않았습니다(상증령 §73③)");
    expect(warnings).not.toContain("조심2018서2437");
  });
  it("둘 다 — 처음부터 3억은 요건·한도에서, 상속 뒤 5억은 한도에서만", () => {
    const { a, amount } = run8({ paymentInKindIneligibleAmount: String(3 * E), paymentInKindLaterIneligibleAmount: String(5 * E) });
    expect([a.requirement.realEstateSecuritiesValue, amount]).toEqual([17 * E, 325_144_000]);
  });
  it("상속 뒤 전부 부적당이면 요건은 갖추지만 물납할 금액이 없고, 충당순서 표는 빼기 전이라고 적는다", () => {
    const { a, amount, warnings } = run8({ paymentInKindLaterIneligibleAmount: String(20 * E) });
    expect([a.eligible, a.allowedLimit, amount]).toEqual([true, 0, 0]);
    expect(warnings).toContain("충당순서 표의 금액은 부적당 재산을 빼기 전입니다");
  });
  const assets = (x: object) => ({
    realEstateValue: 0, eligibleSecuritiesValue: 0, governmentBondValue: 0, unlistedStockValue: 0, tradableListedValue: 0,
    restrictedListedValue: 0, grossFinancialValue: 0, financialInstitutionDebt: 0, heirResidenceValue: 0,
    unlistedStockNetOfSecured: 0, heirResidenceNetOfSecured: 0, ineligibleManagementValue: 0, laterIneligibleValue: 0, ...x,
  });
  it("서면-2015-상속증여-0794 — 처음부터 부적당한 부동산을 빼면 부족하므로 비상장주식을 넣는다", () => {
    const r = calcPaymentInKindAssessment({
      finalTax: 98 * E, grossEstateValue: 292 * E, exemptAmount: 0, priorGiftToHeirTotal: 0, taxableEstateValue: 292 * E,
      applicationDate: "2026-08-31", deathDate: "2026-01-01",
      assets: assets({ realEstateValue: 128 * E, unlistedStockValue: 142 * E, unlistedStockNetOfSecured: 142 * E, grossFinancialValue: 22 * E, ineligibleManagementValue: 98 * E }),
    });
    expect([r.unlistedIncluded, r.requirement.realEstateSecuritiesValue, r.eligible]).toEqual([true, 172 * E, true]);
    // 비상장주식 한도 0 + 남은 부동산 30억 — 부적당액을 비상장주식에서 먼저 빼면 128억이 남아 있는 것처럼 된다
    expect([r.unlistedLimit?.otherValue, r.allowedLimit]).toEqual([30 * E, 30 * E]);
    expect(r.warnings.join("\n")).toContain("서면-2015-상속증여-0794");
    expect(r.limitNotices.join(" ")).toContain("비상장주식이 아닌 재산에서 뺀 것으로");
  });
  it("부적당 가액이 비상장주식 아닌 재산보다 크면 넘는 금액은 비상장주식에서 뺐다고 적는다", () => {
    const r = calcPaymentInKindAssessment({
      finalTax: 812_860_000, grossEstateValue: 40 * E, exemptAmount: 0, priorGiftToHeirTotal: 0, taxableEstateValue: 30 * E,
      deathDate: "2026-03-05", applicationDate: "2026-09-30",
      assets: assets({ realEstateValue: 10 * E, unlistedStockValue: 30 * E, unlistedStockNetOfSecured: 30 * E, ineligibleManagementValue: 15 * E }),
    });
    expect([r.allowedLimit, r.unlistedLimit?.capParts.excludedUnlisted]).toEqual([312_860_000, 5 * E]); // 812,860,000 − (15억 − 10억)
    expect(r.limitNotices.join(" ")).toContain("먼저 빼고, 넘는 금액은 비상장주식에서 뺀 것으로");
    expect(r.warnings.join("\n")).toContain("상속인 거주 주택·그 밖의 유가증권이면");
  });
  it("비상장주식이 물납 재산에 없는데 부적당 가액을 넣었으면 어디에서 뺐는지 알린다", () => {
    const list = [land(20 * E), unlisted(10 * E)];
    const { a, warnings } = pik(run(list), list, { paymentInKindIneligibleAmount: String(10 * E) });
    expect([a.unlistedIncluded, a.requirement.realEstateSecuritiesValue]).toEqual([false, 10 * E]);
    expect(warnings).toContain("물납 재산에 들지 않는 비상장주식의 것이면 그 칸에서 빼세요");
    expect(pik(run(list), list).warnings).not.toContain("그 칸에서 빼세요");
  });
  it("상속증여세과-636 사례 — 상속 뒤 증여한 3억은 69/115에는 들고 한도에서는 빠진다(37.3억)", () => {
    const r = calcPaymentInKindAssessment({
      finalTax: 65 * E, grossEstateValue: 115 * E, exemptAmount: 0, priorGiftToHeirTotal: 0, taxableEstateValue: 115 * E,
      applicationDate: "2013-12-31", deathDate: "2012-06-03",
      assets: assets({ realEstateValue: 3 * E, unlistedStockValue: 66 * E, unlistedStockNetOfSecured: 66 * E, grossFinancialValue: 46 * E, laterIneligibleValue: 3 * E }),
    });
    expect(r.requirement).toMatchObject({ realEstateSecuritiesValue: 69 * E, halfThreshold: 57.5 * E, meetsOverHalf: true });
    expect([r.eligible, r.allowedLimit]).toEqual([true, 3_730_434_782]);
  });
});
