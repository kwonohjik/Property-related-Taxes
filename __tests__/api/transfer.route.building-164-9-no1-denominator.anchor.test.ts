/**
 * anchor — 「건물(토지 제외)」 × 영 §164⑨1호 공익수용: 환산 분모 = 기준시가 합계 − **토지분 차액** (V-16)
 *
 * 계획서: docs/00-pm/building-164-9-no1-denominator.plan.md §7.1 (E1~E5 · E8 · E9) · 사용자 결정 2026-12-25 Q-1 a.
 * 종전: 분모 = 「㎡당 최솟값 × 면적」 하나라 건물분이 통째로 빠졌다(낮출 차액이 없는 경우 B 에서도).
 * 경로: 폼 → ⑧ → ④(본문 가로챔) → route. 세율은 mock.
 *
 * 시료 S: 매매 2022-01-10 · 양도 2026-03-01 · 양도가 10억 · 100㎡ · 환산 · 취득 당시 1억 + 6천만 · 양도 당시 2.4억(㎡당 240만) + 1.6억 = 4억.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { previewConversionDenominator } from "@/lib/calc/transfer-estimated-preview";
import { bundledForm, calc, sbForm } from "@/__tests__/calc/_self-built-housing-fixture";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const S = { assetKind: "building", standardPriceAtAcq: "160000000", standardPriceAtTransfer: "400000000", isSelfBuilt: false, buildingType: "", constructionDate: "" } as Partial<AssetForm>;
const expr = (comp: string, basis: string) => ({ transferCause: "public_expropriation", compensationPerSqm: comp, compensationBasisStdPrice: basis }) as Partial<AssetForm>;
/** A 차액 있음(보상 200만 · 기초 220만) · B 차액 없음(900만 · 240만) */
const A = expr("2000000", "2200000");
const B = expr("9000000", "2400000");
const aggTotal = (json: Any): number => json.data.aggregated.totalTax;

describe("E1·E2 단건", () => {
  it("E1 차액 있음 — 분모 360,000,000(토지분 200,000,000 + 건물분 160,000,000) · 결정세액 175,821,947 (종전 200,000,000 / 47,351,920)", async () => {
    const r = await calc(sbForm({ ...S, ...A }));
    expect(r.issues).toEqual([]);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((r.result as Any).expropriationValuationDetail).toEqual({
      perSqmCandidates: { standard: 2_400_000, compensation: 2_000_000, basis: 2_200_000 },
      chosenPerSqm: 2_000_000, area: 100, denominator: 360_000_000, standardKind: "land", buildingStandardTotal: 160_000_000,
    });
    expect(r.result?.determinedTax).toBe(175_821_947);
  });
  it("E2 차액 없음 — 일반 양도와 같은 결정세액 192,995,280 (종전 93,965,253)", async () => {
    const [b, general] = [await calc(sbForm({ ...S, ...B })), await calc(sbForm(S))];
    expect((b.result as Any).expropriationValuationDetail.denominator).toBe(400_000_000);
    expect([b.result?.determinedTax, general.result?.determinedTax]).toEqual([192_995_280, 192_995_280]);
  });
});

describe("E3 다건(연간 합산) — 직접 본문", () => {
  const P = {
    propertyId: "a1", propertyLabel: "a1", isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false,
    householdHousingCount: 2, residencePeriodMonths: 0, reductions: [], annualBasicDeductionUsed: 0, propertyType: "building", transferPrice: 1_000_000_000, transferDate: "2026-03-01",
    acquisitionPrice: 0, acquisitionDate: "2022-01-10", expenses: 0, acquisitionCause: "purchase", useEstimatedAcquisition: true, acquisitionMethod: "estimated",
    standardPriceAtAcquisition: 160_000_000, standardPriceAtTransfer: 400_000_000, transferCause: "public_expropriation", standardPricePerSqmAtTransfer: 2_400_000, transferArea: 100,
  };
  const multi = async (over: object) => {
    const res = await MULTI(new NextRequest("http://localhost/api/calc/transfer/multi", {
      method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ taxYear: 2026, annualBasicDeductionUsed: 0, properties: [{ ...P, ...over }] }),
    }));
    const json = (await res.json()) as Any;
    expect(res.status, JSON.stringify(json.error)).toBe(200);
    return json.data;
  };
  it("차액 있음·없음의 환산취득가액 444,444,444 · 400,000,000 (종전 800,000,000 · 666,666,666)", async () => {
    const a = await multi({ compensationPerSqm: 2_000_000, compensationBasisStdPrice: 2_200_000 });
    const b = await multi({ compensationPerSqm: 9_000_000, compensationBasisStdPrice: 2_400_000 });
    expect([a.properties[0].acquisitionPrice ?? a.properties[0].estimatedBase, b.properties[0].acquisitionPrice ?? b.properties[0].estimatedBase]).toEqual([444_444_444, 400_000_000]);
    expect([a.determinedTax, b.determinedTax]).toEqual([175_821_947, 192_995_280]);
  });
});

