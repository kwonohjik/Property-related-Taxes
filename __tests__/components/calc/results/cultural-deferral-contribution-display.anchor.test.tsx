/**
 * @vitest-environment jsdom
 *
 * N-32 — 출연 재산과 겹쳐 뺀 금액이 징수유예 카드·PDF에 보이고 숫자가 맞는다(징수유예 0이 되는 경우 포함).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";
import { CulturalHeritageDeferralCard } from "@/components/calc/results/inheritance/CulturalHeritageDeferralCard";
import { InheritanceCulturalDeferralPdfNotes } from "@/lib/pdf/sections/inheritance-cultural-deferral-notes";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const HEIRS = [
  { id: "d1", relation: "child", name: "딸", birthDate: "1970-01-01", isHeir: true },
  { id: "s1", relation: "child", name: "아들", birthDate: "1972-01-01", isHeir: true },
] as Heir[];
const ITEMS = [
  { id: "e1", category: "real_estate_land", name: "토지", marketValue: 2_000_000_000, heirAllocations: [{ heirId: "d1", amount: 2_000_000_000 }] },
  { id: "e2", category: "other", name: "박물관자료", marketValue: 600_000_000, culturalHeritageType: "museum", heirAllocations: [{ heirId: "s1", amount: 600_000_000 }] },
] as EstateItem[];
const result = calcInheritanceTax({
  decedentType: "resident", deathDate: "2025-10-01", estateItems: ITEMS, funeralExpense: 0, funeralIncludesBongan: false,
  debts: 0, preGiftsWithin10Years: [], heirs: HEIRS, deductionInput: { heirs: HEIRS, deathDate: "2025-10-01" },
  creditInput: { isFiledOnTime: true },
  exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 600_000_000, heirAllocations: [{ heirId: "s1", amount: 600_000_000 }] }],
} as InheritanceTaxInput);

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

describe("징수유예 0 — 출연 겹침 금액을 뺀 근거가 보인다", () => {
  it("화면 카드: 재산가액 − 겹치는 금액 = 대상 재산가액, 담보·유상양도 안내는 없다", () => {
    render(<CulturalHeritageDeferralCard result={result} />);
    const text = document.body.textContent ?? "";
    expect(screen.getByText(/과세가액에서 뺀 출연 재산과 겹치는 금액/)).toBeTruthy();
    expect(screen.getByText("= 징수유예 대상 재산가액")).toBeTruthy();
    expect(text).toContain("600,000,000");
    expect(text).not.toContain("담보필요");
    expect(text).not.toContain("즉시 징수됩니다");
  });

  it("PDF: 선택과 무관한 고지 영역에 뺀 금액이 실린다", () => {
    const t = lines(InheritanceCulturalDeferralPdfNotes({ result }));
    expect(t.some((x) => x.includes("600,000,000원은 징수유예 대상에서 뺐습니다"))).toBe(true);
  });
});
