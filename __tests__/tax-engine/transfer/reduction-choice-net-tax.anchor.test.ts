/**
 * anchor: 겹치는 세액감면은 결정세액 + 지방소득세 + 농어촌특별세의 합계가 가장 작은 하나를 적용한다 (조특법 §127⑦ «거주자가 선택하는 하나»)
 *
 * 종전에는 한도 전 감면세액이 큰 쪽을 골라, 5년 한도를 다 쓴 감면(0원)이나 농특세가 붙는 감면이 이겼다.
 * 기준값은 «감면을 하나만 골랐을 때»의 세액이다 — 둘 다 고른 결과는 그중 작은 쪽과 같아야 한다.
 */
import { describe, expect, it } from "vitest";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
type Rows = NonNullable<TransferTaxInput["reductions"]>;
type Prior = { year: number; type: string; amount: number }[];
const SELF = { type: "self_farming", farmingYears: 10 } as Rows[number];
const PRL = { type: "public_rental_land", buyerQualified: "yes" } as Rows[number];
const GB = { type: "gb_designated_land", branch: "in_zone", designationDate: D("2010-01-01"), triggerDate: D("2026-06-01"), residedFromAcqToTrigger: true } as Rows[number];

const land = (reductions: Rows, over: Partial<TransferTaxInput> = {}, priorReductionUsage: Prior = []) =>
  baseTransferInput({
    propertyType: "land", isOneHousehold: false, householdHousingCount: 0, transferPrice: 2_000_000_000, acquisitionPrice: 400_000_000,
    acquisitionDate: D("2005-01-01"), transferDate: D("2027-03-01"), reductions, priorReductionUsage, ...over,
  } as Partial<TransferTaxInput>);
const calc = (i: TransferTaxInput) => calculateTransferTax(i, loadFallbackTransferRates(i.transferDate));
const USED: Prior = [{ year: 2025, type: "self_farming", amount: 100_000_000 }, { year: 2026, type: "self_farming", amount: 100_000_000 }];

describe("단건", () => {
  it("자경 5년 한도를 다 썼으면 §97의10을 적용한다 — 총 421,642,275 (종전 480,628,500)", () => {
    for (const rows of [[SELF, PRL], [PRL, SELF]]) {
      const r = calc(land(rows, {}, USED));
      expect([r.reductionTypeApplied, r.reductionAmount, r.totalTax]).toEqual(["public_rental_land", 65_540_250, 421_642_275]);
    }
    expect(calc(land([PRL], {}, USED)).totalTax).toBe(421_642_275);
  });
  it("농특세까지 더하면 §69가 작다 — 총 717,128,500 (종전 725,617,275)", () => {
    const big = { transferPrice: 3_600_000_000, acquisitionPrice: 1_000_000_000 };
    const r = calc(land([SELF, PRL], big));
    expect([r.reductionTypeApplied, r.reductionAmount, r.ruralSurtax ?? 0, r.totalTax]).toEqual(["self_farming", 100_000_000, 0, 717_128_500]);
    expect(calc(land([SELF], big)).totalTax).toBe(717_128_500);
  });
  it("§69 + §77의3도 같은 기준이다", () => {
    // 10억/6억 — 한도 전 감면세액은 자경(산출세액 전액)이 §77의3(40%)보다 크다
    const small = { transferPrice: 1_000_000_000, acquisitionPrice: 600_000_000 };
    const only = calc(land([GB], small, USED));
    expect(only.reductionAmount).toBeGreaterThan(0);
    const both = calc(land([SELF, GB], small, USED));
    expect([both.reductionTypeApplied, both.totalTax]).toEqual(["gb_designated_land", only.totalTax]);
  });
  it("진 감면의 상세는 남는다 — 결과 화면이 «적용되지 않았습니다»를 붙인다", () => {
    const r = calc(land([SELF, PRL], {}, USED));
    expect(r.selfFarmingReductionDetail).toBeDefined();
    expect(r.publicRentalLandDetail).toBeDefined();
  });
  it("순서가 뒤집히지 않으면 종전과 같다", () => {
    const r = calc(land([SELF, PRL]));
    expect([r.reductionTypeApplied, r.reductionAmount]).toEqual(["self_farming", 100_000_000]);
  });
});

