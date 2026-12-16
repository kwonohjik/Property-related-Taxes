/**
 * 지특법 §36의3② 공동취득 총 감면액 한도 anchor — 2026-12-16 감면 갭 R6
 * 「2인 이상이 공동으로 주택을 취득하는 경우에는 해당 주택에 대한 … 총 감면액은 300만원(200만원) 이하」
 * 2022.6.21. 이후 취득부터(법률 제19232호 부칙 제5조).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

// 5억 주택 지분 50% — 지분 가액 2억5천만, 세율은 전체 가액(5억) 기준 1% → 본세 2,500,000
const half = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: 250_000_000,
    balancePaymentDate: "2026-03-01",
    houseCountAfter: 1,
    isRegulatedArea: false,
    isFirstHome: true,
    acquisitionOwnershipShare: 0.5,
    ...x,
  } as AcquisitionTaxInput);

describe("R6 §36의3② 공동취득 한도", () => {
  it("다른 공동취득자 감면 0 → 한도 200만원 그대로", () => {
    const r = half({ firstHomeCoAcquirersReduction: 0 });
    expect(r.acquisitionTax).toBe(2_500_000);
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(2_000_000);
  });
  it("다른 공동취득자가 1,250,000 감면 → 남은 750,000만", () => {
    const r = half({ firstHomeCoAcquirersReduction: 1_250_000 });
    expect(r.reductionAmount).toBe(750_000);
    expect(r.warnings.join(" ")).toContain("750,000원이 이 취득자의 한도");
  });
  it("다른 공동취득자가 200만원 전부 감면 → 0 + 확인 필요", () => {
    const r = half({ firstHomeCoAcquirersReduction: 2_000_000 });
    expect(r.reductionAmount).toBe(0);
    expect(r.warnings.join(" ")).toContain("남은 공동취득 한도가 0원");
  });
  it("미입력 → 감면하지 않음(확인 필요)", () => {
    const r = half();
    expect(r.reductionAmount).toBe(0);
    expect(r.warnings.join(" ")).toContain("(확인 필요) 지분 취득");
  });
  it("단독 취득(지분 1)은 이 칸을 보지 않는다", () => {
    const r = half({ acquisitionOwnershipShare: undefined, reportedPrice: 250_000_000 });
    expect(r.reductionAmount).toBe(2_000_000);
  });
  it("2022.6.20. 이전 취득(종전 ① — 한도 없음)은 이 칸을 보지 않는다", () => {
    const r = half({ balancePaymentDate: "2022-06-20", firstHomeIncomeWithin70M: true, isMetropolitanRegion: false });
    expect(r.warnings.join(" ")).not.toContain("(확인 필요) 지분 취득");
  });
});
