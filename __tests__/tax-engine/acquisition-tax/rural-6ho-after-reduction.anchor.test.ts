/**
 * 생애최초 감면 뒤 농어촌특별세 §5①6호 과세표준 anchor
 * (계획: docs/00-pm/acquisition-rural-6ho-after-reduction.plan.md · 결정 Q-6 (가))
 * - 6호 과세표준 = 「표준세율을 100분의 2로 적용하여 … 「지방세특례제한법」 … 에 따라 산출한 취득세액」
 *   → 2% 치환 산출세액 R에 그 취득의 §36의3① 규칙을 다시 적용한 금액
 * - `ruralSpecialTax`는 감면 전 산출세액(신고서 ①칸) 유지 · 감면액은 `ruralSpecialTaxReduction`
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const buy = (price: number, d: string, area: number | undefined, x: Partial<AcquisitionTaxInput> = {}) =>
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
const income = { firstHomeIncomeWithin70M: true };

describe("종전 §36의3①(2022.6.20. 이전 취득) — R에 면제·50% 재적용", () => {
  it("P1 3.5억 100㎡ 50% → R 7,000,000 − 3,500,000 → 6호 350,000 · 2,625,000", () => {
    const r = buy(350_000_000, "2021-03-01", 100, income);
    expect(r.ruralSpecialTax).toBe(700_000);
    expect(r.ruralSpecialTaxReduction).toBe(350_000);
    expect(r.totalTaxAfterReduction).toBe(2_625_000);
    expect(r.legalBasis).toContain("농어촌특별세법 §5①6호");
    expect(r.steps.some((s) => s.label === "농어촌특별세 부과분 감면" && s.amount === -350_000)).toBe(true);
  });

  it("P2 1.5억 100㎡ 면제(취득가액 기준) → 6호 0 · 300,000", () => {
    const r = buy(150_000_000, "2021-03-01", 100, income);
    expect(r.ruralSpecialTaxReduction).toBe(300_000);
    expect(r.totalTaxAfterReduction).toBe(300_000);
  });
});

describe("현행 §36의3① 한도 — R ≤ 한도 면제 · 초과면 한도 공제", () => {
  it("P3 1억 100㎡ R 2,000,000 = 한도 → 6호 0 · 200,000", () => {
    const r = buy(100_000_000, "2024-06-01", 100);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(200_000);
  });

  it("P4 1.5억 100㎡ 본세 면제지만 R 3,000,000 > 한도 → 6호 100,000 남음 · 400,000", () => {
    const r = buy(150_000_000, "2024-06-01", 100);
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(400_000);
  });

  it("P5 2억 100㎡ → 6호 감면 200,000 · 600,000", () => {
    const r = buy(200_000_000, "2024-06-01", 100);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(600_000);
  });

  it("P6 5억 100㎡ 200만 공제 → R 10,000,000 − 2,000,000 → 6호 800,000 · 4,700,000", () => {
    const r = buy(500_000_000, "2024-06-01", 100);
    expect(r.ruralSpecialTax).toBe(1_000_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(4_700_000);
  });

  it("P7 7억 100㎡(6~9억 구간) → 6호 감면 200,000 · 12,459,000", () => {
    const r = buy(700_000_000, "2024-06-01", 100);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(12_459_000);
  });

  it("P8 12억 100㎡ → 6호 감면 200,000 · 40,200,000", () => {
    const r = buy(1_200_000_000, "2024-06-01", 100);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(40_200_000);
  });

  it("P9 5억 면적 미입력 → 6호 과세(기존) · 감면 200,000 · 4,700,000", () => {
    const r = buy(500_000_000, "2024-06-01", undefined);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(4_700_000);
  });

  // 2025 시행본엔 라목이 없어 100㎡는 소형주택(가~다목 60㎡ 이하)이 아니다 → 200만 한도로 강등
  // (first-home-small-house.anchor.test.ts S1). 300만 한도 + 6호 재적용 경로는 아래 E4(2026 라목)가 지킨다.
  it("P11 2025 소형주택 토글 2.5억 100㎡ → 가~다목 요건 불충족 200만 · R 5,000,000 − 2,000,000 · 6호 감면 200,000 · 1,450,000", () => {
    const r = buy(250_000_000, "2025-06-01", 100, { isSmallHouseFirstHome: true } as Partial<AcquisitionTaxInput>);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(1_450_000);
  });
});

describe("구간 보강 — 종전 비수도권 3억 한도 · 2026.1.1. 이후 small_300_depop", () => {
  const local = { ...income, isMetropolitanRegion: false };

  it("E1 2021 비수도권 2.5억 100㎡ 50% → R 5,000,000 × 50% 재적용 · 6호 감면 250,000 · 1,875,000", () => {
    const r = buy(250_000_000, "2021-03-01", 100, local);
    expect(r.reductionAmount).toBe(1_250_000);
    expect(r.ruralSpecialTax).toBe(500_000);
    expect(r.ruralSpecialTaxReduction).toBe(250_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(250_000);
    expect(r.totalTaxAfterReduction).toBe(1_875_000);
  });

  it("E2 2021 비수도권 1.5억 100㎡ 면제(취득가액 기준) → 6호 0 · 감면분 농특세만 300,000", () => {
    const r = buy(150_000_000, "2021-03-01", 100, local);
    expect(r.ruralSpecialTaxReduction).toBe(300_000);
    expect(r.totalTaxAfterReduction).toBe(300_000);
  });

  it("E3 2021 비수도권 3.5억 100㎡ → 3억 초과 감면 없음 · 6호 감면 없음 · 4,550,000", () => {
    const r = buy(350_000_000, "2021-03-01", 100, local);
    expect(r.reductionAmount).toBe(0);
    expect(r.ruralSpecialTaxReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(4_550_000);
  });

  it("E4 2026 인구감소지역(라목) 300만 한도 2.5억 100㎡ → R 5,000,000 − 3,000,000 · 감면 300,000 · 700,000", () => {
    const r = buy(250_000_000, "2026-03-01", 100, { isDepopulationAreaFirstHome: true } as Partial<AcquisitionTaxInput>);
    expect(r.reductionAmount).toBe(2_500_000);
    expect(r.ruralSpecialTaxReduction).toBe(300_000);
    expect(r.totalTaxAfterReduction).toBe(700_000);
  });

  it("E5 2026 5억 100㎡ 200만 한도 → 6호 감면 200,000 · 4,700,000", () => {
    const r = buy(500_000_000, "2026-03-01", 100);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(4_700_000);
  });
});

describe("해당 없음 — 6호가 이미 0이거나 생애최초 아님", () => {
  it("P10 5억 59㎡ → 6호 비과세 · 감면 없음 · 3,500,000", () => {
    const r = buy(500_000_000, "2024-06-01", 59);
    expect(r.ruralSpecialTaxReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(3_500_000);
  });

  it("P12 5억 100㎡ 생애최초 아님 → 6,500,000 (불변)", () => {
    const r = buy(500_000_000, "2024-06-01", 100, { isFirstHome: false });
    expect(r.ruralSpecialTaxReduction).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(6_500_000);
  });

  it("자경농지 50% → 6호 이미 0(§4 10호) · 6호 감면 없음", () => {
    const r = calcAcquisitionTax({
      propertyType: "land_farmland",
      acquisitionCause: "purchase",
      acquiredBy: "individual",
      reportedPrice: 500_000_000,
      balancePaymentDate: "2024-06-01",
      isSelfCultivatedFarmer: true,
      farmlandOutsideUrbanArea: true,
      nonFarmIncomeBelowLimit: true,
      existingFarmlandArea: 0,
      farmingYears: 3,
      farmlandArea: 10_000,
      farmlandLocationDistance: 10,
    } as AcquisitionTaxInput);
    expect(r.reductionType).toBe("self_cultivation");
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.ruralSpecialTaxReduction).toBeUndefined();
  });
});
