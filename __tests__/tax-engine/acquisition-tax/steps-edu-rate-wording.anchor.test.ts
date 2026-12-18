/**
 * 계산 단계 문구 — 감면율이 하나로 정해지지 않는 감면(§73 대체취득·§74 면제분/과세분)의 지방교육세 감면 산식이
 * 「취득세 감면율 0%」로 나오던 결함, 자경농지 계산 단계·추징 안내의 조문이 「§6」으로 나오던 문구.
 * 금액은 바뀌지 않는다 — 문구만 본다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { replBuy } from "../_helpers/replacement";
import { urbanBuild } from "../_helpers/urban-redev";

const eduStep = (r: ReturnType<typeof calcAcquisitionTax>) => r.steps.find((s) => s.label === "지방교육세 감면");

describe("감면율이 없는 감면 — 지방교육세 감면 산식", () => {
  it("§73 대체취득 5억·보상금 3억 — 감면 전 500,000 − 남은 200,000 = 300,000", () => {
    const r = replBuy(500_000_000, 300_000_000, "2025-06-10");
    expect(r.reductionType).toBe("replacement");
    expect(r.localEducationTaxReduction).toBe(300_000);
    const s = eduStep(r)!;
    expect(s.amount).toBe(-300_000);
    expect(s.formula).not.toContain("감면율 0%");
    expect(s.formula).toBe("감면 전 지방교육세 500,000 − 토지수용 대체취득 감면 뒤 남은 지방교육세 200,000 = 300,000");
  });
  it("§74 종전 소유자 청산금 과세분 — 감면율 0%가 나오지 않는다", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", {
      urbanRedevProject: "redevelopment", urbanRedevClause: "owner", urbanRedevOwnerStatus: "owner", urbanRedevHousehold: "one_house",
      urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: false, minTaxSameOwnerPriorTax: 0, urbanRedevLiquidationAmount: 100_000_000,
    } as Partial<AcquisitionTaxInput>);
    expect(r.reductionType).toBe("urban_redev");
    const s = eduStep(r)!;
    expect(s.formula).not.toContain("감면율 0%");
    const edu = r.localEducationTaxReduction!;
    expect(s.formula).toBe(
      `감면 전 지방교육세 ${r.localEducationTax.toLocaleString("ko-KR")} − 주거환경개선·재개발 감면 뒤 남은 지방교육세 ${(r.localEducationTax - edu).toLocaleString("ko-KR")} = ${edu.toLocaleString("ko-KR")}`,
    );
  });
});

describe("자경농지 — §6① 문구", () => {
  const r = calcAcquisitionTax({
    propertyType: "land_farmland", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 200_000_000, balancePaymentDate: "2026-06-01", isRegulatedArea: false,
    isSelfCultivatedFarmer: true, farmlandOutsideUrbanArea: true, nonFarmIncomeBelowLimit: true,
    existingFarmlandArea: 0, farmingYears: 5, farmlandArea: 3000, farmlandLocationDistance: 10,
  } as AcquisitionTaxInput);
  it("계산 단계 산식·근거가 §6①", () => {
    const s = r.steps.find((x) => x.label === "자경농지 감면 (50%)")!;
    expect(s.formula).toBe("취득세 본세 6,000,000 × 50% = 3,000,000 (지방세특례제한법 §6①)");
    expect(s.legalBasis).toBe("지방세특례제한법 §6①");
  });
  it("추징 안내가 §6①", () => {
    expect(r.warnings.join(" ")).toContain("자경농지 감면 적용 — 지방세특례제한법 §6①.");
  });
  it("지방교육세 감면은 감면율 50% 그대로", () => {
    expect(eduStep(r)!.formula).toBe("지방교육세 400,000 × 취득세 감면율 50% = 200,000");
  });
});
