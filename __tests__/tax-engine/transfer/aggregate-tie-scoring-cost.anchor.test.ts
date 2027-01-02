/**
 * 동순위 후보 탐색(§103②)은 후보마다 신고 전체를 다시 계산한다 — 우열에 쓰지 않는 표시 조립 · 세율 파싱 · 감면 조각 재정렬을
 * 후보 수만큼 반복하지 않는다. 시간이 아니라 호출 수로 잰다.
 * 계획서: docs/02-design/features/transfer-multi-order-invariance.plan.md 「응답 시간」
 */
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ candidates: 0, breakdowns: 0, notices: 0, parses: 0, rates: 0 }));
vi.mock("@/lib/tax-engine/transfer-tax-aggregate-tie-score", async (orig) => {
  const a = await orig<typeof import("@/lib/tax-engine/transfer-tax-aggregate-tie-score")>();
  return { ...a, tieScoreOf: (...x: Parameters<typeof a.tieScoreOf>) => (calls.candidates++, a.tieScoreOf(...x)) };
});
vi.mock("@/lib/tax-engine/transfer-tax-aggregate-property-breakdown", async (orig) => {
  const a = await orig<typeof import("@/lib/tax-engine/transfer-tax-aggregate-property-breakdown")>();
  return { ...a, buildPropertyBreakdowns: (...x: Parameters<typeof a.buildPropertyBreakdowns>) => (calls.breakdowns++, a.buildPropertyBreakdowns(...x)) };
});
vi.mock("@/lib/tax-engine/transfer-tax-aggregate-long-residence", async (orig) => {
  const a = await orig<typeof import("@/lib/tax-engine/transfer-tax-aggregate-long-residence")>();
  return { ...a, aggregateLawChangeNotices: (...x: Parameters<typeof a.aggregateLawChangeNotices>) => (calls.notices++, a.aggregateLawChangeNotices(...x)) };
});
vi.mock("@/lib/tax-engine/transfer-tax-helpers", async (orig) => {
  const a = await orig<typeof import("@/lib/tax-engine/transfer-tax-helpers")>();
  return { ...a, parseRatesFromMap: (...x: Parameters<typeof a.parseRatesFromMap>) => (calls.parses++, a.parseRatesFromMap(...x)) };
});
vi.mock("@/lib/tax-engine/tax-utils", async (orig) => {
  const a = await orig<typeof import("@/lib/tax-engine/tax-utils")>();
  return { ...a, applyRate: (...x: Parameters<typeof a.applyRate>) => (calls.rates++, a.applyRate(...x)) };
});

import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { absorbBasicDeduction } from "@/lib/tax-engine/transfer-tax-aggregate-reduction-per-clause";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const COUNT = 16;

/** 같은 날 양도한 토지 — 차익이 작아 250만원이 여러 자산에 걸친다(순서 후보가 상한에 잘린다) */
const land = (i: number) => {
  const price = 40_000_000 + i * 1_000;
  return baseTransferInput({
    propertyType: "land", transferDate: new Date("2026-12-30"), acquisitionDate: new Date("2018-03-01"), isOneHousehold: false, householdHousingCount: 0,
    isRegulatedArea: false, expenses: 0, annualBasicDeductionUsed: 0, transferPrice: price, acquisitionPrice: price - (400_000 + i * 113),
  } as unknown as Partial<TransferTaxInput>);
};

describe("순서 후보 평가의 비용", () => {
  it("16건 — 표시 조립과 세율 파싱은 후보 수에 비례하지 않고 결과는 그대로다", () => {
    const r = calculateTransferTaxAggregate(
      { taxYear: 2026, annualBasicDeductionUsed: 0, properties: Array.from({ length: COUNT }, (_, i) => ({ ...land(i), propertyId: `p${i}`, propertyLabel: `p${i}` }) as never) },
      makeMockRates(),
    );
    expect(calls.candidates).toBeGreaterThan(100);
    // 정식 계산 1회에만
    expect([calls.breakdowns, calls.notices]).toEqual([1, 1]);
    // 자산별 단건 계산(16건)과 세율 Map당 1회 — 후보마다 파싱하면 후보 수의 몇 배다
    expect(calls.parses).toBeLessThan(COUNT * 2);
    expect([r.totalTax, r.basicDeduction, r.properties.length]).toEqual([190_567, 2_500_000, COUNT]);
  });

  it("감면율이 같은 조각 40개 — 조각마다 전체를 다시 빼지 않는다", () => {
    const buckets = Array.from({ length: 40 }, (_, i) => ({ income: 1_000_003 + i * 7, rate: 0.15 }));
    const before = calls.rates;
    expect(absorbBasicDeduction(buckets, 2_500_000)).toBe(5_625_819);
    // 조각 수의 몇 배(조각마다 전체를 다시 세면 40 × 40 × 2 = 3,200)
    expect(calls.rates - before).toBeLessThan(buckets.length * 8);
  });
});
