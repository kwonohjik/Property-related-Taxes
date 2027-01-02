/**
 * anchor: SR1225-120 후속 — 화면의 「신고 시기 답 — 확인 필요」 줄이 서버 PDF에 빠졌다. 단건 · 함께 양도 · 연간 합산 PDF 입력에 같은 문구를 싣고
 * 조정대상지역 확인 줄처럼 항목 선택과 무관하게 그린다. 겸용 결과는 서버 PDF 없이 화면 인쇄만 쓰므로 화면 줄이 그대로 찍힌다.
 */
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { filedFrom2027NoAnswerNotice, filedFrom2027PdfNotes } from "@/lib/calc/surcharge-relief-scope";
import { C, houseForm } from "./_helpers/sr1225-e2-forms";

const form = (filingDate: string, filedFrom2027 = "no") => houseForm("2014-01-01", "2026-11-30", [C()], { filedFrom2027, filingDate }, { surchargeReliefHouse: "yes" });

function collectPdf(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) collectPdf(c, out); return out; }
  const el = node as ReactElement<{ children?: unknown }> & { type?: unknown };
  if (typeof el.type === "function") { collectPdf((el.type as (p: unknown) => unknown)(el.props), out); return out; }
  collectPdf((el.props ?? {}).children, out);
  return out;
}
const pdfText = (taxType: string, inputData: Record<string, unknown>) =>
  collectPdf(ResultPdfDocument({ taxType, taxTypeLabel: "양도소득세", createdAt: "2027-05-20", resultData: { totalTax: 0 }, inputData, selectedSectionIds: [] })).join("");

describe("신고 시기 확인 필요 줄 — PDF", () => {
  it("화면 줄과 같은 문구를 싣는다(건이 여럿이면 자산 이름을 붙인다)", () => {
    const f = form("2027-05-20");
    const text = filedFrom2027NoAnswerNotice(f)!;
    for (const taxType of ["transfer", "transfer_multi"]) {
      const t = pdfText(taxType, { filedFrom2027Notes: filedFrom2027PdfNotes([{ form: f, label: "자산 2" }]) });
      expect(t).toContain("신고 시기 답 — 확인 필요 · 자산 2");
      expect(t).toContain(text);
    }
  });

  it("대조 — 고지할 것이 없으면 그리지 않는다", () => {
    const notes = filedFrom2027PdfNotes([{ form: form("2026-12-31", "yes") }, { form: null }]);
    expect(notes).toEqual([]);
    expect(pdfText("transfer", { filedFrom2027Notes: notes })).not.toContain("신고 시기 답");
  });

  it.each([
    "components/calc/results/TransferTaxResultView.tsx",
    "components/calc/results/MultiTransferTaxResultView.tsx",
    "components/calc/results/BundledAllocationCard.tsx",
  ])("%s 의 PDF 입력이 싣는다", (file) => {
    expect(readFileSync(file, "utf8")).toContain("filedFrom2027Notes: filedFrom2027PdfNotes(");
  });
});
