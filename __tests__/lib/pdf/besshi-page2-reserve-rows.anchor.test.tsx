/**
 * @vitest-environment jsdom
 *
 * PR-0c anchor — PDF 제2쪽 ③ 유보금액 행 단위 입력: ③ = 「포함」 행 합 · 참조열 · 부속 명세표.
 * 화면 `Page2NetAssetTable`(net-asset-corp-tax-reserved-rows.anchor UI-CR-7·8)과 같은 값·문구.
 */
import { describe, it, expect } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { UnlistedStockBesshiPdfDocument } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { BESSHI_P2_RESERVE_ROWS } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { caseK, caseKReservedRows } from "../../tax-engine/_helpers/unlisted-case-k.fixture";

function collectText(node: ReactNode): string {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") {
      try {
        return collectText((el.type as (p: unknown) => ReactNode)(el.props));
      } catch {
        return collectText(el.props.children);
      }
    }
    return collectText(el.props.children);
  }
  return "";
}

const pdfText = (input: ReturnType<typeof caseK>) => collectText(UnlistedStockBesshiPdfDocument({ input }));

describe("PDF 제2쪽 ③ 유보금액 행 (PR-0c)", () => {
  it("[PDF-CR-1] 행 입력 → 명세표(합계 1,501,396,038 · △145,753,000 · ③ 265,465,336) + 참조열 · ⑧ 55,586,360,723", () => {
    const input = caseK();
    input.netAssetValueRaw = { ...input.netAssetValueRaw, corpTaxReservedAmount: 0, corpTaxReservedRows: caseKReservedRows() };
    const text = pdfText(input);
    expect(text).toContain(BESSHI_P2_RESERVE_ROWS.title);
    expect(text).toContain(BESSHI_P2_RESERVE_ROWS.ref);
    expect(text).toContain("1,501,396,038");
    expect(text).toContain("△145,753,000");
    expect(text).toContain("265,465,336");
    expect(text).toContain("55,586,360,723");
  });

  it("[PDF-CR-2] 행 없음 → 명세표·참조 문구 없음(현행 표시) · ③ 265,465,336 · ⑧ 55,586,360,723", () => {
    const text = pdfText(caseK());
    expect(text).not.toContain(BESSHI_P2_RESERVE_ROWS.title);
    expect(text).not.toContain(BESSHI_P2_RESERVE_ROWS.ref);
    expect(text).toContain("265,465,336");
    expect(text).toContain("55,586,360,723");
  });
});
