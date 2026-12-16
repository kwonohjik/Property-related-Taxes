/**
 * 지특법 §36의3② 공동취득 총 감면액 한도 anchor — 2026-12-16 감면 갭 R6
 * 「2인 이상이 공동으로 주택을 취득하는 경우에는 해당 주택에 대한 … 총 감면액은 300만원(200만원) 이하」
 * 2022.6.21. 이후 취득부터(법률 제19232호 부칙 제5조).
 *
 * 취득자별 한도 = 총 한도 × 취득 지분 — 다른 공동취득자가 감면을 받는지와 관계없다.
 * 조세심판원 2025지2487(2026.5.28.): 부부 1/2씩 · 한 사람만 감면 대상 → 그 사람 한도는 200만원이 아니라 지분만큼(100만원).
 * 「공유자 중 1인의 감면적용 여부에 따라 그 외 공유자의 세부담이 달라지는 것은 … 타당하지 않」고,
 * 행정안전부 지방세특례제도과-1198(2023.5.11.)도 지분비율로 한도를 적용한다.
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
const warns = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.join(" ");

describe("R6 §36의3② 공동취득 한도 = 총 한도 × 지분 (2025지2487)", () => {
  it("1/2 · 본세 2,500,000 → 한도 200만 × 1/2 = 1,000,000 감면 (다른 공동취득자 감면 여부 무관)", () => {
    const r = half();
    expect(r.acquisitionTax).toBe(2_500_000);
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(1_000_000);
    expect(warns(r)).toContain("1,000,000원이 이 취득자의 한도");
    expect(warns(r)).not.toContain("(확인 필요) 지분 취득");
  });

  it("1/2 · 본세 800,000(한도 이하) → 전액 800,000", () => {
    const r = half({ reportedPrice: 80_000_000 });
    expect(r.acquisitionTax).toBe(800_000);
    expect(r.reductionAmount).toBe(800_000);
  });

  it("1/3 · 본세 2,000,000 → 200만 × 1/3 = 666,666(원 미만 절사)", () => {
    const r = half({ reportedPrice: 200_000_000, acquisitionOwnershipShare: 1 / 3 });
    expect(r.acquisitionTax).toBe(2_000_000);
    expect(r.reductionAmount).toBe(666_666);
  });

  it("단독 취득(지분 없음) → 한도 200만원 그대로", () => {
    const r = half({ acquisitionOwnershipShare: undefined });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(warns(r)).not.toContain("공동취득 —");
  });

  it("지분 취득이어도 §13의2 중과 미적용(①괄호)은 유지 — 조정 2주택 1/2 → 1% 산출 후 1,000,000 감면", () => {
    const r = half({ isRegulatedArea: true, houseCountAfter: 2, isMetropolitanRegion: true });
    expect(r.isSurcharged).toBe(false);
    expect(r.appliedRate).toBe(0.01);
    expect(r.reductionAmount).toBe(1_000_000);
  });

  it("2022.6.20. 이전 취득(종전 ① — 한도 없음)은 지분 한도를 보지 않는다", () => {
    const r = half({ balancePaymentDate: "2022-06-20", firstHomeIncomeWithin70M: true, isMetropolitanRegion: false });
    expect(warns(r)).not.toContain("공동취득 —");
  });
});
