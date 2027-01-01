/**
 * anchor ST-23 — §94② 제4호(기타자산) 자산에는 §97의2① 이월과세를 적용하지 않는다
 *
 * 설계: docs/02-design/features/stock-review-high-B.engine.design.md §1.4 (23-a~j)
 * 법령: §97의2① 대상 = §94①1호·3호 + 영 §163의2①(§94①2호가목·4호나목). §94② 「제4호를 적용한다」.
 *
 * 공통 시료: 20,000주 · 2025-06-01 증여(평가 20,000/주 = 4억) · 2026-03-10 양도 50,000/주 = 10억 ·
 *   증여자 2010-01-01 취득 5,000/주 · 배우자.
 * 손계산: (10억 − 4억 − 250만) × 42% − 3,594만 = **215,010,000** (매매 취득과 같다)
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import { majorForm, post } from "./carryover-route-fixture";

const EXPECTED = 215_010_000;

const base: Partial<StockTransferFormData> = {
  acquisitionDate: "2025-06-01",
  transferDate: "2026-03-10",
  shareCount: "20000",
  perShareTransferPrice: "50000",
  perShareAcquisitionPrice: "20000",
};

const itemDonor = (price: string): Partial<StockTransferFormData> => ({
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: "2010-01-01",
  donorRelation: "spouse",
  donorAcquisitionPrice: price,
});

/** 분할 1매수·1매도 — 매수 건이 이월과세 */
const splitForm = (marketType: "kospi" | "other_asset", donorPrice: string) =>
  majorForm({
    ...base,
    marketType,
    isHeavyRealEstateForRate: true, // 코스피는 §94②, 「기타자산」은 다·라목 중 하나가 필요
    lotsMode: "split",
    costAllocationMethod: "fifo",
    acquisitionLots: [
      {
        ...createEmptyAcquisitionLot(),
        id: "a",
        acquisitionDate: "2025-06-01",
        shareCount: "20000",
        perShareAcquisitionPrice: "20000",
        acquisitionCause: "carryover_gift",
        donorAcquisitionDate: "2010-01-01",
        donorRelation: "spouse",
        donorAcquisitionPrice: donorPrice,
      },
    ],
    transferLots: [{ id: "t", transferDate: "2026-03-10", shareCount: "20000", perShareTransferPrice: "50000" }],
  });

const blockGate = (cumulative: string): Partial<StockTransferFormData> => ({
  isQualifyingBlockShareholder: true,
  blockShareholderRealEstateRatio: "60",
  blockShareholderOwnershipRatio: "60",
  cumulativeTransferRatio: cumulative,
  aggregationFirstTransferDate: "2026-03-10",
});

const errorsOf = (f: StockTransferFormData) => validateAllSteps(f).filter((e) => e.severity === "error");

/** ④를 거치지 않는 직접 API — 증여자 키를 실은 채 보낸다 */
function withDonorKeys(body: Record<string, unknown>, donorPrice: number) {
  const donor = {
    donorAcquisitionDate: "2010-01-01",
    donorRelation: "spouse",
    donorAcquisitionPrice: donorPrice,
  };
  const lots = body.acquisitionLots as Record<string, unknown>[] | undefined;
  return lots
    ? { ...body, acquisitionLots: lots.map((l) => ({ ...l, ...donor })) }
    : { ...body, ...donor, donorAcquisitionMethod: "actual" };
}

const CASES: [string, StockTransferFormData, number][] = [
  ["23-a 비상장 + 라목 단건", majorForm({ ...base, isHeavyRealEstateForRate: true, ...itemDonor("5000") }), 5_000],
  ["23-b 코스피 + 라목 분할", splitForm("kospi", "5000"), 5_000],
  ["23-c 코스피 + 라목 분할 · 증여자 30,000", splitForm("kospi", "30000"), 30_000],
  ["23-d 「기타자산」 분할", splitForm("other_asset", "5000"), 5_000],
  ["23-e 「기타자산」 분할 · 증여자 30,000", splitForm("other_asset", "30000"), 30_000],
  ["23-f 「기타자산」 단건", majorForm({ ...base, marketType: "other_asset", isHeavyRealEstateForRate: true, ...itemDonor("5000") }), 5_000],
  ["23-g 비상장 + 다목 요건 충족", majorForm({ ...base, ...blockGate("60"), ...itemDonor("5000") }), 5_000],
];

describe("ST-23 — 제4호 자산은 이월과세 없이 증여일 평가액·증여일 기산", () => {
  it.each(CASES)("%s — 화면 경로: donor 키 없음 · ⑧⑫ 통과 · 215,010,000", async (_n, form) => {
    expect(errorsOf(form)).toEqual([]);
    const body = buildStockTransferApiBody(form);
    expect(JSON.stringify(body)).not.toMatch(/"donor/);
    expect(body.acquisitionCause === "carryover_gift" || body.acquisitionLots !== undefined).toBe(true);
    const r = await post(body);
    expect(r.calculatedTax).toBe(EXPECTED);
    expect(r.acquisitionPrice).toBe(400_000_000);
    expect(r.carryoverDetail?.outcome).toBe("excluded");
    expect(r.carryoverDetail?.exclusionReason).toBe("not_eligible_asset");
    expect(r.warnings.join(" ")).toContain("제4호(기타자산) 자산은 §97의2① 이월과세 대상이 아닙니다");
  });

  it.each(CASES)("%s — donor 키를 실은 직접 API도 같은 세액", async (_n, form, donorPrice) => {
    const r = await post(withDonorKeys(buildStockTransferApiBody(form), donorPrice));
    expect(r.calculatedTax).toBe(EXPECTED);
    expect(r.carryoverDetail?.exclusionReason).toBe("not_eligible_asset");
  });

  it("⑧⑫ 증여자 칸을 비워도 통과한다 (단건)", async () => {
    const form = majorForm({ ...base, isHeavyRealEstateForRate: true, acquisitionCause: "carryover_gift" });
    expect(errorsOf(form)).toEqual([]);
    expect((await post(buildStockTransferApiBody(form))).calculatedTax).toBe(EXPECTED);
  });

  it("23-h 다목 요건 미달(3호) — 승계 그대로 209,375,000", async () => {
    // (10억 − 1억 − 250만) → 3억 × 20% + 597,500,000 × 25%
    const r = await post(buildStockTransferApiBody(majorForm({ ...base, ...blockGate("40"), ...itemDonor("5000") })));
    expect(r.calculatedTax).toBe(209_375_000);
    expect(r.carryoverDetail?.outcome).toBe("applied");
    expect(r.carryoverDetail?.exclusionReason).toBeUndefined();
  });

  it("23-j 다종목 합산 — 215,010,000 + 134,375,000 = 349,385,000", async () => {
    const excluded = majorForm({ ...base, isHeavyRealEstateForRate: true, ...itemDonor("5000") });
    // 3호 주식(장기) — (6억 − 250만) → 3억 × 20% + 297,500,000 × 25% = 134,375,000
    const other = majorForm({ ...base, acquisitionDate: "2010-01-01", acquisitionCause: "purchase" });
    const r = await post({
      items: [excluded, other].map((f) => buildStockTransferApiBody(f)),
      deductionMode: "aggregate",
    });
    expect(r.totalCalculatedTax).toBe(349_385_000);
  });
});
