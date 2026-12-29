/**
 * 별지 제9호서식 부표 7 — 가업상속 납부유예 추징 계산·PDF
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */
import { describe, it, expect, beforeAll } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { calcDeferralRecapture, type DeferralRecaptureInput } from "@/lib/tax-engine/deductions/family-business-deferral-recapture";
import { bp7Blocks } from "@/components/calc/inheritance/besshi-buppyo-7/besshi-buppyo-7-table";
import { InheritanceBuppyo7PdfDocument } from "@/lib/pdf/InheritanceBuppyo7PdfDocument";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

beforeAll(registerLocalTestFonts);

const BASE: DeferralRecaptureInput = {
  inheritanceStartDate: new Date("2024-02-10"),
  filingDeadline: new Date("2024-08-31"),
  violationDate: new Date("2025-08-31"),
  deferredTax: 100_000_000,
  code: "02",
};

describe("납부유예 추징 (§72의2③·영 §69의3)", () => {
  it("이자율이 바뀌면 구간별 율 — 3.5% 201일 + 3.1% 164일", () => {
    const r = calcDeferralRecapture(BASE);
    expect([r.recaptureTax, r.days]).toEqual([100_000_000, 365]);
    expect(r.segments.map((s) => [s.days, s.interest])).toEqual([[201, 1_927_397], [164, 1_392_876]]);
    expect(r.payable).toBe(103_320_273);
  });

  it("재차 납부유예분은 율의 50%", () => {
    const r = calcDeferralRecapture({ ...BASE, isRenewedDeferral: true });
    expect(r.segments.map((s) => s.interest)).toEqual([963_698, 696_438]);
  });

  it("01 처분 — 40% 미만은 추징 없음, 이상이면 처분 비율", () => {
    expect(calcDeferralRecapture({ ...BASE, code: "01", disposalPercent: 39.99 }).recaptureTax).toBe(0);
    expect(calcDeferralRecapture({ ...BASE, code: "01", disposalPercent: 45 }).recaptureTax).toBe(45_000_000);
  });

  it("03 지분 감소 — 5년 이내 전부, 5년 후 B÷C", () => {
    const share = { ...BASE, code: "03" as const, decreasedSharePercent: 10, initialSharePercent: 60 };
    expect(calcDeferralRecapture(share).recaptureTax).toBe(100_000_000);
    expect(calcDeferralRecapture({ ...share, violationDate: new Date("2029-03-01") }).recaptureTax).toBe(16_666_666);
  });

  it("서식 ⑳·㉕와 PDF 1쪽", async () => {
    const data = { deathDate: "2024-02-10", code: "02" as const, deferredTax: 100_000_000, result: calcDeferralRecapture(BASE), reapply: false };
    const cells = bp7Blocks(data).flatMap((b) => b.rows);
    expect(cells.find((r) => r.key === "20")!.cells[1].text).toBe("100%");
    expect(cells.find((r) => r.key === "25")!.cells[1].text).toBe("103,320,273");
    const buf = await renderToBuffer(<InheritanceBuppyo7PdfDocument data={data} />);
    expect((await getDocument({ data: new Uint8Array(buf) }).promise).numPages).toBe(1);
  });
});
