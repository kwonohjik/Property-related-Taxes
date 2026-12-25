/**
 * 상속인별 집계표 — §29·§30 안분·⑫c 초과분 재배부 고지·⑫c 산식 라벨 렌더 anchor (RO2612 inh-29-30 리뷰 반영, 2026-12-08)
 *
 * 화면(ToneCard)과 PDF가 같은 문구 단일 소스(lib/calc/heir-allocation-notices.ts)를 쓰는지,
 * 재배부·영리법인 흡수·⑫c 초과분·잔액 고지가 조건에 맞게만 나오는지, ⑫c 라벨·계산 근거 카드가 값과 맞는지 단언한다.
 */
import { describe, it, expect } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { HeirAllocationSummaryTable } from "@/components/calc/results/HeirAllocationSummaryTable";
import { HeirGiftCreditDetailCard } from "@/components/calc/results/allocation-breakdown/HeirGiftCreditDetailCard";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const show = (c: any, props: any) => renderToStaticMarkup(createElement(c, props));
function collectText(node: ReactNode, acc: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return acc;
  if (typeof node === "string" || typeof node === "number") { acc.push(String(node)); return acc; }
  if (Array.isArray(node)) { node.forEach((n) => collectText(n, acc)); return acc; }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") return collectText((el.type as (p: unknown) => ReactNode)(el.props), acc);
    collectText(el.props.children, acc);
  }
  return acc;
}

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const CORP: Heir = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true };
const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
const apt = (v: number): EstateItem =>
  ({ id: "a", category: "real_estate_apartment", name: "아파트", marketValue: v, heirAllocations: [{ heirId: "sp", amount: v }] }) as EstateItem;

function mk(heirs: Heir[], items: EstateItem[], gifts: PriorGift[] = [], credit: Record<string, unknown> = {}): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate: "2026-01-01", estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs }, creditInput: { priorGifts: gifts, isFiledOnTime: true, ...credit },
  } as InheritanceTaxInput;
}

const SPECIAL: PriorGift = {
  giftDate: "2020-01-01", isHeir: true, doneeId: "ch", giftAmount: 3_000_000_000, giftTaxBase: 500_000_000,
  priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 250_000_000, specialTreatmentType: "startup",
} as PriorGift;
const SPECIAL_OVER: PriorGift = { ...SPECIAL, giftTaxBase: 100_000_000 } as PriorGift;
const F29_SMALL = { foreignTaxPaid: 30_000_000, foreignInheritanceTaxBase: 1_000_000_000 };
const HEIRS = [SP, CH];

describe("고지 — 재배부(⑬ 0 시작 수증자 포함)·⑫c 초과분", () => {
  // 과세표준 5,495,000,000 · 산출 2,287,500,000. 장남은 받은 재산 없이 장례비 200만을 분담 → 다목 0(사용자 결정 2026-12-25 N-06)
  //   장남 ⑪ = 2,287,500,000 × 100/5,495 = 41,628,753 · 초과분 250,000,000 − 41,628,753 = 208,371,247 · §29 1차 몫 3천만 × 100/5,495 = 545,951
  const r = calcInheritanceTax(mk(HEIRS, [apt(6e9)], [SPECIAL_OVER], F29_SMALL));

  it("화면: 안분 고지 + 재배부 고지(545,951원) + ⑫c 초과분 고지 — 종전 미배부 고지는 없다", () => {
    const html = show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS });
    expect(html).toContain('data-testid="heir-summary-other-credit-note"');
    expect(html).toContain('data-testid="heir-summary-other-credit-redistributed-note"');
    expect(html).toContain('data-testid="heir-summary-prior-gift-overflow-note"');
    expect(html).not.toContain("heir-summary-unallocated");
    const s = txt(html);
    expect(s).toContain("545,951원을 나머지 납세의무자에게 같은 비율로 다시 안분했습니다");
    expect(s).toContain("208,371,247원은 다른 납세의무자에게 납부비율로 배부해 ⑬에서 뺐습니다");
    expect(s).toContain("외국납부세액공제(상증법 §29)·단기재상속세액공제(상증법 §30)");
  });

  it("PDF: 화면과 같은 문구(단일 소스)", () => {
    const t = collectText(createElement(InheritanceHeirAllocationSection, { result: r, heirs: HEIRS })).join("");
    expect(t).toContain("545,951원을 나머지 납세의무자에게 같은 비율로 다시 안분했습니다");
    expect(t).toContain("208,371,247원은 다른 납세의무자에게 납부비율로 배부해 ⑬에서 뺐습니다");
    expect(t).toContain("직접 정한 해석례는 없습니다(확인 필요)");
  });

  it("§29·§30 없이 ⑫c 초과분만 있으면 「§29·§30 안분」 고지는 나오지 않는다", () => {
    const r2 = calcInheritanceTax(mk(HEIRS, [apt(6e9)], [SPECIAL_OVER]));
    const html = show(HeirAllocationSummaryTable, { result: r2, heirs: HEIRS });
    expect(html).toContain('data-testid="heir-summary-prior-gift-overflow-note"');
    expect(html).not.toContain("heir-summary-other-credit-note");
    expect(html).not.toContain("세액공제 안분");
  });
});

