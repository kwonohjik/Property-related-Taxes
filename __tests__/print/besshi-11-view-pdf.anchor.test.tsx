/**
 * 별지 제11호서식 — 화면 서식·PDF
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §4
 */
import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { Besshi11Section } from "@/components/calc/inheritance/besshi-11";
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import { InheritanceBesshi11PdfDocument } from "@/lib/pdf/InheritanceBesshi11PdfDocument";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

// 다운로드 버튼은 브라우저 전용(PDFDownloadLink) — Node에서 불러오면 잡히지 않는 오류가 난다
vi.mock("@/components/calc/inheritance/besshi-11/Besshi11PdfDownloadButton", () => ({ Besshi11PdfDownloadButton: () => null }));

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const DATA: Besshi11Data = {
  applicantName: "일", applicantResidentNumber: "", decedentName: "피상", decedentResidentNumber: "",
  hasFamilyBusinessPortion: false, hasGeneralPortion: true,
  filingDeadline: "2026-08-31", totalPayable: 155_006_000, firstPayment: 25_834_350, deferred: 129_171_650,
  rounds: [1, 2, 3, 4, 5].map((no) => ({ no, dueDate: `${2026 + no}-08-31`, total: 29_000_000 + no })),
  signers: ["일", "이"], attachment: null, notes: ["주석"],
};
const WITH_SUB: Besshi11Data = {
  ...DATA,
  attachment: { details: null, payableTax: 155_006_000, grossEstate: 900_000_000, deduction: 0, installmentTax: 51_668_666 },
};

const pages = async (data: Besshi11Data) => {
  const buf = await renderToBuffer(<InheritanceBesshi11PdfDocument data={data} />);
  return (await getDocument({ data: new Uint8Array(buf) }).promise).numPages;
};

describe("별지 11호 화면·PDF", () => {
  it("⑧~⑪과 1~20회 칸, 신청인 줄", () => {
    render(<Besshi11Section data={DATA} />);
    expect(screen.getByTestId("b11-box-8").textContent).toContain("129,171,650");
    expect(screen.getByTestId("b11-date-1").textContent).toContain("2027.8.31");
    expect(screen.getByTestId("b11-tax-1").textContent).toContain("29,000,001");
    expect(screen.getByTestId("b11-no-11").textContent).toContain("20회");
    expect(screen.getByTestId("b11-sheet").textContent).toContain("신청인  이  (서명 또는 인)");
    expect(screen.queryByTestId("b11-attachment")).toBeNull();
  });

  it("PDF — 본표 1쪽, 부표가 있으면 2쪽", async () => {
    expect(await pages(DATA)).toBe(1);
    expect(await pages(WITH_SUB)).toBe(2);
  });
});
