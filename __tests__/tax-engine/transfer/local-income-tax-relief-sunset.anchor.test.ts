/**
 * 「지방세특례제한법」 §167의2① 적용기한(2029.12.31. — 법률 제12955호 부칙 §2, 제22178호로 연장) — 양도일로 가른다.
 * 2030.1.1. 이후 양도분은 지특법에 자체 감면 조문이 있는 감면만 지방소득세에서 뺀다.
 */
import { describe, expect, it } from "vitest";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";
import { localReducibleAmount, resolveLocalIncomeTax } from "@/lib/tax-engine/transfer-local-income-tax";

const BEFORE = new Date("2029-12-31");
const AFTER = new Date("2030-01-01");
const run = (date: Date, type: string) =>
  resolveLocalIncomeTax({
    localBasisTax: 100_000_000,
    determinedTax: 90_000_000,
    reductionAmount: 10_000_000,
    localReducible: localReducibleAmount(date, [{ type, amount: 10_000_000 }], 10_000_000),
  });

describe("감면세액의 개인지방소득세 감면 기한", () => {
  it("2029.12.31. 양도는 수용 감면을 지방에서도 뺀다", () => {
    expect(run(BEFORE, "public_expropriation")).toEqual({ localIncomeTax: 9_000_000, basisDelta: 0 });
  });
  it("2030.1.1. 양도는 수용 감면(§132 · 2018년 종료)을 빼지 않는다", () => {
    const r = run(AFTER, "public_expropriation");
    expect(r.localIncomeTax).toBe(10_000_000);
    expect(r.detail).toMatchObject({ reductionAmount: 0, reliefSunset: true });
  });
  it.each(["self_farming", "rental_97_5", "rental_97_main"])("2030.1.1. 양도라도 자체 조문이 있는 %s은 뺀다", (type) => {
    expect(run(AFTER, type).localIncomeTax).toBe(9_000_000);
  });
  it("2027.1.1. 양도의 수용 감면도 지방에서 뺀다(종전 기한 2026.12.31.의 다음 날)", () => {
    expect(run(new Date("2027-01-01"), "public_expropriation")).toEqual({ localIncomeTax: 9_000_000, basisDelta: 0 });
  });
  it("여러 감면은 유형별로 가르고 국세 최종 감면액을 넘지 않는다", () => {
    const parts = [{ type: "self_farming", amount: 7_000_000 }, { type: "public_expropriation", amount: 5_000_000 }];
    expect(localReducibleAmount(AFTER, parts, 10_000_000)).toBe(7_000_000);
    expect(localReducibleAmount(AFTER, parts, 6_000_000)).toBe(6_000_000);
    expect(localReducibleAmount(BEFORE, parts, 10_000_000)).toBe(10_000_000);
  });
});

// LI1-1 · LI1-2 — 토지 7억/2억(2010-01-01 취득), 현금 전액 수용 감면(2020-01-01 고시).
// 과표 347,500,000 × 40% − 25,940,000 = 113,060,000 · 감면 15% = 16,959,000 · 결정 96,101,000
// 지방 (113,060,000 − 16,959,000) × 10% = 9,610,100 · 농특세 16,959,000 × 20% = 3,391,800
describe("수용 감면 — 단건 지방소득세", () => {
  it.each(["2026-12-31", "2027-01-01", "2028-12-31"])("%s 양도 → 지방 9,610,100 · 총 109,102,900", (d) => {
    const i = baseTransferInput({
      propertyType: "land", isOneHousehold: false, householdHousingCount: 0,
      transferPrice: 700_000_000, acquisitionPrice: 200_000_000,
      acquisitionDate: new Date("2010-01-01"), transferDate: new Date(d),
      reductions: [{ type: "public_expropriation", cashCompensation: 700_000_000, bondCompensation: 0, businessApprovalDate: new Date("2020-01-01") }],
    } as Partial<TransferTaxInput>);
    const r = calculateTransferTax(i, loadFallbackTransferRates(i.transferDate));
    expect([r.determinedTax, r.localIncomeTax, r.totalTax]).toEqual([96_101_000, 9_610_100, 109_102_900]);
  });
});
