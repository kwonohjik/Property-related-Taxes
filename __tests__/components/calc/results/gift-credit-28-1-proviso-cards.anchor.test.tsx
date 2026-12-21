/**
 * 상증법 §28① 단서 배제 사유 표시 — ⑫ HeirGiftCreditDetailCard · ⑩ CorporateGiftCreditDetailCard · 집계표 ⑩c·⑫c 라벨
 * (RO2612 별건 3). ⑫a·⑩a는 서식 칸대로 가산 증여 전체의 증여세를 두고, 제척기간 만료분은 따로 빼서 보인다.
 */
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { HeirGiftCreditDetailCard } from "@/components/calc/results/allocation-breakdown/HeirGiftCreditDetailCard";
import { CorporateGiftCreditDetailCard } from "@/components/calc/results/allocation-breakdown/CorporateGiftCreditDetailCard";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const show = (c: any, props: any) => txt(renderToStaticMarkup(createElement(c, props)));

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const DIL: Heir = { id: "dil", relation: "other", name: "며느리", isHeir: false };
const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
function mk(heirs: Heir[], items: EstateItem[], gifts: PriorGift[], decedentType = "resident"): InheritanceTaxInput {
  return {
    decedentType, deathDate: "2026-01-01", estateItems: items, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs, deathDate: "2026-01-01" },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as InheritanceTaxInput;
}
const gift = (o: Partial<PriorGift>): PriorGift => ({ isHeir: true, giftTaxPaid: 0, ...o }) as PriorGift;
const label = (r: ReturnType<typeof calcInheritanceTax>, heirs: Heir[], id: string) =>
  buildSummaryTable(r, heirs).rows.find((x) => x.rowId === id)?.label;

describe("과세가액 5억원 이하 (비거주자 4.5억 + 며느리 증여)", () => {
  const heirs = [SP, CH, DIL];
  const r = calcInheritanceTax(
    mk(heirs, [cash("a", "sp", 250_000_000)], [
      gift({ giftDate: "2022-01-01", doneeId: "ch", giftAmount: 150_000_000, giftTaxPaid: 10_000_000 }),
      gift({ giftDate: "2022-01-01", isHeir: false, doneeId: "dil", giftAmount: 50_000_000, giftTaxPaid: 4_000_000, giftTaxBase: 40_000_000, beneficiaryType: "legatee" }),
    ], "non_resident"),
  );

  it("⑫ 카드: ⓐ 1,000만 · ⓒ 0과 5억 이하 사유 · ⓑ 산식 없음", () => {
    const s = show(HeirGiftCreditDetailCard, { result: r, heirs });
    expect(s).toContain("10,000,000");
    expect(s).toContain("상속세 과세가액 5억원 이하라 공제하지 않음");
    expect(s).not.toContain("ⓑ 공제 한도");
  });

  it("⑩ 카드: ⓒ 0과 5억 이하 사유", () => {
    const s = show(CorporateGiftCreditDetailCard, { result: r, heirs });
    expect(s).toContain("4,000,000");
    expect(s).toContain("ⓒ 공제할 증여세액 — 상속세 과세가액 5억원 이하라 공제하지 않음");
  });

  it("집계표 ⑩c·⑫c 라벨에 사유", () => {
    expect(label(r, heirs, "row-10c-corpCredit")).toContain("5억원 이하라 공제 없음");
    expect(label(r, heirs, "row-12c-credit")).toContain("5억원 이하라 공제 없음");
  });
});

