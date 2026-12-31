/**
 * 별지 제9호서식 부표 8 — 어댑터·화면·PDF, 재산종류코드 14
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */
import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiBuppyo8Section } from "@/components/calc/inheritance/besshi-buppyo-8";
import { buildBesshi8Data } from "@/lib/calc/besshi-buppyo-8-data";
import { estateTypeCodeOf } from "@/components/calc/results/inheritance-filing-form-helpers";
import { InheritanceBuppyo8PdfDocument } from "@/lib/pdf/InheritanceBuppyo8PdfDocument";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

// 다운로드 버튼은 브라우저 전용(PDFDownloadLink) — Node에서 불러오면 잡히지 않는 오류가 난다
vi.mock("@/components/calc/inheritance/besshi-buppyo-8/Buppyo8PdfDownloadButton", () => ({ Buppyo8PdfDownloadButton: () => null }));

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const HEIRS: Heir[] = [{ id: "c1", relation: "child", name: "일", residentNumber: "730101-1234567" }];
const WORK: EstateItem = {
  id: "a", category: "other", name: "산수화", marketValue: 30_000_000,
  artworkInfo: { workCode: "02", artist: "작가" }, heirAllocations: [{ heirId: "c1", amount: 30_000_000 }],
};

describe("부표 8", () => {
  it("작품 정보를 켠 기타재산만 — 배분이 없으면 상속인 칸을 비운다", () => {
    expect(buildBesshi8Data([{ ...WORK, artworkInfo: undefined }], HEIRS)).toBeNull();
    expect(buildBesshi8Data([WORK], HEIRS)!.rows).toMatchObject([{ heirName: "일", workCode: "02", title: "산수화", value: 30_000_000 }]);
    const free = buildBesshi8Data([{ ...WORK, heirAllocations: undefined }], HEIRS)!;
    expect([free.rows[0].heirName, free.rows[0].value]).toEqual(["", 30_000_000]);
  });

  it("재산종류코드 14", () => {
    expect(estateTypeCodeOf(WORK)).toBe("14");
    expect(estateTypeCodeOf({ category: "other" })).toBe("12");
  });

  it("화면 줄과 PDF 1쪽", async () => {
    const d = buildBesshi8Data([WORK], HEIRS)!;
    render(<BesshiBuppyo8Section data={d} />);
    expect(screen.getByTestId("bp8-row-1").textContent).toBe("1일730101-123456702작가산수화30,000,000");
    const buf = await renderToBuffer(<InheritanceBuppyo8PdfDocument data={d} />);
    expect((await getDocument({ data: new Uint8Array(buf) }).promise).numPages).toBe(1);
  });
});
