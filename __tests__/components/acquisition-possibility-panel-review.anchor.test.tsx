/**
 * 취득세 감면 코드 리뷰 2026-12 AR-12 — 「추가 감면·배제 가능성」 패널이 성립할 수 없는 제안을 내지 않는다
 * · AR-13 — 자경농지 카드가 원시취득 원인에 보이지 않고, 엔진 불성립 사유에 영문 원인 코드가 없다
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { ReductionPossibilityPanel } from "@/components/calc/results/acquisition/ReductionPossibilityPanel";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { agriFieldFlags } from "@/lib/calc/acquisition-agri-fields";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

afterEach(cleanup);

function panel(input: Partial<AcquisitionTaxInput>) {
  const r = calcAcquisitionTax({ acquiredBy: "individual", reportedPrice: 0, ...input } as AcquisitionTaxInput);
  return render(<ReductionPossibilityPanel result={r} isIndividual />).container.textContent ?? "";
}
const house = { propertyType: "housing", balancePaymentDate: "2025-06-01", houseCountAfter: 1, areaSqm: 84, isMetropolitanRegion: true } as const;

describe("AR-12 가능성 패널", () => {
  it("토지·건물 상속 — 상속 1가구 1주택 세율특례 제안 없음 · 주택 상속은 제안", () => {
    expect(panel({ propertyType: "land", acquisitionCause: "inheritance", standardValue: 300_000_000, balancePaymentDate: "2025-06-01" })).not.toContain("상속 1가구 1주택");
    expect(panel({ propertyType: "building", acquisitionCause: "inheritance", standardValue: 300_000_000, balancePaymentDate: "2025-06-01" })).not.toContain("상속 1가구 1주택");
    expect(panel({ ...house, acquisitionCause: "inheritance", standardValue: 300_000_000 })).toContain("상속 1가구 1주택");
  });
  it("주택 매매 13억 — 생애최초 제안 없음 · 12억은 제안", () => {
    expect(panel({ ...house, acquisitionCause: "purchase", reportedPrice: 1_300_000_000 })).not.toContain("생애최초");
    expect(panel({ ...house, acquisitionCause: "purchase", reportedPrice: 1_200_000_000 })).toContain("생애최초");
  });
  it("주택 공매·경매 3억 — 생애최초 제안(엔진이 감면하는 원인)", () => {
    expect(panel({ ...house, acquisitionCause: "auction", reportedPrice: 300_000_000 })).toContain("생애최초");
  });
});


describe("AR-13 자경농지 카드 — 원시취득 원인에는 숨김 · 엔진 사유에 영문 코드 없음", () => {
  const form = (cause: string): FormState => ({ ...INITIAL_FORM, propertyType: "land_farmland", acquiredBy: "individual", acquisitionCause: cause, balancePaymentDate: "2025-06-01" } as FormState);
  it("매립·신축은 카드 숨김 · 매매·상속은 보임", () => {
    expect(agriFieldFlags(form("reclamation")).selfCultCard).toBe(false);
    expect(agriFieldFlags(form("new_construction")).selfCultCard).toBe(false);
    expect(agriFieldFlags(form("purchase")).selfCultCard).toBe(true);
    expect(agriFieldFlags(form("inheritance")).selfCultCard).toBe(true);
  });
  it("엔진 직접 호출(매립) — 사유에 영문 원인 코드가 없다", () => {
    const r = calcAcquisitionTax({
      propertyType: "land_farmland", acquiredBy: "individual", acquisitionCause: "reclamation", reportedPrice: 100_000_000,
      balancePaymentDate: "2025-06-01", isSelfCultivatedFarmer: true,
    } as unknown as AcquisitionTaxInput);
    const reasons = (r.selfCultivationReductionDetail?.ineligibleReasons ?? []).join(" ");
    expect(reasons).toContain("원시취득");
    expect(reasons).not.toContain("reclamation");
  });
});