describe("다건 — 한도를 자산들이 나눠 쓴다", () => {
  const agg = (rows: Rows[], prior: Prior = [], over: Partial<TransferTaxInput> = {}) =>
    calculateTransferTaxAggregate(
      {
        taxYear: 2027, annualBasicDeductionUsed: 0, basicDeductionAllocation: "MAX_BENEFIT", priorReductionUsage: prior,
        properties: rows.map((r, i) => ({ ...land(r, over), propertyId: `p${i}`, propertyLabel: `토지 ${i + 1}` })),
      } as unknown as AggregateTransferInput,
      loadFallbackTransferRates(D("2027-03-01")),
    );
  const types = (r: ReturnType<typeof agg>) => r.properties.map((p) => p.reductionType);
  it("이력: 자경 한도 소진 → 한 건 다건도 단건과 같다", () => {
    const r = agg([[SELF, PRL]], USED);
    expect([types(r)[0], r.reductionAmount]).toEqual(["public_rental_land", 65_540_250]);
  });
  it("두 토지 모두 두 감면을 고르면 한 건은 자경 · 한 건은 §97의10 — 모든 조합 중 가장 작다", () => {
    const both = agg([[SELF, PRL], [SELF, PRL]]);
    const combos = [[[SELF], [SELF]], [[SELF], [PRL]], [[PRL], [SELF]], [[PRL], [PRL]]].map((c) => agg(c as Rows[]).totalTax);
    expect(both.totalTax).toBe(Math.min(...combos));
    expect([...types(both)].sort()).toEqual(["public_rental_land", "self_farming"]);
  });
  it("감면이 하나씩이면 종전과 같다", () => {
    const r = agg([[SELF], [PRL]]);
    expect(types(r)).toEqual(["self_farming", "public_rental_land"]);
  });
});

const E77 = { type: "public_expropriation", cashCompensation: 1_000_000_000, bondCompensation: 0, bondHoldingYears: null, businessApprovalDate: D("2024-01-01") } as Rows[number];
const net = (r: { determinedTax: number; localIncomeTax: number; ruralSurtax?: number }) => r.determinedTax + r.localIncomeTax + (r.ruralSurtax ?? 0);

describe("이월과세 — A/B 비교와 최종 계산이 같은 감면을 쓴다", () => {
  it("둘 다 고른 세액은 하나만 고른 세액 중 작은 쪽이다 — 658,625,000", () => {
    const at = (reductions: Rows) =>
      calc(land(reductions, {
        transferPrice: 3_200_000_000, acquisitionPrice: 0, acquisitionDate: D("2026-09-01"), transferDate: D("2027-06-01"), acquisitionCause: "carryover_gift",
        carryoverTaxation: { giftRegistryDate: D("2026-09-01"), donorAcquisitionDate: D("2010-01-01"), donorAcquisitionPrice: 1_000_000_000, useEstimatedAcquisition: false, giftTaxAmount: 0, giftDateValuation: 1_800_000_000 },
      } as unknown as Partial<TransferTaxInput>, [2024, 2025, 2026].map((year) => ({ year, type: "public_expropriation", amount: 100_000_000 }))));
    const solo = [net(at([E77])), net(at([SELF]))];
    expect(solo).toEqual([768_625_000, 658_625_000]);
    expect(net(at([E77, SELF]))).toBe(Math.min(...solo));
    expect(net(at([SELF, E77]))).toBe(Math.min(...solo));
  });
});

describe("조합이 많은 신고", () => {
  const agg = (rows: Rows[], ids = rows.map((_, i) => `p${i}`)) =>
    calculateTransferTaxAggregate(
      {
        taxYear: 2027, annualBasicDeductionUsed: 0, basicDeductionAllocation: "MAX_BENEFIT", priorReductionUsage: [],
        properties: rows.map((r, i) => ({ ...land(r, { transferPrice: (5 + 3 * i) * 100_000_000, acquisitionPrice: 200_000_000 }), propertyId: ids[i], propertyLabel: ids[i] })),
      } as unknown as AggregateTransferInput,
      loadFallbackTransferRates(D("2027-03-01")),
    );
  const PARTIAL = "모든 조합을 비교하지 못했습니다";
  it("6필지 × 2감면(64조합)은 전부 비교한다", () => {
    const rows: Rows[] = Array.from({ length: 6 }, (_, i) => (i % 2 ? [SELF, PRL] : [E77, PRL]));
    const best = Math.min(...Array.from({ length: 64 }, (_, c) => net(agg(rows.map((r, i) => [r[(c >> i) & 1]])))));
    const r = agg(rows);
    expect(net(r)).toBe(best);
    expect(r.warnings.join()).not.toContain(PARTIAL);
  });
  it("8필지(256조합)는 전부 비교하지 못했다고 적고, 자산 id를 바꿔도 세액이 같다", () => {
    const rows: Rows[] = Array.from({ length: 8 }, (_, i) => (i % 2 ? [SELF, PRL] : [E77, SELF]));
    const r = agg(rows);
    expect(r.warnings.filter((w) => w.includes(PARTIAL))).toHaveLength(1);
    expect(net(agg(rows, rows.map((_, i) => `q${9 - i}`)))).toBe(net(r));
    // 하나로 통일한 어떤 선택보다 크지 않다
    expect(net(r)).toBeLessThanOrEqual(net(agg(rows.map(() => [SELF]))));
  });
});