describe("E4 함께 양도 두 번째 자산(기준시가 10억 = 토지 6억 + 건물 4억)", () => {
  const over = { ...S, standardPriceAtTransfer: "1000000000" } as Partial<AssetForm>;
  it("차액 있음(보상 500만) 329,054,733 · 차액 없음 333,161,400 = 일반 양도 (종전 296,201,400 · 308,521,400)", async () => {
    const [a, b, g] = [await calc(bundledForm({ ...over, ...expr("5000000", "5500000") })), await calc(bundledForm({ ...over, ...expr("9000000", "6000000") })), await calc(bundledForm(over))];
    for (const r of [a, b, g]) expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect([aggTotal(a.json), aggTotal(b.json), aggTotal(g.json)]).toEqual([329_054_733, 333_161_400, 333_161_400]);
  });
});

describe("E5 ⑥ 사이드바 계산 전 — 엔진과 같은 분모", () => {
  it("차액 있음 360,000,000 · 차액 없음 400,000,000", () => {
    const d = (o: Partial<AssetForm>) => previewConversionDenominator(sbForm({ ...S, ...o }).assets[0], "2026-03-01", 400_000_000);
    expect([d(A), d(B)]).toEqual([360_000_000, 400_000_000]);
  });
});

describe("E8 축 B 지분 60% + 40% — 건물분이 있는 시료", () => {
  it("두 카드 모두 분모 360,000,000 · 총 세액이 단건과 같다", async () => {
    const one = await calc(sbForm({ ...S, ...A }));
    const f = sbForm({ ...S, ...A, ownershipNumerator: "60", ownershipDenominator: "100" });
    f.assets = [f.assets[0], { ...f.assets[0], assetId: "share-2", ownershipNumerator: "40" }];
    const r = await calc(f);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const props = (r.json as Any).data.aggregated.properties as Any[];
    expect(props.map((p) => p.expropriationValuationDetail?.denominator)).toEqual([360_000_000, 360_000_000]);
    expect(Math.abs(aggTotal(r.json) - one.result!.totalTax)).toBeLessThanOrEqual(2);
  });
});

describe("E9 대조 — 바뀌지 않는 자산", () => {
  const post = async (over: object) => {
    const base = {
      isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0,
      reductions: [], annualBasicDeductionUsed: 0, propertyType: "building", transferPrice: 1_000_000_000, transferDate: "2026-03-01", acquisitionPrice: 0, acquisitionDate: "2022-01-10", expenses: 0,
      acquisitionCause: "purchase", useEstimatedAcquisition: true, acquisitionMethod: "estimated", standardPriceAtAcquisition: 100_000_000, standardPriceAtTransfer: 240_000_000,
      transferCause: "public_expropriation", standardPricePerSqmAtTransfer: 2_400_000, transferArea: 100, compensationPerSqm: 2_000_000, compensationBasisStdPrice: 2_200_000,
    };
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify({ ...base, ...over }) }));
    const json = (await res.json()) as Any;
    expect(res.status, JSON.stringify(json.error)).toBe(200);
    return json.data.result.expropriationValuationDetail;
  };
  it("토지 — 합계가 ㎡당 × 면적보다 커도 건물분을 더하지 않는다: 200,000,000", async () => {
    const d = await post({ propertyType: "land", standardPriceAtTransfer: 300_000_000 });
    expect(d.denominator).toBe(200_000_000);
    expect(d).not.toHaveProperty("buildingStandardTotal");
  });
  it.each([[240_000_000], [150_000_000]])("건물 · 합계 %d(건물분 0 또는 토지분보다 작은 직접 API 값) — 종전 200,000,000 · 건물분 줄 없음", async (total) => {
    const d = await post({ standardPriceAtTransfer: total });
    expect(d.denominator).toBe(200_000_000);
    expect(d).not.toHaveProperty("buildingStandardTotal");
  });
});