describe("제척기간 만료 — 장남 일반 증여 + 며느리 증여", () => {
  const heirs = [SP, CH, DIL];
  const r = calcInheritanceTax(
    mk(heirs, [cash("a", "sp", 2_000_000_000), cash("b", "ch", 1_000_000_000)], [
      gift({ giftDate: "2018-01-01", doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 225_000_000, giftTaxBase: 950_000_000, priorGiftTaxBaseInputMode: "manual", giftTaxTimeBarred: true } as Partial<PriorGift>),
      gift({ giftDate: "2022-01-01", doneeId: "ch", giftAmount: 200_000_000, giftTaxPaid: 30_000_000, giftTaxBase: 200_000_000, priorGiftTaxBaseInputMode: "manual" } as Partial<PriorGift>),
      gift({ giftDate: "2022-01-01", isHeir: false, doneeId: "dil", giftAmount: 300_000_000, giftTaxPaid: 30_000_000, giftTaxBase: 290_000_000, beneficiaryType: "legatee", giftTaxTimeBarred: true }),
    ]),
  );

  // 2026-12-21: §28② 한도 분자에 만료 증여 과세표준이 남는다 — 분자에서 빼는 줄이 없다.
  it("⑫ 카드: ⓐ 255,000,000 · 제척만료 −225,000,000 · 분자 = 직접배부 그대로 · ⓒ = ⓐ − 제척기간 만료분과 ⓑ", () => {
    const s = show(HeirGiftCreditDetailCard, { result: r, heirs });
    expect(s).toContain("255,000,000");
    expect(s).toContain("ⓐ 중 증여세 부과제척기간 만료분 — 공제 제외");
    expect(s).toContain("−225,000,000");
    expect(s).toContain("직접배부 1,150,000,000");
    expect(s).not.toContain("제척기간 만료 증여 과세표준");
    expect(s).toContain("ⓒ 사전증여세액공제 = ⓐ − 제척기간 만료분과 ⓑ 중 작은 금액");
  });

  it("⑩ 카드: 며느리 ⓐ 3,000만 · 제척만료 −3,000만 · 분자 = 증여재산 과세표준 그대로 · ⓒ 0", () => {
    const s = show(CorporateGiftCreditDetailCard, { result: r, heirs });
    expect(s).toContain("ⓐ 중 증여세 부과제척기간 만료분 — 공제 제외");
    expect(s).toContain("증여재산 과세표준 290,000,000");
    expect(s).not.toContain("제척기간 만료 증여 과세표준");
    expect(r.heirAllocationResult!.perHeir.dil.nonHeirGiftCreditLimit).toBeGreaterThan(0);
    expect(r.heirAllocationResult!.perHeir.dil.nonHeirGiftCredit).toBe(0);
  });

  it("집계표 ⑫a는 전체 증여세(서식 칸) · ⑫c 라벨에 제척만료 제외", () => {
    const t = buildSummaryTable(r, heirs);
    expect(t.rows.find((x) => x.rowId === "row-12a-priorGiftTax")?.total).toBe(255_000_000);
    expect(label(r, heirs, "row-12c-credit")).toContain("a 중 증여세 부과제척기간 만료분은 공제 제외");
  });
});

describe("제척기간 만료 — 영리법인 사전증여 (집행기준 28-0-2 ②, 사용자 결정 2026-12-13)", () => {
  const MSA: Heir = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] };
  const heirs = [SP, CH, MSA];
  const r = calcInheritanceTax(
    mk(heirs, [cash("a", "sp", 2_000_000_000), cash("b", "ch", 1_000_000_000)], [
      gift({ giftDate: "2024-01-01", isHeir: false, doneeId: "msa", giftAmount: 300_000_000, giftTaxPaid: 0, beneficiaryType: "corporate", corporateGiftComputedTax: 40_000_000, giftTaxTimeBarred: true }),
    ]),
  );

  it("⑩ 카드: 영리법인 ⓐ 40,000,000 · 제척만료 −40,000,000 · ⓒ 0", () => {
    const s = show(CorporateGiftCreditDetailCard, { result: r, heirs });
    expect(s).toContain("ⓐ 중 증여세 부과제척기간 만료분 — 공제 제외");
    expect(s).toContain("−40,000,000");
    expect(r.corporateExemption).toBeUndefined();
    expect(r.heirAllocationResult!.perHeir.msa.priorGiftTimeBarredTax).toBe(40_000_000);
  });

  it("집계표 ⑩c 합계 0", () => {
    const t = buildSummaryTable(r, heirs);
    expect(t.rows.find((x) => x.rowId === "row-10c-corpCredit")?.total ?? 0).toBe(0);
  });
});