describe("고지 — 영리법인 몫 흡수", () => {
  const items = [apt(6e9), cash("b", "ch", 2e9), cash("c", "corp", 2e9)];
  const credit = { foreignTaxPaid: 300_000_000, foreignInheritanceTaxBase: 3_000_000_000 };
  const MSG = "영리법인·비납세 수유자 몫은 자연인 납세의무자가 과세표준상당액 비율로 나눠 흡수했습니다";

  it("영리법인이 있으면 흡수 방식 확인 필요 고지(화면·PDF)", () => {
    const heirs = [SP, CH, CORP];
    const r = calcInheritanceTax(mk(heirs, items, [], credit));
    expect(txt(show(HeirAllocationSummaryTable, { result: r, heirs }))).toContain(MSG);
    expect(collectText(createElement(InheritanceHeirAllocationSection, { result: r, heirs })).join("")).toContain(MSG);
  });

  it("영리법인이 없으면 흡수 고지 없음", () => {
    const r = calcInheritanceTax(mk(HEIRS, [apt(6e9), cash("b", "ch", 4e9)], [], credit));
    expect(show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS })).not.toContain("other-credit-corporate-note");
  });
});

describe("⑫c 산식 라벨·계산 근거 카드 — 특례분은 한도(ⓑ) 밖", () => {
  it("특례 한도 케이스: 라벨 「Min(a − 특례, b) + 특례」 · 카드 ⓐ 일반 0 · ⓓ 특례 250,000,000 · ⑫c 250,000,000", () => {
    const r = calcInheritanceTax(mk(HEIRS, [apt(6e9), cash("b", "ch", 4e9)], [SPECIAL]));
    expect(txt(show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS }))).toContain(
      "사전증여세액공제 = Min(a − 특례, b) + 특례 증여세(한도 없음)",
    );
    const card = txt(show(HeirGiftCreditDetailCard, { result: r, heirs: HEIRS }));
    expect(card).toContain("장남 ⓐ 일반 증여세 산출세액");
    expect(card).toContain("ⓓ 특례 증여세액(조특법 §30의5⑩·조특법 §30의6⑤ — ⓑ 한도 없음)");
    expect(card).toContain("장남 ⑫c 사전증여세액공제 = ⓒ + ⓓ");
    expect(card).toContain("250,000,000");
    expect(card).not.toContain("ⓔ");
  });

  it("초과분이 있으면 ⓔ(배부한 금액)를 보이고 ⑫c = ⓒ + ⓓ − ⓔ", () => {
    const r = calcInheritanceTax(mk(HEIRS, [apt(6e9)], [SPECIAL_OVER]));
    const card = txt(show(HeirGiftCreditDetailCard, { result: r, heirs: HEIRS }));
    expect(card).toContain("ⓔ ⓓ 중 ⑪ + 할증을 넘어 다른 납세의무자에게 배부한 금액");
    expect(card).toContain("208,371,247");
    expect(card).toContain("장남 ⑫c 사전증여세액공제 = ⓒ + ⓓ − ⓔ");
    expect(card).toContain("41,628,753");
  });

  it("특례 없는 일반 증여는 종전 라벨·카드 그대로", () => {
    const G: PriorGift = { giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 50_000_000 } as PriorGift;
    const r = calcInheritanceTax(mk(HEIRS, [apt(3e9), cash("b", "ch", 2e9)], [G]));
    expect(txt(show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS }))).toContain("사전증여세액공제 = Min(a, b)");
    const card = txt(show(HeirGiftCreditDetailCard, { result: r, heirs: HEIRS }));
    expect(card).toContain("ⓒ 사전증여세액공제 = ⓐ와 ⓑ 중 작은 금액");
    expect(card).not.toContain("ⓓ");
  });
});

