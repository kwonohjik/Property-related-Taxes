/**
 * 기타재산 평가 경고 anchor — 증여이익 계산기 이관분(`isStatutoryFormulaValue`)에는
 * 「유형에 맞는 평가 방법 세무사 확인 권장」 경고를 싣지 않는다. 금액은 §33~§45의5 법정 산식 산정액이다.
 * | # | 주장 |
 * |---|---|
 * | W-1 | 표지 있음(집행기준 34-0-6 사례 ② 보험금 980,000,000) → 경고 0건 · 평가액 불변 |
 * | W-2 | 표지 없음(직접 입력한 기타재산) → 경고 유지 |
 */
import { describe, it, expect } from "vitest";
import { evaluateEstateItem } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const item = (extra: Partial<EstateItem>): EstateItem =>
  ({ id: "x", category: "other", name: "보험금의 증여 증여이익", marketValue: 980_000_000, ...extra }) as EstateItem;

describe("기타재산 평가 경고", () => {
  it("W-1 법정 산식 산정액 → 경고 없음 · 평가액 불변", () => {
    const r = evaluateEstateItem(item({ isStatutoryFormulaValue: true }));
    expect(r.warnings).toEqual([]);
    expect(r.valuatedAmount).toBe(980_000_000);
  });

  it("W-2 직접 입력한 기타재산 → 경고 유지", () => {
    const r = evaluateEstateItem(item({}));
    expect(r.warnings).toEqual(["기타재산 — 유형에 맞는 평가 방법 세무사 확인 권장"]);
    expect(r.valuatedAmount).toBe(980_000_000);
  });
});
