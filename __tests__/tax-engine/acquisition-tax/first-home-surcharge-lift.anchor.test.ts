/**
 * 생애최초 감면 × §13의2 다주택 중과 anchor — 지방세특례제한법 §36의3①
 * 「…지방세를 감면(이 경우 「지방세법」 제13조의2의 세율을 적용하지 아니한다)한다」(2020.8.12. 신설부터 현행까지 같은 괄호).
 * 주택분양권·주거용 오피스텔(지방세법 §13의3 — 주택 수 가산)만 가진 무주택자 등이 닿는다.
 * 출산·양육(§36의5)·전세사기(§36의4)에는 괄호가 없어, 그 감면을 고르면 중과세율 세액에서 감면한다 — §180 비교.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const buy = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: 500_000_000,
    balancePaymentDate: "2026-03-01",
    isRegulatedArea: true,
    houseCountAfter: 2,
    isMetropolitanRegion: true,
    areaSqm: 84,
    ...x,
  } as AcquisitionTaxInput);
const birth = { isBirthChildcare: true, childBirthDate: "2025-12-01", birthOneHomeHousehold: true } as Partial<AcquisitionTaxInput>;

describe("생애최초 × §13의2 중과 — 중과 대신 기본세율로 산출하고 감면", () => {
  it("L1 5억·조정 2주택·생애최초 → 1% 5,000,000 − 2,000,000 (종전 8% 40,000,000·감면 0)", () => {
    const r = buy({ isFirstHome: true });
    expect(r.isSurcharged).toBe(false);
    expect(r.appliedRate).toBe(0.01);
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.localEducationTax).toBe(500_000);
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.surchargeDetail?.surchargeExceptions?.join(" ")).toContain("제13조의2의 세율(8%)을 적용하지 아니하고");
  });

  it("L2 비조정 3주택·생애최초 → 8% 대신 1%", () => {
    const r = buy({ isFirstHome: true, isRegulatedArea: false, houseCountAfter: 3 });
    expect(r.appliedRate).toBe(0.01);
    expect(r.reductionAmount).toBe(2_000_000);
  });

  it("L3 생애최초 아님 → 8% 중과 유지 (대조군)", () => {
    const r = buy({ isFirstHome: false });
    expect(r.isSurcharged).toBe(true);
    expect(r.acquisitionTax).toBe(40_000_000);
  });

  it("L4 12억 초과 → 생애최초 불성립이라 중과 유지", () => {
    const r = buy({ isFirstHome: true, reportedPrice: 1_300_000_000 });
    expect(r.isSurcharged).toBe(true);
    expect(r.appliedRate).toBe(0.08);
    expect(r.reductionAmount).toBe(0);
  });
});

describe("§180 — 생애최초(중과 미적용) vs 출산·양육(중과세율 산출세액에서 감면)", () => {
  it("L5 기본세율 산출세액 500만 이하 → 출산·양육 면제(취득세 0)가 생애최초(3,000,000)보다 커서 출산·양육", () => {
    const r = buy({ isFirstHome: true, ...birth });
    expect(r.reductionType).toBe("birth_childcare");
    expect(r.appliedRate).toBe(0.08);
    expect(r.acquisitionTax - r.reductionAmount).toBe(0);
    expect(r.warnings.join(" ")).toContain("3,000,000원이지만, 출산·양육 감면은 중과세율(8%)");
  });

  it("L6 기본세율 산출세액 500만 초과(7억·1.67%) → 생애최초가 더 적어 생애최초", () => {
    // 생애최초: 7억 × 1.67%(§11①8호나목) 11,690,000 − 2,000,000 / 출산·양육: 8% 56,000,000 − 5,000,000
    const r = buy({ isFirstHome: true, reportedPrice: 700_000_000, ...birth });
    expect(r.reductionType).toBe("first_home");
    expect(r.isSurcharged).toBe(false);
    expect(r.acquisitionTax).toBe(11_690_000);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.warnings.join(" ")).toContain("51,000,000원 — 생애최초 감면(감면 뒤 취득세 9,690,000원)");
  });
});
