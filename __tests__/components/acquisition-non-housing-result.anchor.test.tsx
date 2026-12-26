/**
 * 취득세 결과 화면 — 중과세율 결정 흐름·주택 수 검산은 주택 취득의 것이다(§13의2 · 영 §28의2~§28의6).
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const text = (o: Partial<AcquisitionTaxInput>) => {
  const result = calcAcquisitionTax({
    propertyType: "vessel", nonRealtyKind: "vessel_other", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 600_000_000, balancePaymentDate: "2026-07-01", ...o,
  });
  return render(<AcquisitionTaxResultView result={result} />).container.textContent ?? "";
};

const HOUSING_ONLY = ["중과세율 결정 흐름", "보유 주택 목록을 입력하면", "실효 주택 수·검산"];

describe("주택이 아닌 물건", () => {
  it("선박 — 주택용 흐름·주택 수·빈 출력 항목이 없다", () => {
    const t = text({});
    for (const s of [...HOUSING_ONLY, "중과 사유·배제·특례", "비주택 취득"]) expect(t).not.toContain(s);
  });
  it("고급선박 — 사치성 중과 사유와 출력 항목은 남는다", () => {
    const t = text({ isLuxuryProperty: true, luxuryType: "luxury_vessel" });
    expect(t).toContain("사치성 재산 단독 중과(§13⑤)");
    expect(t).toContain("중과 사유·배제·특례");
    for (const s of HOUSING_ONLY) expect(t).not.toContain(s);
  });
  it("건축물 — 다주택 중과 미적용 한 줄만 남는다", () => {
    const t = text({ propertyType: "building", nonRealtyKind: undefined });
    expect(t).toContain("비주택 취득 — 다주택 중과 §13의2① 미적용");
    expect(t).toContain("중과 사유·배제·특례");
    for (const s of HOUSING_ONLY) expect(t).not.toContain(s);
  });
});

it("주택은 그대로", () => {
  const t = text({ propertyType: "housing", nonRealtyKind: undefined, standardValue: 400_000_000, areaSqm: 84, houseCountAfter: 1 });
  for (const s of [...HOUSING_ONLY, "중과 사유·배제·특례"]) expect(t).toContain(s);
});
