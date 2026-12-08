/**
 * anchor: RO2612 S4 — 취득세 「계산 과정」 본세 산식에 법인·공장 중과 내부 id가 찍혔다 (C3 view-18 잔여)
 *
 * view-18은 법인 중과 카드만 한국어 라벨로 고쳤고, 엔진 계산 과정 산식(acquisition-tax-steps bonseRateExpr)은
 * 「과세표준 1,000,000,000 × metro_corp_5yr 중과세율 8.0% = 80,000,000」이었다. 계산 과정은 접혀 있어도
 * 인쇄된다(print-wiring-02) — 내부 id가 인쇄물에 나간다. 실제 엔진 결과로 렌더해 확인한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

describe("법인·공장 중과 — 계산 과정 본세 산식은 한국어 유형", () => {
  it("과밀억제권역 법인 설립 5년 이내 토지 10억 — 본세 산식에 내부 id 없음", () => {
    const r = calcAcquisitionTax({
      propertyType: "land",
      acquisitionCause: "purchase",
      reportedPrice: 1_000_000_000,
      acquiredBy: "corporation",
      isMetropolitanCongestion: true,
      isWithin5YearsOfEstablishment: true,
      balancePaymentDate: "2024-06-01",
    } as AcquisitionTaxInput);
    expect(r.acquisitionTax).toBe(80_000_000);
    const bonse = r.steps.find((s) => s.label === "취득세 본세")!;
    expect(bonse.formula).toBe(
      "과세표준 1,000,000,000 × 중과세율 8.0% (대도시 법인 설립·전입 5년 이내 취득) = 80,000,000",
    );
    const t = render(<AcquisitionTaxResultView result={r} />).container.textContent ?? "";
    expect(t).not.toContain("metro_corp_5yr");
  });
});
