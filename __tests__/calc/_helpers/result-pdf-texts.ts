/**
 * 화면에서 「전체 선택 → 선택 항목 PDF」를 누르고, 그 버튼이 넘긴 값으로 PDF 글자를 만든다.
 * 쓰는 쪽은 `downloadSelectedPdf`를 `vi.mock`으로 가로채 mock을 넘긴다(vi.mock은 호이스팅되므로 헬퍼 안에서 걸 수 없다).
 */
import type { ReactElement } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { expect, type Mock } from "vitest";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";

function pdfTexts(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const c of node) pdfTexts(c, out);
    return out;
  }
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return pdfTexts((el.type as (p: unknown) => unknown)(el.props), out);
  return pdfTexts(el.props?.children, out);
}

interface PdfArgs { taxType: string; taxTypeLabel: string; resultData: Record<string, unknown>; inputData?: Record<string, unknown> }

export function pdfTextsFromView(downloadMock: Mock): string[] {
  fireEvent.click(screen.getByRole("button", { name: "전체 선택" }));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  expect(downloadMock).toHaveBeenCalledTimes(1);
  const [args, sections] = downloadMock.mock.calls[0] as [PdfArgs, string[]];
  return pdfTexts(
    ResultPdfDocument({
      taxType: args.taxType, taxTypeLabel: args.taxTypeLabel, createdAt: "2026-06-10",
      resultData: args.resultData, inputData: args.inputData, selectedSectionIds: sections,
    }),
  );
}
