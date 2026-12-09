/**
 * anchor: RO2612 별건 2 후속 — 선박·항공기 재산세 과세표준 = 시가표준액(지방세법 §110②, 공정시장가액비율 미적용).
 *
 * 지방세법 §110(2026.7.1. 시행본 실독):
 *   ① 「토지ㆍ건축물ㆍ주택에 대한 재산세의 과세표준은 … 대통령령으로 정하는 공정시장가액비율을 곱하여 산정한 가액으로 한다.」
 *      1. 「토지 및 건축물: 시가표준액의 100분의 50부터 100분의 90까지」
 *   ② 「선박 및 항공기에 대한 재산세의 과세표준은 제4조제2항에 따른 시가표준액으로 한다.」
 * 연혁: 2011.1.1. 시행본(MST 109463)·2022.1.13. 시행본(MST 228595)도 ②가 같은 문언이고, 2010년 구 지방세법 §187②도
 * 「선박 및 항공기에 대한 재산세의 과세표준은 제111조제2항제2호에 따른 시가표준액으로 한다」 — 선박·항공기에 공정시장가액비율을
 * 곱한 시기는 없다(시기 게이트 불요). 시행령 §109①(공정시장가액비율)은 「법 제110조제1항」 위임만 받는다.
 *
 * Pre-Do 실측(수정 전 92c3ad7ff, 과세연도 2026·DB 세율 미전달): 선박 일반 10억 과세표준 700,000,000 · 본세 2,100,000 ·
 *   총 3,692,300 / 고급선박 1억 과세표준 70,000,000 · 본세 3,500,000 · 총 4,292,300 / 항공기 10억 본세 2,100,000 · 총 2,520,000.
 *
 * 손계산 오라클(수정 후):
 *   선박 일반 10억 — 1,000,000,000 × 1천분의 3 = 3,000,000 · 지방교육세 20% 600,000 ·
 *     소방분(§146③1호, 시가표준액) 49,100 + (1,000,000,000 − 64,000,000) × 12/10,000 = 1,172,300 → 총 4,772,300
 *     §118 분할(시행령 §116① — 500만원 이하: 250만원 초과분) 2차 500,000
 *   고급선박 1억 — 100,000,000 × 1천분의 50 = 5,000,000 · 교육세 1,000,000 · 소방분 49,100 + 36,000,000 × 12/10,000 = 92,300 → 총 6,092,300
 *     §118 2차 2,500,000
 *   항공기 10억 — 3,000,000 · 교육세 600,000 · 소방분 0(§146④ 건축물·선박만) → 총 3,600,000 · §118 2차 500,000
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax, calcTaxBase } from "@/lib/tax-engine/property-tax";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

const calc = (i: Record<string, unknown>) =>
  calculatePropertyTax({ targetDate: "2026-06-01", ...i } as unknown as PropertyTaxInput);

describe("선박·항공기 — 과세표준 = 시가표준액(§110②)", () => {
  it("선박 일반 10억 — 과세표준 1,000,000,000 · 본세 3,000,000 · 총 4,772,300", () => {
    const r = calc({ objectType: "vessel", publishedPrice: 1_000_000_000 });
    expect(r.taxBase).toBe(1_000_000_000);
    expect(r.fairMarketRatio).toBe(1);
    expect(r.fairMarketRatioNotApplied).toBe(true);
    expect(r.appliedRate).toBe(0.003);
    expect(r.calculatedTax).toBe(3_000_000);
    expect(r.determinedTax).toBe(3_000_000);
    expect(r.surtax.localEducationTax).toBe(600_000);
    expect(r.surtax.regionalResourceTax).toBe(1_172_300);
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalPayable).toBe(4_772_300);
    expect(r.installment.eligible).toBe(true);
    expect(r.installment.splitBase).toBe(3_000_000);
    expect(r.installment.secondPayment).toBe(500_000);
    expect(r.legalBasis).toContain(PROPERTY.VESSEL_AIRCRAFT_TAX_BASE);
    expect(r.legalBasis).not.toContain(PROPERTY.FAIR_MARKET_RATIO_LAND);
  });

  it("고급선박 1억 — 과세표준 100,000,000 · 본세 5,000,000 · 총 6,092,300", () => {
    const r = calc({ objectType: "vessel", vesselType: "luxury", publishedPrice: 100_000_000 });
    expect(r.taxBase).toBe(100_000_000);
    expect(r.appliedRate).toBe(0.05);
    expect(r.calculatedTax).toBe(5_000_000);
    expect(r.surtax.localEducationTax).toBe(1_000_000);
    expect(r.surtax.regionalResourceTax).toBe(92_300);
    expect(r.totalPayable).toBe(6_092_300);
    expect(r.installment.secondPayment).toBe(2_500_000);
  });

  it("항공기 10억 — 과세표준 1,000,000,000 · 본세 3,000,000 · 총 3,600,000", () => {
    const r = calc({ objectType: "aircraft", publishedPrice: 1_000_000_000 });
    expect(r.taxBase).toBe(1_000_000_000);
    expect(r.fairMarketRatioNotApplied).toBe(true);
    expect(r.calculatedTax).toBe(3_000_000);
    expect(r.surtax.localEducationTax).toBe(600_000);
    expect(r.surtax.regionalResourceTax).toBe(0);
    expect(r.totalPayable).toBe(3_600_000);
    expect(r.installment.secondPayment).toBe(500_000);
    expect(r.legalBasis).toContain(PROPERTY.VESSEL_AIRCRAFT_TAX_BASE);
  });

  it("calcTaxBase 직접 — 선박·항공기는 공정시장가액비율을 곱하지 않는다", () => {
    for (const t of ["vessel", "aircraft"] as const) {
      expect(calcTaxBase(123_456_789, t)).toEqual({
        taxBase: 123_456_789,
        fairMarketRatio: 1,
        legalBasis: PROPERTY.VESSEL_AIRCRAFT_TAX_BASE,
      });
    }
  });
});

describe("회귀 — 토지·건축물·주택은 공정시장가액비율 그대로(§110①)", () => {
  it("건축물 10억 — 과세표준 700,000,000 · 비율 미적용 표시 없음", () => {
    const r = calc({ objectType: "building", buildingType: "general", publishedPrice: 1_000_000_000 });
    expect(r.taxBase).toBe(700_000_000);
    expect(r.fairMarketRatio).toBe(0.7);
    expect("fairMarketRatioNotApplied" in r).toBe(false);
    expect(r.legalBasis).toContain(PROPERTY.FAIR_MARKET_RATIO_LAND);
    expect(r.legalBasis).not.toContain(PROPERTY.VESSEL_AIRCRAFT_TAX_BASE);
  });

  it("주택 5억 — 과세표준 300,000,000", () => {
    const r = calc({ objectType: "housing", publishedPrice: 500_000_000 });
    expect(r.taxBase).toBe(300_000_000);
    expect("fairMarketRatioNotApplied" in r).toBe(false);
  });
});

describe("법령 상수 — 토지·건축물 공정시장가액비율 근거는 §110①1호·시행령 §109①1호(§110② 아님)", () => {
  it("FAIR_MARKET_RATIO_LAND·PROPERTY_SEPARATE.FAIR_MARKET_RATIO가 §110②를 인용하지 않는다", async () => {
    const { PROPERTY_SEPARATE } = await import("@/lib/tax-engine/legal-codes");
    expect(PROPERTY.FAIR_MARKET_RATIO_LAND).toBe("지방세법 §110①1호, 시행령 §109①1호");
    expect(PROPERTY_SEPARATE.FAIR_MARKET_RATIO).toBe(PROPERTY.FAIR_MARKET_RATIO_LAND);
    expect(PROPERTY.VESSEL_AIRCRAFT_TAX_BASE).toBe("지방세법 §110②");
  });
});
