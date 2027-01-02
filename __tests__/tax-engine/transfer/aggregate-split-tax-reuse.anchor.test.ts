/**
 * 동순위 후보 탐색(§103②)은 신고 전체를 후보마다 다시 계산한다 — 기본공제 입력이 같은 자산의 세율 판정은 한 번만 한다.
 * 계획서: docs/02-design/features/transfer-multi-order-invariance.plan.md
 *
 * 다시 판정하면 분리취득 · 이월과세가 십수 건인 같은 날 신고의 응답 시간이 후보 수에 비례해 늘었다.
 */
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ splitTax: 0, candidates: 0 }));
vi.mock("@/lib/tax-engine/transfer-tax-split-part-seeds", async (orig) => {
  const a = await orig<typeof import("@/lib/tax-engine/transfer-tax-split-part-seeds")>();
  return { ...a, prepareSplitParts: (ctx: Parameters<typeof a.prepareSplitParts>[0]) => (calls.splitTax++, a.prepareSplitParts(ctx)) };
});
vi.mock("@/lib/tax-engine/transfer-tax-aggregate-tie-score", async (orig) => {
  const a = await orig<typeof import("@/lib/tax-engine/transfer-tax-aggregate-tie-score")>();
  return { ...a, tieScoreOf: (...x: Parameters<typeof a.tieScoreOf>) => (calls.candidates++, a.tieScoreOf(...x)) };
});

import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const COUNT = 12;

/** 토지 · 건물을 따로 취득한 건물 — 파트 차익이 작아 250만원이 여러 자산에 걸친다 */
const split = (i: number) => {
  const land = 30_000_000 + i * 1_000;
  const building = 20_000_000 + i * 700;
  return baseTransferInput({
    propertyType: "building", transferDate: D("2026-12-30"), isOneHousehold: false, householdHousingCount: 0, expenses: 0, annualBasicDeductionUsed: 0, isRegulatedArea: false,
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
    landTransferPrice: land, landStandardPriceAtTransfer: land, landAcquisitionPrice: land - (200_000 + i * 97), landAcquisitionDate: D("2018-03-01"),
    buildingTransferPrice: building, buildingStandardPriceAtTransfer: building, buildingAcquisitionPrice: building - (150_000 + i * 61), acquisitionDate: D("2024-03-01"),
    transferPrice: land + building, acquisitionPrice: land + building - (350_000 + i * 158),
  } as unknown as Partial<TransferTaxInput>);
};

describe("순서 후보 탐색의 자산별 세율 판정 재사용", () => {
  it("분리취득 12건 — 판정 횟수가 후보 수에 비례하지 않고 세액은 그대로다", () => {
    const r = calculateTransferTaxAggregate(
      { taxYear: 2026, annualBasicDeductionUsed: 0, properties: Array.from({ length: COUNT }, (_, i) => ({ ...split(i), propertyId: `p${i}`, propertyLabel: `p${i}` }) as never) },
      makeMockRates(),
    );
    expect(calls.candidates).toBeGreaterThan(100); // 후보가 상한에 잘리는 신고다
    // 재사용이 없으면 후보마다 자산 수 × 국세 · 지방만큼 판정한다(12건이면 후보의 40배 넘게)
    expect(calls.splitTax).toBeLessThan(calls.candidates * 4);
    expect([r.totalTax, r.basicDeduction]).toEqual([87_476, 2_500_000]);
  });
});
