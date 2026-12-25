/**
 * 채무·장례비 분담이 받은 재산보다 큰 상속인(다목 0) — 집계표 고지·산출근거 카드 표시 (세액공제 리뷰 2026-12 N-06, 사용자 결정 2026-12-25)
 *
 * 카드에 적힌 산식(분자 × 본인 *1 ÷ 분모)을 화면 글자에서 읽어 다시 계산하면 ㉡ 금액이 나와야 한다(±1원은 T10 잔차).
 * 옛 저장 결과(echo 없음)는 종전 표시 그대로다.
 */
import { describe, it, expect } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { HeirAllocationSummaryTable } from "@/components/calc/results/HeirAllocationSummaryTable";
import { TaxBaseShareDetailCard } from "@/components/calc/results/allocation-breakdown/TaxBaseShareDetailCard";
import { DistributableTaxBaseDetailCard } from "@/components/calc/results/allocation-breakdown/DistributableTaxBaseDetailCard";
import { SurchargeTargetDetailCard } from "@/components/calc/results/allocation-breakdown/SurchargeTargetDetailCard";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const show = (c: any, props: any) => txt(renderToStaticMarkup(createElement(c, props)));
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

const kid = (id: string, name: string): Heir => ({ id, relation: "child", name, birthDate: "1975-01-01" }) as Heir;
const CORP = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true, shareholders: [] } as Heir;
const HEIRS = [kid("a", "장녀"), kid("b", "장남"), kid("c", "차남"), CORP];

// 장녀 11억 · 장남 9억 · 법인 5억 유증 · 차남 0원 · 채무 6억 합산 입력(2억씩) · 장례비 최소 500만(1,666,666 · 1,666,666 · 1,666,668)
//   나목 25억 − 6.05억 = 1,895,000,000 · 차남 넘는 금액 201,666,668 · 분모 2,096,666,668
const calc = (alloc: Record<string, number>): InheritanceTaxResult =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-05-21",
    estateItems: [{
      id: "x", category: "cash", name: "예금", marketValue: Object.values(alloc).reduce((s, v) => s + v, 0),
      heirAllocations: Object.entries(alloc).map(([heirId, amount]) => ({ heirId, amount })),
    }],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 600_000_000, preGiftsWithin10Years: [], heirs: HEIRS,
    deductionInput: { heirs: HEIRS, deathDate: "2026-05-21", legateeAmountNonHeir: 500_000_000 }, creditInput: { isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
const r = calc({ a: 1_100_000_000, b: 900_000_000, corp: 500_000_000 });
const old = structuredClone(r);
delete old.heirAllocationResult!.negativeNetShareTotal;
delete old.heirAllocationResult!.negativeNetShareByHeir;
const num = (s: string) => BigInt(s.replace(/,/g, ""));

describe("TaxBaseShareDetailCard — 분모와 산식", () => {
  const s = show(TaxBaseShareDetailCard, { result: r, heirs: HEIRS });

  it("나목 · 넘는 금액 · 실제로 쓴 분모를 차례로 보인다", () => {
    expect(s).toContain(
      "간접배부 분모 (증여재산 제외 과세가액) 1,895,000,000 + 0원으로 본 사람의 넘는 금액 201,666,668 = 간접배부에 쓴 분모 2,096,666,668",
    );
  });

  it.each(["장녀", "장남", "법인"])("%s ㉡ — 화면에 적힌 분자 × 본인 금액 ÷ 분모 = ㉡ (±1)", (name) => {
    const m = s.match(new RegExp(`${name} ㉡ 간접배부 ([\\d,]+) = ([\\d,]+) × ([\\d,]+) ([\\d,]+)`));
    expect(m).not.toBeNull();
    const [shown, numerator, own, denom] = m!.slice(1).map(num);
    expect(denom).toBe(2_096_666_668n);
    const rounded = (2n * numerator * own + denom) / (2n * denom);
    const diff = shown - rounded;
    expect(diff >= -1n && diff <= 1n).toBe(true);
    expect(shown > 0n).toBe(true);
  });

  it("차남은 ㉡ 0과 그 사유를 보인다", () => {
    expect(s).toContain("차남 ㉡ 간접배부 0 채무 등 분담이 받은 재산(사전증여 제외)보다 201,666,668 커서 받은 순재산을 0원으로 봄 (확인 필요)");
    expect(s.match(/받은 순재산을 0원으로 봄/g)).toHaveLength(1);
  });

  it("옛 결과(echo 없음) — 분모 한 줄만, 사유 줄 없음", () => {
    const o = show(TaxBaseShareDetailCard, { result: old, heirs: HEIRS });
    expect(o).toContain("간접배부 분모 (증여재산 제외 과세가액) 1,895,000,000 장녀 ㉠");
    expect(o).not.toContain("간접배부에 쓴 분모");
    expect(o).not.toContain("0원으로 봄");
  });
});

describe("*1·*2 카드 — 0원으로 본 사람에게만 사유 줄", () => {
  it.each([
    ["*1", DistributableTaxBaseDetailCard],
    ["*2", SurchargeTargetDetailCard],
  ])("%s", (_n, card) => {
    const s = show(card, { result: r, heirs: HEIRS });
    expect(s).toMatch(/차남 [^ ]*.* 0 채무 등 분담이 받은 재산\(사전증여 제외\)보다 201,666,668 커서/);
    expect(s.match(/받은 순재산을 0원으로 봄/g)).toHaveLength(1);
    expect(show(card, { result: old, heirs: HEIRS })).not.toContain("0원으로 봄");
  });
});

describe("집계표·PDF 고지", () => {
  const MSG = "넘는 금액: 차남 201,666,668원. 넘는 금액은 나머지 사람(영리법인 유증 포함)에게 받은 순재산의 비율로 나눠 ⑥ 간접배부를 계산했습니다.";

  it("화면 — 고지와 각주 산식의 분모", () => {
    const html = renderToStaticMarkup(createElement(HeirAllocationSummaryTable, { result: r, heirs: HEIRS }));
    expect(html).toContain('data-testid="heir-summary-negative-net-share-note"');
    expect(txt(html)).toContain(MSG);
    expect(txt(html)).toContain("배부대상 과세가액 + 0원으로 본 사람의 넘는 금액");
  });

  it("PDF — 같은 문구", () => {
    expect(collectText(createElement(InheritanceHeirAllocationSection, { result: r, heirs: HEIRS })).join("")).toContain(MSG);
  });

  it("옛 결과·해당 없는 결과 — 고지 없음, 각주 분모는 종전 문구", () => {
    const none = calc({ a: 900_000_000, b: 700_000_000, c: 400_000_000, corp: 500_000_000 });
    expect(none.heirAllocationResult!.negativeNetShareTotal).toBeUndefined();
    for (const x of [old, none]) {
      const s = show(HeirAllocationSummaryTable, { result: x, heirs: HEIRS });
      expect(s).not.toContain("0원으로 봤습니다");
      expect(s).not.toContain("0원으로 본 사람의 넘는 금액");
    }
  });
});
