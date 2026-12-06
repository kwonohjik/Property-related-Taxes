/**
 * anchor — P-01-a 엔진 술어·시뮬레이션 방어선 (MHS2612-MS-01 · MHS2612-MS-17). 비거주자 3호 닫기(15~)는 P-01-b 몫.
 *
 * - 8  `isDemolishedLandSale` 술어 단위 — 입주권 → false · 계약 2022-12-19 → false · 2022-12-20 → true
 * - 12 `runSurchargeSimulation` 직접 호출 방어 — 멸실·비거주자 입력은 계산하지 않는다
 */
import { describe, it, expect } from "vitest";
import { isDemolishedLandSale } from "@/lib/tax-engine/data/demolished-before-balance-era";
import { runSurchargeSimulation } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-simulation";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { baseTransferInput } from "../_helpers/mock-rates";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

const D = (s: string) => new Date(s);

describe("[8] isDemolishedLandSale", () => {
  it("입주권 양도는 false(멸실할 주택이 없다)", () => {
    expect(isDemolishedLandSale({ propertyType: "right_to_move_in", demolishedBeforeBalance: { contractDate: D("2026-06-01") } })).toBe(false);
  });
  it("계약 2022-12-19 false · 2022-12-20 true(당일 포함) · 멸실 입력 없음 false", () => {
    expect(isDemolishedLandSale({ propertyType: "housing", demolishedBeforeBalance: { contractDate: D("2022-12-19") } })).toBe(false);
    expect(isDemolishedLandSale({ propertyType: "housing", demolishedBeforeBalance: { contractDate: D("2022-12-20") } })).toBe(true);
    expect(isDemolishedLandSale({ propertyType: "housing" })).toBe(false);
  });
});

describe("[12] runSurchargeSimulation 직접 호출 방어", () => {
  const rates = loadFallbackTransferRates(D("2026-11-02"));
  const input = (over: Partial<TransferTaxInput>): TransferTaxInput =>
    ({ ...baseTransferInput(), propertyType: "housing", transferDate: D("2026-11-02"), acquisitionDate: D("2015-01-01"), ...over }) as TransferTaxInput;
  const sim = { acquisitionPrice: 500_000_000, expenses: 0 };

  it("멸실(계약 2026-06-01) → demolished_before_balance", () => {
    const r = runSurchargeSimulation(input({ demolishedBeforeBalance: { contractDate: D("2026-06-01") } }), rates, sim);
    expect(r).toEqual({ status: "unsupported", reason: "demolished_before_balance" });
  });
  it("비거주자 → non_resident", () => {
    expect(runSurchargeSimulation(input({ transferorNonResidentAtTransfer: true }), rates, sim)).toEqual({ status: "unsupported", reason: "non_resident" });
  });
  it("상속 + 비거주 → 우선순위상 not_purchase_housing(화면 술어와 같은 사유)", () => {
    const r = runSurchargeSimulation(input({ acquisitionCause: "inheritance", transferorNonResidentAtTransfer: true }), rates, sim);
    expect(r).toEqual({ status: "unsupported", reason: "not_purchase_housing" });
  });
  it("대조 — 사실이 없으면 계산한다", () => {
    expect(runSurchargeSimulation(input({}), rates, sim).status).toBe("computed");
  });
});
