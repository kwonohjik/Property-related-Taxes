/**
 * 별지 제9호서식 부표 6 — 어댑터·화면·PDF
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */
import { describe, it, expect, afterEach, beforeAll, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BesshiBuppyo6Section } from "@/components/calc/inheritance/besshi-buppyo-6";
import { buildBesshi6FromFamilyBusiness, buildBesshi6FromFarming } from "@/lib/calc/besshi-buppyo-6-data";
import { InheritanceBuppyo6PdfDocument } from "@/lib/pdf/InheritanceBuppyo6PdfDocument";
import { calcFamilyBusinessPostMgmt } from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import type { FamilyBusinessPostMgmtInput } from "@/lib/tax-engine/types/inheritance-family-business-postmgmt.types";
import type { FarmingPostMgmtInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

// 다운로드 버튼은 브라우저 전용(PDFDownloadLink) — Node에서 불러오면 잡히지 않는 오류가 난다
vi.mock("@/components/calc/inheritance/besshi-buppyo-6/Buppyo6PdfDownloadButton", () => ({ Buppyo6PdfDownloadButton: () => null }));

afterEach(cleanup);
beforeAll(registerLocalTestFonts);

const ORIGINAL = { taxableEstateValue: 5_000_000_000, totalDeduction: 3_000_000_000, deductionLimit: 5_000_000_000, taxBase: 2_000_000_000, rawTotalDeduction: 3_000_000_000, appraisalFee: 0 };
const FB: FamilyBusinessPostMgmtInput = {
  appliedDeduction: 1_000_000_000,
  originalReturn: ORIGINAL,
  deathDate: "2024-03-10",
  filingDeadline: "2024-09-30",
  ofzExemptionActive: false,
  annualInterestRate: 0.031,
  violations: [{ date: "2025-10-01", type: "business_cessation", cessationSubType: "business_pause" }],
};
const FARM: FarmingPostMgmtInput = {
  violation: "asset_disposed",
  violationDate: "2025-10-01",
  inheritanceStartDate: "2024-03-10",
  filingDeadline: "2024-09-30",
  originalReturn: ORIGINAL,
  interestRate: 0.031,
  disposedFarmingAssetValue: 400_000_000,
  totalFarmingAssetValue: 1_000_000_000,
};

const fbForms = () =>
  buildBesshi6FromFamilyBusiness(calcFamilyBusinessPostMgmt(FB), {
    deathDate: FB.deathDate,
    appliedDeduction: FB.appliedDeduction,
    annualInterestRate: FB.annualInterestRate,
  });
const farmForms = () => buildBesshi6FromFarming(calcFarmingPostMgmt(1_000_000_000, FARM), FARM, 1_000_000_000);

describe("부표 6", () => {
  it("가업 — ⑲·㉒·㉙·㉛·㉟", () => {
    const [f] = fbForms();
    expect([f.code, f.deduction, f.addback, f.days]).toEqual(["02", 1_000_000_000, 1_000_000_000, 366]);
    expect(f.interest).toBe(Math.floor((f.tax * 366 * 31) / (365 * 1000)));
    expect(f.payable).toBe(f.tax + f.interest);
  });

  it("영농 일부 처분 — ㉔·㉕·㉖", () => {
    const [f] = farmForms();
    expect([f.code, f.addback, f.disposedValue, f.totalValue, f.days]).toEqual(["07", 400_000_000, 400_000_000, 1_000_000_000, 366]);
  });

  it("추징이 없으면 서식이 없다", () => {
    const late: FarmingPostMgmtInput = { ...FARM, violationDate: "2030-01-01" };
    expect(buildBesshi6FromFarming(calcFarmingPostMgmt(1_000_000_000, late), late, 1_000_000_000)).toEqual([]);
  });

  it("화면은 해당 단만 채우고 PDF는 1쪽", async () => {
    render(<BesshiBuppyo6Section forms={farmForms()} />);
    expect(screen.getByTestId("bp6-r20").textContent).toBe("⑳ 가업상속 공제금액㉓ 영농상속 공제금액1,000,000,000");
    expect(screen.getByTestId("bp6-r26").textContent).toContain("400,000,000");
    const buf = await renderToBuffer(<InheritanceBuppyo6PdfDocument forms={farmForms()} />);
    expect((await getDocument({ data: new Uint8Array(buf) }).promise).numPages).toBe(1);
  });
});
