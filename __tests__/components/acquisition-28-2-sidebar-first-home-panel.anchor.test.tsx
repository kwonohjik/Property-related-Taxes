/**
 * @vitest-environment jsdom
 *
 * anchor: §28의2 후속 (#4366 남은 것)
 * - 사이드바 「예상 세율」이 시행령 §28의2 중과 제외(1호 저가·17호 미분양·2~16·18·19호 선택)를 반영한다 — 엔진 판정 함수 단일 진실.
 * - 결과 「추가 감면·배제 가능성」의 생애최초 감면 제안은 개인 취득자만(Step5 감면 칸과 같은 조건).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";
import { ReductionPossibilityPanel } from "@/components/calc/results/acquisition/ReductionPossibilityPanel";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

const CORP: FormState = {
  ...INITIAL_FORM,
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "corporation",
  reportedPrice: "500000000",
  standardValue: "500000000",
  balancePaymentDate: "2026-11-01",
};
const rate = (f: FormState) => computeAcquisitionSummary(f).estimatedBaseRate ?? "";

describe("사이드바 예상 세율 — §28의2", () => {
  it("법인 매매 · 호 선택 없음 → 12% (법인 중과)", () => {
    expect(rate(CORP)).toBe("12% (법인 중과)");
  });

  it("법인 매매 + 5호 → 기본세율 (중과 제외 §28의2)", () => {
    expect(rate({ ...CORP, acquiredHouseExclusion: "5" })).toBe("1% (중과 제외 §28의2)");
  });

  it("법인 매매 + 1호(전체 시가표준액 1억 이하, 수도권) → 기본세율", () => {
    expect(
      rate({ ...CORP, reportedPrice: "90000000", standardValue: "90000000", wholeHouseStandardValue: "90000000", isMetropolitanRegion: true }),
    ).toBe("1% (중과 제외 §28의2)");
  });

  it("개인 조정 3주택 + 6호 → 기본세율, 호 없음 → 12%", () => {
    const indiv: FormState = { ...CORP, acquiredBy: "individual", isRegulatedArea: true, houseCountAfter: "3" };
    expect(rate(indiv)).toContain("12%");
    expect(rate({ ...indiv, acquiredHouseExclusion: "6" })).toContain("(중과 제외 §28의2)");
  });

  it("엔진 요건 불충족(16호 수도권)이면 반영하지 않는다", () => {
    expect(rate({ ...CORP, acquiredHouseExclusion: "16", isMetropolitanRegion: true })).toBe("12% (법인 중과)");
  });

  it("취득일 모르면 반영하지 않는다", () => {
    expect(rate({ ...CORP, balancePaymentDate: "", acquiredHouseExclusion: "5" })).not.toContain("중과 제외");
  });
});

describe("생애최초 감면 제안 — 개인만", () => {
  const result = (acquiredBy: AcquisitionTaxInput["acquiredBy"]) =>
    calcAcquisitionTax({
      propertyType: "housing", acquiredBy, acquisitionCause: "purchase", houseCountAfter: 1,
      reportedPrice: 300_000_000, standardValue: 300_000_000, contractDate: "2026-11-01", balancePaymentDate: "2026-11-01",
    } as AcquisitionTaxInput);
  const text = (acquiredBy: AcquisitionTaxInput["acquiredBy"], isIndividual: boolean) =>
    render(<ReductionPossibilityPanel result={result(acquiredBy)} isIndividual={isIndividual} onGoToStep={() => {}} />).container.textContent ?? "";

  it("개인 → 제안", () => {
    expect(text("individual", true)).toContain("생애최초 주택 감면");
  });
  it("법인 → 제안 안 함", () => {
    expect(text("corporation", false)).not.toContain("생애최초 주택 감면");
  });
});
