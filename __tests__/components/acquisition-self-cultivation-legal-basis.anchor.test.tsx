/**
 * 자경농지 감면 결과 상세의 근거 조문 — 다른 감면 상세(§6②·§6④·§31의3·§73·§74)처럼
 * 결과 상세에 근거 목록을 싣고, 화면 카드와 PDF에 「근거:」 줄로 표시한다.
 * 감면 성립·불성립 모두 같은 근거를 보인다. 세액은 바뀌지 않는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { SelfCultivationDetailCard } from "@/components/calc/results/acquisition/SelfCultivationDetailCard";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

const BASIS = ["지방세특례제한법 §6①", "지방세특례제한법 시행령 §3①②"];
const LINE = "근거: 지방세특례제한법 §6① · 지방세특례제한법 시행령 §3①②";

const selfFarm = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "land_farmland", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 200_000_000, balancePaymentDate: "2026-06-01", isRegulatedArea: false,
    isSelfCultivatedFarmer: true, nonFarmIncomeBelowLimit: true, farmingYears: 5,
    farmlandOutsideUrbanArea: true, existingFarmlandArea: 0, farmlandArea: 3000, farmlandLocationDistance: 10,
    ...x,
  } as AcquisitionTaxInput);

describe("자경농지 결과 상세 — 근거 조문", () => {
  it("성립: 결과 상세 근거 목록 · 카드 「근거:」 줄 · 세액 그대로", () => {
    const r = selfFarm();
    const d = r.selfCultivationReductionDetail!;
    expect(d.isEligible).toBe(true);
    expect(d.reductionAmount).toBe(3_000_000);
    expect(d.legalBasis).toEqual(BASIS);
    expect(render(<SelfCultivationDetailCard detail={d} />).container.textContent).toContain(LINE);
  });
  it("불성립(기한 경과)에도 근거를 보인다", () => {
    const d = selfFarm({ balancePaymentDate: "2027-01-01" }).selfCultivationReductionDetail!;
    expect(d.isEligible).toBe(false);
    expect(d.legalBasis).toEqual(BASIS);
    expect(render(<SelfCultivationDetailCard detail={d} />).container.textContent).toContain(LINE);
  });
  it("근거 목록이 없는 예전 저장 결과도 카드가 그려진다(줄만 없음)", () => {
    const { legalBasis: _omit, ...old } = selfFarm().selfCultivationReductionDetail!;
    void _omit;
    const text = render(<SelfCultivationDetailCard detail={old} />).container.textContent ?? "";
    expect(text).toContain("감면액: 3,000,000");
    expect(text).not.toContain("근거:");
  });
});
