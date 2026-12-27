/**
 * 물납 요건·한도(리뷰 묶음 F) — 물납 카드·입력 화면·⑧·별지9호 ㊸ 주석
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { PaymentInKindInputSection } from "@/components/calc/inheritance/PaymentInKindInputSection";
import { GiftRowBesshiSection } from "@/components/calc/prior-gift/GiftRowBesshiSection";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { validateInheritanceSplitPaymentForResult } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const E = 100_000_000;
const KID = { id: "k", relation: "child", name: "딸", birthDate: "1970-05-05" } as Heir;
const item = (id: string, category: string, v: number, x: object = {}) =>
  ({ id, category, name: id, marketValue: v, heirAllocations: [{ heirId: "k", amount: v }], ...x }) as EstateItem;
const LAND = item("토지", "real_estate_land", 15 * E);
const DEPOSIT = item("예금", "financial", 3 * E);
const run = (items: EstateItem[], deathDate: string, over: object = {}) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate, heirs: [KID], estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], deductionInput: { heirs: [KID], deathDate }, creditInput: { isFiledOnTime: true }, ...over,
  } as unknown as InheritanceTaxInput);
const view = (items: EstateItem[], deathDate: string, over: object = {}, props: object = {}) => {
  render(<InheritanceTaxResultView result={run(items, deathDate, over)} onReset={() => {}} onBack={() => {}} heirs={[KID]} estateItems={items} deathDate={deathDate} decedentType="resident" paymentInKindEnabled {...props} />);
  return document.body.textContent ?? "";
};

describe("물납 카드", () => {
  it("현행 — 요건 3줄·한도 ①과 ②, 신청기한에 기한 후 신고·납부고지를 적는다", () => {
    const t = view([LAND, DEPOSIT], "2026-02-20");
    expect(t).toContain("납부세액 > 2천만원");
    expect(t).toContain("납부세액 > 금융재산");
    expect(t).toContain("허용한도 = ①과 ② 중 작은 금액");
    expect(t).toContain("상속재산가액 1,800,000,000의 1/2");
    expect(t).toContain("수정신고·기한 후 신고를 하면 그 신고와 함께");
    expect(t).toContain("납부고지서의 납부기한까지 신청할 수 있습니다(상증령 §70①·§67①)");
    expect(t).not.toContain("그때 규정으로 판정했습니다");
  });
  it("2012년 상속 — 1천만원·금융재산 요건과 ② 없음", () => {
    const t = view([LAND, DEPOSIT], "2012-03-05");
    expect(t).toContain("납부세액 > 1천만원");
    expect(t).toContain("(요건2 당시 §73①)");
    expect(t).not.toContain("§73①2호");
    expect(t).not.toContain("납부세액 > 금융재산");
    expect(t).not.toContain("② 납부세액");
    expect(t).toContain("허용한도 = ①");
    expect(t).toContain("물납 신청일을 2012-10-02"); // 2012-09-30(일·추석) · 10-01(추석 연휴) 다음 날
  });
  it("넣은 신청일·기한 후 신고일이 규정을 정한다", () => {
    expect(view([LAND, DEPOSIT], "2017-08-10")).not.toContain("② 납부세액");
    cleanup();
    expect(view([LAND, DEPOSIT], "2017-08-10", {}, { paymentInKindApplicationDate: "2018-04-01" })).toContain("② 납부세액");
    cleanup();
    expect(view([LAND, DEPOSIT], "2017-08-10", {}, { lateFilingDate: "2018-05-10" })).toContain("② 납부세액");
    cleanup();
    expect(view([LAND, DEPOSIT], "2017-08-10", {}, { isUnfiled: true })).toContain("신고하지 않아 물납 신청일을 알 수 없으므로");
  });
  it("물납할 재산 가액이 한도를 정하면 ④를 보이고 ㊸ 주석에도 싣는다", () => {
    const presumed = { presumedItems: [{ id: "p", category: "deposit", amountWithin1Y: 30 * E, amountWithin2Y: 30 * E, verifiedUseAmount: 0 }] };
    const t = view([item("토지", "real_estate_land", 20 * E)], "2026-02-20", presumed);
    expect(screen.getByTestId("payment-in-kind-property-cap").textContent).toContain("2,000,000,000");
    expect(t).toContain("①·②·④ 중 작은 금액");
    expect(screen.getByTestId("ff9-cover-section").parentElement!.textContent).toContain("물납할 수 있는 재산의 가액이 2,000,000,000원이라");
  });
});

describe("관리·처분 부적당 재산", () => {
  const presumed = { presumedItems: [{ id: "p", category: "deposit", amountWithin1Y: 30 * E, amountWithin2Y: 30 * E, verifiedUseAmount: 0 }] };
  const big = [item("토지", "real_estate_land", 20 * E)];
  it("상속 뒤 부적당 — 절반 판정에는 넣고, ④ 물납할 수 있는 재산 가액에서는 뺀 금액을 보인다", () => {
    const t = view(big, "2026-02-20", presumed, { paymentInKindLaterIneligibleAmount: String(5 * E) });
    expect(t).toContain("부동산·유가증권 > 상속재산 1/22,000,000,000 vs 1,000,000,000");
    expect(screen.getByTestId("payment-in-kind-property-cap").textContent).toContain("1,500,000,000");
    expect(screen.getByTestId("payment-in-kind-allowed-limit").textContent).toContain("1,500,000,000");
  });
  it("처음부터 부적당 — 절반 판정에서도 뺀 금액을 보인다", () => {
    const t = view(big, "2026-02-20", presumed, { paymentInKindIneligibleAmount: String(5 * E) });
    expect(t).toContain("부동산·유가증권 > 상속재산 1/21,500,000,000 vs 1,000,000,000");
  });
  it("입력 칸 두 개 — 각각 어디에서 빼는지 적고 따로 저장한다", () => {
    const set = vi.fn();
    render(<PaymentInKindInputSection form={{ ...INITIAL_FORM, paymentInKindEnabled: true } as FormState} set={set} />);
    const t = document.body.textContent ?? "";
    expect(t).toContain("처음부터 부적당한 재산");
    expect(t).toContain("절반 판정과 물납 한도에서 모두 뺍니다");
    expect(t).toContain("상속 뒤에 부적당해진 재산");
    expect(t).toContain("물납 한도에서만 빼고 절반 판정에서는 빼지 않습니다");
    fireEvent.change(screen.getByRole("textbox", { name: "상속 뒤에 부적당해진 재산" }), { target: { value: "500000000" } });
    expect(set).toHaveBeenCalledWith({ paymentInKindLaterIneligibleAmount: expect.stringContaining("500") });
  });
});

describe("납부세액 상한", () => {
  it("한도②가 없는 시기에 ①이 납부세액을 넘으면 「납부세액」 줄과 라벨로 보인다", () => {
    const t = view([item("토지", "real_estate_land", 30 * E)], "2015-03-05", { exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 5 * E }] });
    expect(t).toContain("허용한도 = ①과 납부세액 중 작은 금액");
    expect(screen.getByTestId("payment-in-kind-allowed-limit").textContent).toContain("574,200,000");
  });
});

describe("수납가액 블록", () => {
  it("비상장주식이 물납 재산에 들지 않으면 그 주식으로 낼 금액은 0원 — 근거는 §74①2호나목", () => {
    const stock = item("비상장", "unlisted_stock", 40 * E, { unlistedStockData: { ownedShares: 10_000 } });
    const items = [item("토지", "real_estate_land", 60 * E), stock];
    view(items, "2026-02-20", {}, {
      paymentInKindSecurities: { enabled: true, itemId: "비상장", applicationDate: "2026-08-20", noticeUnitValue: "400000", declineReasonApplies: false, otherEstateValue: "0", capitalChanges: [], currentShares: "" },
    });
    const block = screen.getByTestId("pik-sec-block").textContent ?? "";
    expect(block).toContain("그중 비상장주식으로 낼 수 있는 금액 (상증령 §74①2호나목)0");
    expect(block).toContain("0주");
    expect(screen.queryByTestId("payment-in-kind-unlisted-limit")).toBeNull();
  });
});

describe("입력 화면", () => {
  const form = (over: Partial<FormState> = {}) => ({ ...INITIAL_FORM, deathDate: "2026-02-20", paymentInKindEnabled: true, ...over }) as FormState;
  it("물납 신청일은 수납가액 계산을 켜지 않아도 하나만 보인다", () => {
    render(<PaymentInKindInputSection form={form()} set={() => {}} />);
    expect(screen.getAllByTestId("pik-application-date")).toHaveLength(1);
    cleanup();
    render(<PaymentInKindInputSection form={form({ paymentInKindSecEnabled: true })} set={() => {}} />);
    expect(screen.getAllByTestId("pik-application-date")).toHaveLength(1);
  });
  it("⑧ 신청일이 상속개시일보다 빠르면 막고, 빈칸은 통과한다", () => {
    const errs = (d: string) => collectStepErrors(4, form({ paymentInKindApplicationDate: d })).filter((e) => e.includes("물납 신청일"));
    expect(errs("2026-02-19")).toHaveLength(1);
    expect([errs(""), errs("2026-02-20")]).toEqual([[], []]);
  });
  it("사전증여 자산 종류가 물납에 쓰인다고 상속세에서만 알린다", () => {
    const text = (forInheritance: boolean) => {
      render(<GiftRowBesshiSection gift={{ giftDate: "2024-01-01", isHeir: true, giftAmount: 1, giftTaxPaid: 0 } as PriorGift} set={() => {}} index={0} forInheritance={forInheritance} />);
      fireEvent.click(screen.getByTestId("gift-besshi-toggle"));
      const t = document.body.textContent ?? "";
      cleanup();
      return t;
    };
    expect(text(true)).toContain("물납 요건과 한도도 계산합니다");
    expect(text(false)).not.toContain("물납 요건과 한도도 계산합니다");
  });
});

describe("⑧ 분납 한도 — 폼의 신청일·기한 후 신고일을 같은 물납액에 쓴다", () => {
  it("2017-08-10 개시: 신고기한 신청(한도② 없음)과 2018-05-10 기한 후 신고의 물납액이 다르다", () => {
    const items = [LAND, DEPOSIT];
    const r = run(items, "2017-08-10");
    const f = (over: object) => ({ ...INITIAL_FORM, deathDate: "2017-08-10", paymentInKindEnabled: true, splitPaymentEnabled: true, splitPaymentAmount: "999999999", foreignAddressHeir: undefined, ...over });
    const max = (over: object) => validateInheritanceSplitPaymentForResult(r, f(over), items)?.match(/납부할 세액 ([\d,]+)원/)?.[1];
    expect(max({})).toBeDefined();
    expect(max({ lateFilingDate: "2018-05-10" })).not.toBe(max({}));
  });
});
