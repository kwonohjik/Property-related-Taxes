/**
 * 재산세 결과 — 특례세율과 전세사기피해주택 경감이 겹칠 때 어느 쪽을 적용했는지 표시 (지방세법 §111의2④).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { JeonseFraudTaxRows } from "@/components/calc/results/PropertyJeonseFraudRows";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";

afterEach(cleanup);

function renderRows(area: number) {
  const r = calculatePropertyTax({
    objectType: "housing",
    publishedPrice: 500_000_000,
    isOneHousehold: true,
    targetDate: "2027-06-01",
    isJeonseFraudVictimHouse: true,
    jeonseFraudExclusiveArea: area,
    jeonseFraudFirstLiabilityYear: 2027,
  });
  render(<JeonseFraudTaxRows jf={r.jeonseFraudReduction} determinedTax={r.determinedTax} targetDate={r.targetDate} />);
  return screen.getByTestId("pt-one-house-duplicate-note").textContent ?? "";
}

describe("중복 배제 안내", () => {
  it("70㎡ — 특례세율이 적어 경감 미적용", () => {
    const t = renderRows(70);
    expect(t).toContain("전세사기피해주택 경감 미적용");
    expect(t).toContain("420,000");
    expect(t).toContain("427,500");
    expect(screen.queryByText(/확정세액 \(경감 후\)/)).toBeNull();
  });

  it("50㎡ — 경감이 적어 특례세율 미적용", () => {
    const t = renderRows(50);
    expect(t).toContain("특례세율 미적용");
    expect(t).toContain("285,000");
    expect(screen.getByText(/확정세액 \(경감 후\)/)).toBeTruthy();
  });
});
