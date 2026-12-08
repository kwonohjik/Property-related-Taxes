/**
 * 구 상증법 §28②·§58② 재산가액 비율 — 결과 카드 산식·「분모 구성 확인 필요」 고지 (RO2612 별건 5)
 * 카드가 보이는 분자·분모로 한도를 다시 계산하면 엔진 한도와 같아야 한다(자기일관).
 */
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { HeirGiftCreditDetailCard } from "@/components/calc/results/allocation-breakdown/HeirGiftCreditDetailCard";
import { CorporateGiftCreditDetailCard } from "@/components/calc/results/allocation-breakdown/CorporateGiftCreditDetailCard";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const show = (c: any, props: any) => txt(renderToStaticMarkup(createElement(c, props)));

const child: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1960-01-01" };
const grandson = { id: "g1", name: "손자", relation: "other", birthDate: "1985-01-01" } as Heir;
const gifts: PriorGift[] = [
  { giftDate: "1997-06-01", isHeir: true, doneeId: "c1", doneeRelation: "lineal_descendant", giftAmount: 300_000_000, giftTaxBase: 270_000_000, giftTaxPaid: 60_000_000 },
  { giftDate: "1998-01-01", isHeir: false, doneeId: "g1", doneeRelation: "lineal_descendant", giftAmount: 300_000_000, giftTaxBase: 270_000_000, giftTaxPaid: 55_000_000 },
];
const run = (deathDate: string) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate,
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
    heirs: [child, grandson], preGiftsWithin10Years: gifts, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: [child, grandson], deathDate }, creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
const roundDiv = (a: bigint, b: bigint) => Number((2n * a + b) / (2n * b));

describe("1999 상속개시 — 상속인(자녀) + 비상속인(손자) 증여", () => {
  const r = run("1999-06-01");
  const heirs = [child, grandson];

  it("⑫ 카드: 산출세액 × 증여재산가액 ÷ (상속재산 + 상속인·수유자 증여재산가액) — 카드 값으로 다시 계산하면 ⑫b와 같다", () => {
    const s = show(HeirGiftCreditDetailCard, { result: r, heirs });
    expect(s).toContain("산출세액 278,000,000");
    expect(s).toContain("증여재산가액 300,000,000");
    expect(s).toContain("상속재산 + 상속인·수유자 증여재산가액 1,295,000,000");
    expect(s).toContain("64,401,544");
    expect(s).toContain("분모 구성 확인 필요");
    expect(s).not.toContain("과세표준상당액");
    expect(roundDiv(278_000_000n * 300_000_000n, 1_295_000_000n)).toBe(r.heirAllocationResult!.perHeir.c1.priorGiftCreditLimit);
  });

  it("⑩ 카드: 산출세액 × 증여재산가액 ÷ 상속세 과세가액 — 카드 값으로 다시 계산하면 ⑩b와 같다", () => {
    const s = show(CorporateGiftCreditDetailCard, { result: r, heirs });
    expect(s).toContain("증여재산가액 300,000,000");
    expect(s).toContain("상속세 과세가액 1,595,000,000");
    expect(s).toContain("52,288,401");
    expect(s).toContain("분모 구성 확인 필요");
    expect(Math.floor((278_000_000 * 300_000_000) / 1_595_000_000)).toBe(r.heirAllocationResult!.perHeir.g1.nonHeirGiftCreditLimit);
  });

  it("집계표 ⑫b 라벨은 재산가액 비율", () => {
    const row = buildSummaryTable(r, heirs).rows.find((x) => x.rowId === "row-12b-limit");
    expect(row?.label).toContain("증여재산가액 비율");
  });
});

describe("2001 상속개시 — 현행 과세표준 비율 산식 그대로(고지 없음)", () => {
  const r = run("2001-06-01");
  const heirs = [child, grandson];
  it("⑫ 카드는 과세표준상당액 산식 · ⑩ 카드는 과세표준 분모 · 확인 필요 고지 없음", () => {
    const s12 = show(HeirGiftCreditDetailCard, { result: r, heirs });
    expect(s12).toContain("과세표준상당액");
    expect(s12).not.toContain("분모 구성 확인 필요");
    const s10 = show(CorporateGiftCreditDetailCard, { result: r, heirs });
    expect(s10).toContain("과세표준 ");
    expect(s10).not.toContain("분모 구성 확인 필요");
    expect(buildSummaryTable(r, heirs).rows.find((x) => x.rowId === "row-12b-limit")?.label).toBe("공제 한도 ((⑪ + *4) × 증여 과세표준 비율)");
  });
});

describe("증여세 §58② — TaxCreditBreakdownCard 한도 산식", () => {
  const prior = { giftDate: "1998-06-01", donor: "father", isHeir: false, giftAmount: 200_000_000, giftTaxPaid: 0, computedTax: 33_000_000, giftTaxBase: 170_000_000 } as PriorGift;
  const calc = (giftDate: string) =>
    calcGiftTax({
      giftDate, donorRelation: "lineal_ascendant_adult", donor: "father",
      giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: 300_000_000 }],
      priorGiftsWithin10Years: [prior], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: true },
    } as GiftTaxInput);
  const card = (r: ReturnType<typeof calcGiftTax>) =>
    show(TaxCreditBreakdownCard, {
      credit: r.creditDetail, taxBeforeCredit: r.creditDetail!.totalComputedTaxWithSurcharge,
      priorGiftCreditDetail: r.priorGiftCreditDetail, computedTax: r.computedTax,
    });

  it("2000 증여: 가산한 증여재산가액 200,000,000 ÷ 합계액 500,000,000 → 33,600,000 · 확인 필요 고지", () => {
    const s = card(calc("2000-06-01"));
    expect(s).toContain("당해 증여재산가액과 가산한 증여재산가액의 합계액");
    expect(s).toContain("200,000,000");
    expect(s).toContain("500,000,000");
    expect(s).toContain("33,600,000");
    expect(s).toContain("분모 구성 확인 필요");
    expect(Math.floor((84_000_000 * 200_000_000) / 500_000_000)).toBe(33_600_000);
  });

  it("2001 증여: 과세표준 산식 그대로", () => {
    const s = card(calc("2001-01-01"));
    expect(s).toContain("합산 후 과세표준");
    expect(s).not.toContain("분모 구성 확인 필요");
  });
});
