/**
 * 「보유 주택 수별 세율 시뮬레이션」 표 — 표의 세율은 §11①8호(유상거래 주택)·§13의2① 세율이라, 증여·상속·원시취득
 * 주택은 어느 행도 현재 세율이 아니다. 대도시 법인 주택 증여(§13② 6.5%)에 「법인 (주택) 12%」가, 개인 증여(3.5%)에
 * 「1주택 (기본세율) 1%」가 「← 현재」로 강조되던 문제 (2026-12-15).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { RateScenarioTable } from "@/components/calc/results/acquisition/RateScenarioTable";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput, AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

const calc = (x: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquiredBy: "individual",
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 100,
    giftRelation: "other",
    contractDate: "2026-11-01",
    ...x,
  } as AcquisitionTaxInput);
const GIFT = { acquisitionCause: "gift", reportedPrice: 0, standardValue: 500_000_000, marketValue: 500_000_000 } as const;
const PURCHASE = { acquisitionCause: "purchase", reportedPrice: 500_000_000, standardValue: 500_000_000, balancePaymentDate: "2026-11-01" } as const;
const METRO_CORP = { acquiredBy: "corporation", isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true } as const;

function view(r: AcquisitionTaxResult, isCorporation: boolean) {
  const { container } = render(
    <RateScenarioTable result={r} isRegulatedArea={false} isCorporation={isCorporation} acquisitionValue={r.acquisitionValue} />,
  );
  const current = [...container.querySelectorAll("tbody tr")]
    .filter((tr) => tr.textContent?.includes("← 현재"))
    .map((tr) => tr.querySelector("td")?.textContent?.replace("← 현재", ""));
  return { current, text: container.textContent ?? "" };
}

describe("보유 주택 수별 세율 시뮬레이션 — 유상거래 주택만 현재 행 강조", () => {
  it("대도시 법인 주택 증여(§13② 6.5%) → 「법인 (주택) 12%」를 강조하지 않는다", () => {
    const r = calc({ ...GIFT, ...METRO_CORP });
    expect(r.acquisitionTax).toBe(32_500_000);
    const v = view(r, true);
    expect(v.current).toEqual([]);
    expect(v.text).toContain("증여·상속·원시취득은 해당 행이 없어 강조하지 않음");
  });

  it("개인 증여 3.5% → 「1주택 (기본세율) 1%」를 강조하지 않는다", () => {
    const r = calc(GIFT);
    expect(r.appliedRate).toBeCloseTo(0.035, 10);
    expect(view(r, false).current).toEqual([]);
  });

  it("형제: 법인 주택 매매 12% → 「법인 (주택)」 강조 그대로", () => {
    const r = calc({ ...PURCHASE, ...METRO_CORP });
    expect(r.acquisitionTax).toBe(60_000_000);
    const v = view(r, true);
    expect(v.current).toEqual(["법인 (주택)"]);
    expect(v.text).toContain("강조 행이 현재 적용 세율");
  });

  it("형제: 개인 1주택 매매 → 「1주택 (기본세율)」 강조 그대로", () => {
    expect(view(calc(PURCHASE), false).current).toEqual(["1주택 (기본세율)"]);
  });
});
