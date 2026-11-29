/**
 * PR-2 anchor (계획: docs/00-pm/acquisition-pre-17473-era.plan.md U-1)
 *
 * 2020.8.12. 전 취득(법률 제17473호 부칙 제2조)·2020.7.10. 이전 매매계약(부칙 제6조)은 §13의2 대신
 * 종전 규정으로 계산된다. 현행 §13의2 체계를 그리는 중과 흐름도·주택 수별 세율표는 숨기고,
 * 결과 전 사이드바 추정에도 §13의2 세율(8%·12%)을 내지 않는다.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const purchase = (balancePaymentDate: string, over: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: 500_000_000,
    isRegulatedArea: true,
    houseCountAfter: 4,
    balancePaymentDate,
    ...over,
  } as AcquisitionTaxInput);

const text = (r: ReturnType<typeof purchase>) => {
  const { container } = render(<AcquisitionTaxResultView result={r} isRegulatedArea />);
  return (container.textContent ?? "").replace(/\s+/g, " ");
};

describe("결과 화면 — 종전 규정 결과에는 현행 §13의2 카드가 없다", () => {
  it("2020-03-01 매매 4주택(before_enforcement) → 흐름도·시나리오표 없음", () => {
    const t = text(purchase("2020-03-01"));
    expect(t).not.toContain("중과세율 결정 흐름");
    expect(t).not.toContain("보유 주택 수별 세율 시뮬레이션");
  });

  it("부칙 제6조(addenda_6) 결과도 숨김", () => {
    const r = purchase("2020-09-01", { saleContractDate: "2020-07-01", hasContractDepositProof: true, ownedHouseAtSaleContract: true });
    expect(r.pre17473Regime).toBe("addenda_6");
    const t = text(r);
    expect(t).not.toContain("중과세율 결정 흐름");
    expect(t).not.toContain("보유 주택 수별 세율 시뮬레이션");
  });

  it("현행 체계 2021 매매 → 두 카드가 그대로 나온다(형제 안전망)", () => {
    const t = text(purchase("2021-03-01"));
    expect(t).toContain("중과세율 결정 흐름");
    expect(t).toContain("보유 주택 수별 세율 시뮬레이션");
  });
});

const form = (patch: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "individual",
  reportedPrice: "500,000,000",
  isRegulatedArea: true,
  houseCountAfter: "4",
  ...patch,
});

describe("사이드바 추정 — 2020.8.12. 전 취득이면 §13의2 세율을 내지 않는다", () => {
  it("2020-03-01 매매 4주택 → 4%(종전 4주택 이상)", () => {
    expect(computeAcquisitionSummary(form({ balancePaymentDate: "2020-03-01" })).estimatedBaseRate).toBe(
      "4% (2020.8.12. 전 — 종전 4주택 이상)"
    );
  });

  it("2019-06-01 매매 4주택 → 1%(4주택 규정 시행 전)", () => {
    expect(computeAcquisitionSummary(form({ balancePaymentDate: "2019-06-01" })).estimatedBaseRate).toBe(
      "1% (2020.8.12. 전 — §13의2 없음)"
    );
  });

  it("2021-03-01 매매 4주택 → 현행 12%", () => {
    expect(computeAcquisitionSummary(form({ balancePaymentDate: "2021-03-01" })).estimatedBaseRate).toContain("12%");
  });

  it("날짜 미입력 → 엔진은 오늘을 쓴다 → 현행 12%", () => {
    expect(computeAcquisitionSummary(form({ balancePaymentDate: "", registrationDate: "" })).estimatedBaseRate).toContain("12%");
  });
});
