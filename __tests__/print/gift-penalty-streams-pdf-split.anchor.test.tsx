/**
 * 증여 병존(일반분 + 합산배제·명의신탁분) PDF — 분납 합계 행
 *
 * 병존이면 별지 제10호 (52)가 「—」(분납은 합계 기준)이라 PDF에 분납액을 실을 곳이 요약 표뿐이다.
 * 가산세는 분납 대상이 아니므로 분납 행은 결정세액 기준 값(cashDeferred)과 명의신탁 몫 분납만 싣는다.
 * 기대값은 gift-penalty-streams-per-form.anchor D3 손계산: 수증자 5,520,000 + 명의신탁 1,640,000 = 7,160,000.
 */
import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

function lines(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) lines(c, out); return out; }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return lines((el.type as (p: unknown) => unknown)(el.props), out);
  const parts = lines(el.props.children, []);
  if (el.type === "TEXT") out.push(parts.join("")); else out.push(...parts);
  return out;
}

const input = (items: unknown[]): GiftTaxInput =>
  ({
    giftDate: "2025-01-01",
    donorRelation: "lineal_descendant",
    donor: "father",
    giftItems: items,
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: { isFiledOnTime: true },
    applyInstallmentSplit: true,
  }) as GiftTaxInput;

const pdfLines = (r: unknown) =>
  lines(ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "2026-12-08", resultData: JSON.parse(JSON.stringify(r)) }));

describe("증여 PDF — 병존 분납 합계 행", () => {
  it("일반 180,000,000 + 명의신탁(2019+) 110,000,000: 분납 합계 7,160,000 · 명의신탁 몫 1,640,000", () => {
    const r = calcGiftTax(
      input([
        { id: "n", category: "other", name: "n", marketValue: 180_000_000 },
        { id: "t", category: "other", name: "t", marketValue: 110_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" },
      ]),
    );
    const t = pdfLines(r);
    const i = t.findIndex((x) => x.startsWith("분납 합계"));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(t[i + 1]).toBe("7,160,000");
    const j = t.findIndex((x) => x.includes("분납") && x.includes("명의신탁"));
    expect(t[j + 1]).toBe("1,640,000");
  });

  it("병존이 아니면(일반 단독) 분납 합계 행이 없다 — 별지10호 (52)에 금액이 실린다", () => {
    const r = calcGiftTax(input([{ id: "n", category: "other", name: "n", marketValue: 500_000_000 }]));
    expect(pdfLines(r).some((x) => x.startsWith("분납 합계"))).toBe(false);
  });
});
