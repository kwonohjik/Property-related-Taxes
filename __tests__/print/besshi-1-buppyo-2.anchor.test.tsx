/**
 * 별지 제1호서식 부표 2 — 어댑터·화면·PDF
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */
import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiFb1Buppyo2Section } from "@/components/calc/inheritance/besshi-1-buppyo-2";
import { buildBesshi1Buppyo2Data } from "@/lib/calc/besshi-1-buppyo-2-data";
import { InheritanceFb1Buppyo2PdfDocument } from "@/lib/pdf/InheritanceFb1Buppyo2PdfDocument";
import type { EstateItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

// 다운로드 버튼은 브라우저 전용(PDFDownloadLink) — Node에서 불러오면 잡히지 않는 오류가 난다
vi.mock("@/components/calc/inheritance/besshi-1-buppyo-2/Fb1Buppyo2PdfDownloadButton", () => ({ Fb1Buppyo2PdfDownloadButton: () => null }));

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

/** 어댑터가 읽는 칸만 채운 결과 */
const RESULT = {
  valuationResults: [],
  deductionDetail: {
    familyBusinessDeduction: 100,
    familyBusinessDetail: { deduction: 100, excludedEstateItemIds: [], usedDirectInput: true, finalValue: 100 },
  },
} as unknown as InheritanceTaxResult;

const STOCK: EstateItem = {
  id: "s", category: "unlisted_stock", name: "해성", marketValue: 600_000_000, familyBusinessCategory: "corporate_stock",
  corporateBusinessAssets: [{ kind: "building", name: "공장", value: 500_000_000 }],
};
const LAND: EstateItem = {
  id: "l", category: "real_estate_land", name: "공장용지", marketValue: 300_000_000,
  familyBusinessCategory: "business_real_estate", familyBusinessLeasedValue: 100_000_000, monthlyRent: 1_000_000,
};

const build = (items: EstateItem[]) => buildBesshi1Buppyo2Data(RESULT, items, undefined, "2026-02-10")!;

describe("가업 부표 2", () => {
  it("법인은 입력한 목록, 개인 자산은 임대 부분을 뺀 평가액", () => {
    expect(build([STOCK]).rows).toEqual([{ code: "②", name: "공장", value: 500_000_000 }]);
    expect(build([LAND]).rows).toEqual([{ code: "①", name: "공장용지", value: 200_000_000 }]);
  });

  it("임대료·보증금을 지운 자산에 남은 임대 부분 값은 빼지 않는다(부표 1·공제와 같음)", () => {
    expect(build([{ ...LAND, monthlyRent: undefined }]).rows).toEqual([{ code: "①", name: "공장용지", value: 300_000_000 }]);
  });

  it("법인 목록이 없으면 빈 서식과 안내", () => {
    const d = build([{ ...STOCK, corporateBusinessAssets: undefined }]);
    expect(d.rows).toEqual([]);
    expect(d.notes[0]).toContain("법인의 사업용 자산 목록");
  });

  it("화면은 빈 줄까지 18줄, PDF 1쪽", async () => {
    const d = build([STOCK]);
    render(<BesshiFb1Buppyo2Section data={d} />);
    expect(screen.getByTestId("fbb2-row-1").textContent).toBe("1②공장500,000,000");
    expect(screen.getByTestId("fbb2-row-18").textContent).toBe("");
    const buf = await renderToBuffer(<InheritanceFb1Buppyo2PdfDocument data={d} />);
    expect((await getDocument({ data: new Uint8Array(buf) }).promise).numPages).toBe(1);
  });
});