describe("ⓑ 한도 분자 = 일반 증여 과세표준 (특례 과세표준 제외 — 조특법 §30의5⑩)", () => {
  const GEN_M: PriorGift = {
    giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 600_000_000,
    giftTaxBase: 950_000_000, priorGiftTaxBaseInputMode: "manual",
  } as PriorGift;
  const SPEC_M: PriorGift = { ...SPECIAL, giftTaxBase: 2_500_000_000 } as PriorGift;

  it("일반 + 특례: 분자 「일반 증여 과세표준 950,000,000 (직접배부 − 특례)」 · 산출세액 배부 × 분자 / 분모 = ⓑ", () => {
    const r = calcInheritanceTax(mk(HEIRS, [apt(6e9), cash("b", "ch", 4e9)], [GEN_M, SPEC_M]));
    const card = txt(show(HeirGiftCreditDetailCard, { result: r, heirs: HEIRS }));
    expect(card).toContain(
      "일반 증여 과세표준 950,000,000 (직접배부 3,450,000,000 − 특례 증여 과세표준 2,500,000,000)",
    );
    expect(card).toContain("산출세액 배부 2,859,271,081");
    expect(card).toContain("과세표준상당액 6,268,000,000");
    // round-half-up(2,859,271,081 × 950,000,000 / 6,268,000,000) = 433,361,124 (python 별도 계산)
    expect(card).toContain("장남 ⓑ 공제 한도 433,361,124");
  });

  it("특례만: ⓑ 0 · 분자 일반 증여 과세표준 0", () => {
    const r = calcInheritanceTax(mk(HEIRS, [apt(6e9), cash("b", "ch", 4e9)], [SPECIAL]));
    const card = txt(show(HeirGiftCreditDetailCard, { result: r, heirs: HEIRS }));
    expect(card).toContain("장남 ⓑ 공제 한도 0");
    expect(card).toContain("일반 증여 과세표준 0 (직접배부 500,000,000 − 특례 증여 과세표준 500,000,000)");
  });
});

describe("ⓑ·⑫b = (⑪ + *4) 기준 — §28② 후단 「각자가 납부할 상속세액」에 그 상속인 §27 할증 포함", () => {
  // 엔진 anchor(gift-credit-28-2-heir-limit)와 같은 입력: 손자 ⑪ 506,350,517 · *4 110,436,025 · ⑥ 1,374,520,433
  const GS: Heir = {
    id: "gs", relation: "legatee", name: "손자", birthDate: "1995-01-01", isHeir: false, isGenerationSkipBeneficiary: true,
  } as Heir;
  const G_GS: PriorGift = {
    giftDate: "2022-01-01", isHeir: true, doneeId: "gs", giftAmount: 1_000_000_000, giftTaxPaid: 400_000_000,
    giftTaxBase: 950_000_000, priorGiftTaxBaseInputMode: "manual",
  } as PriorGift;
  const heirs = [SP, CH, GS];
  const r = calcInheritanceTax(mk(heirs, [cash("a", "sp", 3e9), cash("b", "ch", 2e9), cash("c", "gs", 1e9)], [G_GS]));

  it("카드: ⓑ 산식에 산출세액 배부 + 세대생략 할증 · ⓑ 426,292,110", () => {
    const card = txt(show(HeirGiftCreditDetailCard, { result: r, heirs }));
    expect(card).toContain("(산출세액 배부 506,350,517 + 세대생략 할증 110,436,025)");
    expect(card).toContain("과세표준상당액 1,374,520,433");
    expect(card).toContain("손자 ⓑ 공제 한도 426,292,110");
  });

  it("집계표 ⑫b 라벨 = (⑪ + *4) 기준", () => {
    expect(txt(show(HeirAllocationSummaryTable, { result: r, heirs }))).toContain("공제 한도 ((⑪ + *4) × 증여 과세표준 비율)");
  });

  it("할증 없는 상속인은 종전 산식 표기(괄호·할증 항 없음)", () => {
    const G: PriorGift = { giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 50_000_000 } as PriorGift;
    const card = txt(show(HeirGiftCreditDetailCard, { result: calcInheritanceTax(mk(HEIRS, [apt(3e9), cash("b", "ch", 2e9)], [G])), heirs: HEIRS }));
    expect(card).toContain("= 산출세액 배부 ");
    expect(card).not.toContain("세대생략 할증");
  });
});
