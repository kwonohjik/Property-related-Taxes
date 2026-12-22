/**
 * anchor — 의제취득일(1985.1.1.) 전 상속·증여 재개발 종전자산 × 취득세 등 부대비용(영 §89①3호).
 * 계획서 `docs/00-pm/inheritance-incidental-closed-paths.plan.md` V-1 · C-1.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | IC2-1 | 상속 · ① 3억 채택 · 부대비용 1,000,000 | 인가 전 취득가액 301,000,000 · 결정세액 17,686,385 → 17,416,885(증여와 같다) |
 * | IC2-1g | 증여 · 같은 입력 | 종전부터 반영(V-1) — 상속과 같은 값 |
 * | IC2-2 | ③ §166③ 채택(① 1억) | 상속·증여 모두 변화 없음(개산공제 경로) |
 * | IC2-3 | 증여 · `selfOwns: land_only`가 남은 입력(API 직접 · 다건) | 분리 계산을 타지 않는 자산이라 부대비용을 총액에서 빼지 않는다 — 301,000,000 · 17,416,885(리뷰 L-1) |
 *
 * 시료: `pre-deemed-166-3-max.anchor.test.ts`와 같은 case44 재개발 정보 · 1980.1.1. 취득 · 2026.2.16. 양도 525,000,000 · mock 세율표.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput } from "../../_helpers/mock-rates";
import { case44RedevelopmentInfo } from "./_helpers";

const rates = makeMockRates();
function make(cause: "inheritance" | "gift", reported: number, inc?: number, over: Partial<TransferTaxInput> = {}): TransferTaxInput {
  return baseTransferInput({
    ...over,
    propertyType: "redevelopment_apt", acquisitionCause: cause, transferPrice: 525_000_000,
    transferDate: new Date("2026-02-16"), acquisitionDate: new Date("1980-01-01"), acquisitionPrice: 0,
    useEstimatedAcquisition: true, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0,
    redevelopment: case44RedevelopmentInfo(),
    inheritedAcquisition: {
      inheritanceDate: new Date("1980-01-01"), assetKind: "house_individual", reportedValue: reported, reportedMethod: "supplementary",
      transferPrice: 525_000_000, standardPriceAtDeemedDate: 200_000_000, standardPriceAtTransfer: 400_000_000, transferDate: new Date("2026-02-16"),
      ...(inc ? { incidentalCost: inc } : {}),
    },
  }) as TransferTaxInput;
}
const run = (cause: "inheritance" | "gift", reported: number, inc?: number, over: Partial<TransferTaxInput> = {}) => {
  const r = calculateTransferTax(make(cause, reported, inc, over), rates);
  return { card: r.inheritedAcquisitionDetail!.acquisitionPrice, used: r.redevelopmentDetail!.preApproval.apportionedAcquisition, tax: r.totalTax };
};

describe("재개발 의제취득일 전 × 부대비용", () => {
  it.each(["inheritance", "gift"] as const)("IC2-1 %s · ① 채택 → 카드 = 계산 = 301,000,000 · 17,416,885", (cause) => {
    expect(run(cause, 300_000_000)).toEqual({ card: 300_000_000, used: 300_000_000, tax: 17_686_385 });
    expect(run(cause, 300_000_000, 1_000_000)).toEqual({ card: 301_000_000, used: 301_000_000, tax: 17_416_885 });
  });
  it.each(["inheritance", "gift"] as const)("IC2-3 %s · 남은 selfOwns(land_only) → 그대로 가산", (cause) => {
    expect(run(cause, 300_000_000, 1_000_000, { selfOwns: "land_only" })).toEqual({ card: 301_000_000, used: 301_000_000, tax: 17_416_885 });
  });
  it.each(["inheritance", "gift"] as const)("IC2-2 %s · ③ §166③ 채택 → 변화 없음", (cause) => {
    expect(run(cause, 100_000_000, 1_000_000)).toEqual(run(cause, 100_000_000));
  });
});
