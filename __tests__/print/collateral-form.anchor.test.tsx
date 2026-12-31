/**
 * 납세담보제공서 — 어댑터·화면·PDF
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */
import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { CollateralFormSection } from "@/components/calc/inheritance/collateral-form";
import { buildCollateralFormData } from "@/lib/calc/collateral-form-data";
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import { InheritanceCollateralPdfDocument } from "@/lib/pdf/InheritanceCollateralPdfDocument";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

// 다운로드 버튼은 브라우저 전용(PDFDownloadLink) — Node에서 불러오면 잡히지 않는 오류가 난다
vi.mock("@/components/calc/inheritance/collateral-form/CollateralPdfDownloadButton", () => ({ CollateralPdfDownloadButton: () => null }));

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const INSTALLMENT = {
  applicantName: "일", applicantResidentNumber: "", deferred: 100_000_000,
  rounds: [{ no: 1, dueDate: "2027-08-31", total: 55_000_000 }, { no: 2, dueDate: "2028-08-31", total: 53_000_001 }],
} as unknown as Besshi11Data;

describe("납세담보제공서", () => {
  it("국세 + 가산금 = 계, 토지는 120%·보증서는 110%", () => {
    const land = buildCollateralFormData(INSTALLMENT, { kind: "토지", amount: "100000000" }, "2026-02-10");
    expect([land.nationalTax, land.surcharge, land.total, land.taxYear]).toEqual([100_000_000, 8_000_001, 108_000_001, "2026년"]);
    expect(land.notes[0]).toContain("129,600,002원");
    expect(land.notes.at(-1)).toContain("29,600,002원 적습니다");
    expect(buildCollateralFormData(INSTALLMENT, { kind: "납세보증서" }, "2026-02-10").notes[0]).toContain("118,800,002원");
  });

  it("화면 줄과 PDF 1쪽", async () => {
    const d = buildCollateralFormData(INSTALLMENT, { kind: "토지", location: "서울" }, "2026-02-10");
    render(<CollateralFormSection data={d} />);
    expect(screen.getByTestId("cf-tax-1").textContent).toBe("상속세2026년100,000,0008,000,001108,000,001");
    expect(screen.getByTestId("cf-location").textContent).toContain("서울");
    const buf = await renderToBuffer(<InheritanceCollateralPdfDocument data={d} />);
    expect((await getDocument({ data: new Uint8Array(buf) }).promise).numPages).toBe(1);
  });
});
