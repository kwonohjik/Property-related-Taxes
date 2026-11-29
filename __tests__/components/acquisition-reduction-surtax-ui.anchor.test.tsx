/**
 * PR-2 화면 anchor — 감면받은 취득세의 지방교육세 감면·감면분 농특세 분해 표시
 * (계획: docs/00-pm/acquisition-reduction-surtax.plan.md PR-2)
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { AcquisitionSurchargeDetailCard } from "@/components/calc/AcquisitionSurchargeDetailCard";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const firstHome = (price: number, d: string, area: number, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: d,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: area,
    isFirstHome: true,
    isMetropolitanRegion: true,
    ...x,
  } as AcquisitionTaxInput);

const view = (r: ReturnType<typeof firstHome>) =>
  render(<AcquisitionTaxResultView result={r} isRegulatedArea={false} />).container.textContent ?? "";

describe("⑦ 결과 화면 — 감면 분해 행", () => {
  it("2021 수도권 3.5억 100㎡ 50% → 교육세 감면·감면분 농특세 행 · 감면 후 2,625,000", () => {
    const r = firstHome(350_000_000, "2021-03-01", 100, { firstHomeIncomeWithin70M: true });
    const t = view(r);
    expect(t).toContain("생애최초 감면 — 취득세 (-)");
    expect(t).toContain("지방교육세 감면 (-)");
    expect(t).toContain("175,000");
    expect(t).toContain("감면분 농어촌특별세 (+)");
    expect(t).toContain("350,000");
    // §5①6호 — 2% 치환 세액 7,000,000에 50% 재적용 → 6호 700,000 → 350,000
    expect(t).toContain("농어촌특별세 부과분 감면 (-)");
    expect(t).toContain("2,625,000");
  });

  it("2024 5억 59㎡ 정액 공제 → 교육세 감면·감면분 농특세 행 없음", () => {
    const t = view(firstHome(500_000_000, "2024-06-01", 59));
    expect(t).not.toContain("지방교육세 감면 (-)");
    expect(t).not.toContain("감면분 농어촌특별세 (+)");
    expect(t).not.toContain("농어촌특별세 부과분 감면");
  });

  it("상세 카드 — 「감면액 (최대 200만원)」 대신 취득세 감면액 + 분해", () => {
    const r = firstHome(350_000_000, "2021-03-01", 100, { firstHomeIncomeWithin70M: true });
    const t = render(<AcquisitionSurchargeDetailCard result={r} />).container.textContent ?? "";
    expect(t).not.toContain("최대 200만원");
    expect(t).toContain("지방교육세 감면");
    expect(t).toContain("감면분 농어촌특별세");
    expect(t).toContain("농어촌특별세 부과분 감면 (농어촌특별세법 §5①6호)");
  });
});
