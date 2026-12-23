/**
 * anchor — 다필지 × 1990.8.30. 전 상속·증여 필지의 §163⑨ 단서 1호 — 엔진 단독 경계(리뷰 게이트 LOW-4 보강).
 * 계획서: docs/00-pm/multi-parcel-pre1990-inherit-163-9.plan.md §10.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | MP90-E1 | 지분 50% | ①·부대비용은 ④가 지분분으로 보내고 ②는 100%를 엔진이 지분율로 비교 — 취득가액·개산공제가 100%의 정확히 절반 |
 * | MP90-E2 | 합산 재계산 override | 새 입력 2개를 지우고 override 값 그대로(비교 없음) |
 * | MP90-E3 | 원인 게이트 | 매매·부담부증여 양도면 비교 없음 · 상속이면 비교 |
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateMultiParcelTransfer } from "@/lib/tax-engine/multi-parcel-transfer";
import { makeMockRates, baseTransferInput } from "../_helpers/mock-rates";

const RATES = makeMockRates();
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

function mp(ratio: number, acq: string) {
  const sc = (n: number) => Math.floor(n * ratio);
  const r = calculateMultiParcelTransfer({
    totalTransferPrice: sc(1_000_000_000), transferDate: d("2026-06-01"), propertyType: "land",
    ownershipRatio: ratio === 1 ? undefined : ratio, sec163_9Cause: "inheritance",
    parcels: [{
      id: "a", acquisitionDate: d(acq), acquisitionMethod: "actual", acquisitionPrice: sc(100_000_000),
      inheritedSec164Value: 150_000_000, inheritedIncidentalCost: sc(3_000_000), acquisitionArea: 100, transferArea: 100,
      standardPricePerSqmAtTransfer: 5_000_000,
    }],
  });
  const p = r.parcelResults[0];
  return { acq: p.acquisitionPrice, ded: p.estimatedDeduction, sel: p.sec163_9Proviso1?.selected };
}

function run(parcelOver: Record<string, unknown>, over: Partial<TransferTaxInput> = {}, options?: Parameters<typeof calculateTransferTax>[2]) {
  const r = calculateTransferTax(
    baseTransferInput({
      propertyType: "land", transferPrice: 500_000_000, transferDate: d("2023-02-16"), acquisitionDate: d("1988-06-01"),
      acquisitionPrice: 0, isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, useEstimatedAcquisition: false,
      acquisitionCause: "inheritance",
      parcels: [{
        id: "p1", acquisitionDate: d("1988-06-01"), acquisitionMethod: "actual", acquisitionPrice: 1_000_000, acquisitionArea: 100,
        transferArea: 100, expenses: 0, inheritedSec164Value: 4_777_600, ...parcelOver,
      }],
      ...over,
    } as Partial<TransferTaxInput>),
    RATES,
    options,
  );
  const p = r.parcelDetails?.[0];
  return [p?.acquisitionPrice, p?.sec163_9Proviso1?.selected];
}

describe("MP90-E 다필지 §163⑨ 단서 1호 — 엔진 경계", () => {
  it("MP90-E1 지분 50% — 100%의 정확히 절반(이중 스케일 없음)", () => {
    expect(mp(1, "1988-03-01")).toEqual({ acq: 153_000_000, ded: 0, sel: "sec164" });
    expect(mp(0.5, "1988-03-01")).toEqual({ acq: 76_500_000, ded: 0, sel: "sec164" });
    expect(mp(1, "1980-03-01")).toEqual({ acq: 300_000_000, ded: 4_500_000, sel: "converted" });
    expect(mp(0.5, "1980-03-01")).toEqual({ acq: 150_000_000, ded: 2_250_000, sel: "converted" });
  });
  it("MP90-E2 합산 재계산 override — 새 입력을 지우고 override 값 그대로", () => {
    expect(run({})).toEqual([4_777_600, "sec164"]);
    expect(run({}, {}, { acquisitionOverridesByAssetId: { p1: 2_000_000 } })).toEqual([2_000_000, undefined]);
  });
  it("MP90-E3 원인 게이트 — 매매·부담부증여 양도는 비교 없음", () => {
    expect(run({}, { acquisitionCause: "purchase" })).toEqual([1_000_000, undefined]);
    expect(run({}, { acquisitionCause: "gift" })).toEqual([4_777_600, "sec164"]);
    expect(run({}, { acquisitionCause: "gift", transferType: "burdened_gift" })).toEqual([1_000_000, undefined]);
  });
});
