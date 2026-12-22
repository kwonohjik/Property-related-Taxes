/**
 * anchor — 상속·증여 취득의 「취득세 등 부대비용」(소득세법 시행령 §163①1호 → §89①3호 · 계획서 `docs/00-pm/mokdong-share-followups.plan.md` §1·§7).
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | IC-1 | 교재 목동 60% 상속(2008) + 40% 매매 · 취득세 20,000,000(100%)을 새 칸에 | 지분 취득가액 496,800,000 · 필요경비 8,400,000(교재 값) · 사이드바도 같은 값 |
 * | IC-2 | 같은 사례 — 종전 입력(자본적지출 칸) 대조 | 결정세액 39,702,352 불변 · 칸만 취득가액 ↔ 필요경비 |
 * | IC-3 | 의제취득일 이후 §163⑨ 단서(평가액 < §164) | 비교는 더하기 전 값 · 채택 값에 가산 |
 * | IC-4 | 의제취득일 전 ① 채택 | 가산 |
 * | IC-5 | 의제취득일 전 ③ 환산 채택 | 가산 안 함 · 산식에 「더하지 않음」 |
 * | IC-6 | 증여(신고가액) | 가산 · 산식 |
 * | IC-7 | 칸 비움 | 종전 결과와 같다(키 없음) |
 * | IC-9 | 사이드바(⑥) 계산 전 — 단건 상속 평가액 · 단건 증여 신고가액 | 부대비용을 더한 값(엔진과 같은 술어) |
 * | IC-8 | 닫힌 경로(V-1 D-1~D-5 · 부담부증여) | ④가 싣지 않는다 · 열린 경로는 × 지분율로 싣는다 |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { runCalc } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { calculateInheritanceAcquisitionPrice } from "@/lib/tax-engine/inheritance-acquisition-price";
import { inheritanceIncidentalCostClosedReason, inheritanceIncidentalCostPayload } from "@/lib/calc/inheritance-incidental-cost";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const MOK = { addressJibun: "서울특별시 양천구 목동 903", regionCode: "1147010100", assetKind: "housing", isApartment: true, actualSalePrice: "1700000000" };
function mokdongForm(first: Record<string, unknown>): TransferFormData {
  const f = createDefaultTransferFormData();
  return {
    ...f, transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: "1700000000", totalTransferExpense: "14000000",
    assetSplitMode: "fractional", bundledSaleMode: "actual", isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, houses: [],
    assets: [
      { ...makeDefaultAsset(1), ...MOK, assetId: "s1", acquisitionCause: "inheritance", acquisitionDate: "2008-05-05", inheritanceStartDate: "2008-05-05",
        decedentAcquisitionDate: "2000-01-01", publishedValueAtInheritance: "808000000", inheritanceValuationMethod: "supplementary",
        ownershipNumerator: "60", ownershipDenominator: "100", residencePeriods: [{ moveInDate: "2008-05-05", moveOutDate: "2026-02-16" }], ...first },
      { ...makeDefaultAsset(2), ...MOK, assetId: "s2", isPrimaryForHouseholdFlags: false, acquisitionCause: "purchase", acquisitionDate: "2024-11-11",
        fixedAcquisitionPrice: "1528000000", ownershipNumerator: "40", ownershipDenominator: "100", residencePeriods: [{ moveInDate: "2024-11-11", moveOutDate: "2026-02-16" }] },
    ],
  } as unknown as TransferFormData;
}


const pv = (r: Awaited<ReturnType<typeof runCalc>>) =>
  (r.json.data.aggregated.properties as { acquisitionPrice: number; necessaryExpense: number; transferGain: number }[]).map((p) => [
    p.acquisitionPrice,
    p.necessaryExpense,
    p.transferGain,
  ]);

describe("route — 교재 목동 지분 사례", () => {
  it("IC-1 취득세 20,000,000을 부대비용 칸에 → 상속 지분 취득가액 496,800,000 · 필요경비 8,400,000 (교재) · 사이드바 같은 값", async () => {
    const f = mokdongForm({ inheritanceIncidentalCost: "20000000" });
    const r = await runCalc(f);
    expect(r.issues).toEqual([]);
    expect(r.status).toBe(200);
    expect(pv(r)).toEqual([
      [496_800_000, 8_400_000, 514_800_000],
      [611_200_000, 5_600_000, 63_200_000],
    ]);
    const formula = r.json.data.aggregated.properties[0].inheritedAcquisitionDetail.formula as string;
    expect(formula).toContain("+ 취득세 등 부대비용 12,000,000 (소득세법 시행령 §89 ① 3호) = 496,800,000");
    const rows = computeTransferPerAssetSummary(f, r.json.data).rows;
    expect(rows[0].acqPrice).toBe(496_800_000);
  });

  it("IC-2 종전 입력(자본적지출 칸)과 결정세액 같다 — 칸만 다르다", async () => {
    const before = await runCalc(mokdongForm({ capitalExpenditure: "20000000" }));
    const after = await runCalc(mokdongForm({ inheritanceIncidentalCost: "20000000" }));
    expect(before.json.data.aggregated.determinedTax).toBe(39_702_352);
    expect(after.json.data.aggregated.determinedTax).toBe(39_702_352);
    expect(pv(before)[0]).toEqual([484_800_000, 20_400_000, 514_800_000]);
  });

  it("IC-7 칸 비움 → payload 키 없음 · 산식에 부대비용 줄 없음", async () => {
    const r = await runCalc(mokdongForm({}));
    expect(r.json.data.aggregated.properties[0].inheritedAcquisitionDetail.formula).not.toContain("부대비용");
    expect(r.json.data.aggregated.properties[0].inheritedAcquisitionDetail.incidentalCost).toBeUndefined();
  });
});

describe("engine — calculateInheritanceAcquisitionPrice", () => {
  const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
  it("IC-3 의제취득일 이후 §163⑨ 단서 — max(평가액 3억, §164⑦ 4억) = 4억 + 1천만", () => {
    const r = calculateInheritanceAcquisitionPrice({
      inheritanceDate: D("2003-05-01"), assetKind: "house_individual", reportedValue: 300_000_000, reportedMethod: "supplementary",
      houseValuationStdPrice: 400_000_000, incidentalCost: 10_000_000,
    });
    expect(r.acquisitionPrice).toBe(410_000_000);
    expect(r.incidentalCost).toEqual({ amount: 10_000_000, added: true });
  });
  it("IC-4 의제취득일 전 ① 채택 → 가산", () => {
    const r = calculateInheritanceAcquisitionPrice({
      inheritanceDate: D("1980-05-01"), assetKind: "land", reportedValue: 300_000_000, incidentalCost: 5_000_000,
      transferDate: D("2025-05-01"), transferPrice: 1_000_000_000, standardPriceAtDeemedDate: 10_000_000, standardPriceAtTransfer: 500_000_000,
    });
    expect(r.preDeemedBreakdown?.selectedMethod).toBe("reported");
    expect(r.acquisitionPrice).toBe(305_000_000);
  });
  it("IC-5 의제취득일 전 ③ 환산 채택 → 더하지 않음 · 산식에 이유", () => {
    const r = calculateInheritanceAcquisitionPrice({
      inheritanceDate: D("1980-05-01"), assetKind: "land", reportedValue: 10_000_000, incidentalCost: 5_000_000,
      transferDate: D("2025-05-01"), transferPrice: 1_000_000_000, standardPriceAtDeemedDate: 100_000_000, standardPriceAtTransfer: 500_000_000,
    });
    expect(r.preDeemedBreakdown?.selectedMethod).toBe("converted");
    expect(r.acquisitionPrice).toBe(200_000_000);
    expect(r.incidentalCost).toEqual({ amount: 5_000_000, added: false });
    expect(r.formula).toContain("더하지 않음");
  });
  it("IC-6 증여 신고가액 + 부대비용", () => {
    const r = calculateInheritanceAcquisitionPrice({
      inheritanceDate: D("2020-05-01"), assetKind: "land", reportedValue: 500_000_000, reportedMethod: "supplementary", isGift: true, incidentalCost: 23_000_000,
    });
    expect(r.acquisitionPrice).toBe(523_000_000);
    expect(r.formula).toContain("+ 취득세 등 부대비용 23,000,000");
  });
  it("IC-7b 평가액 0(취득가액 0) + 부대비용 → 더하지 않는다(부대비용만으로 취득가액을 만들지 않음)", () => {
    const r = calculateInheritanceAcquisitionPrice({ inheritanceDate: D("2020-05-01"), assetKind: "land", reportedValue: 0, reportedMethod: "supplementary", incidentalCost: 1_000_000 });
    expect(r.acquisitionPrice).toBe(0);
    expect(r.incidentalCost).toBeUndefined();
  });
  it("IC-7 부대비용 없음 → incidentalCost 키 없음 · 값 종전과 같다", () => {
    const base = { inheritanceDate: D("2020-05-01"), assetKind: "land" as const, reportedValue: 500_000_000, reportedMethod: "supplementary" as const };
    expect(calculateInheritanceAcquisitionPrice(base)).toEqual(calculateInheritanceAcquisitionPrice({ ...base, incidentalCost: 0 }));
    expect(calculateInheritanceAcquisitionPrice(base).incidentalCost).toBeUndefined();
  });
});

describe("④ 전송 술어 — 닫힌 경로", () => {
  const inh = (o: Record<string, unknown>) =>
    ({ ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2010-01-01", inheritanceStartDate: "2010-01-01", inheritanceIncidentalCost: "10000000", ...o }) as AssetForm;
  it("IC-8a 열린 경로 — 단건 그대로 · 지분 × 지분율", () => {
    expect(inheritanceIncidentalCostPayload(inh({}), 1, false)).toEqual({ incidentalCost: 10_000_000 });
    expect(inheritanceIncidentalCostPayload(inh({}), 0.6, true)).toEqual({ incidentalCost: 6_000_000 });
    expect(inheritanceIncidentalCostPayload(inh({ acquisitionCause: "gift", acquisitionDate: "2010-01-01" }), 1, false)).toEqual({ incidentalCost: 10_000_000 });
  });
  it.each([
    ["D-1 소유자 분리", { selfOwns: "building_only" }, "owner_split"],
    ["D-2 다필지", { assetKind: "land", parcelMode: true, parcels: [{}] }, "multi_parcel"],
    ["D-3 가업상속", { familyBusinessInheritance: { decedentAcquisitionPrice: 1, inheritanceMarketValue: 1, fbDeductionAppliedRate: 0.5, inheritanceDate: "2010-01-01" } }, "family_business"],
    ["D-4 재개발 의제취득일 전", { assetKind: "redevelopment_apt", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }, "redev_pre_deemed"],
    ["D-4 원조합원 입주권 의제취득일 전", { assetKind: "right_to_move_in", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }, "redev_pre_deemed"],
    ["D-5 일반건물", { assetKind: "general_building" }, "part_cards"],
    ["D-5 겸용", { isMixedUseHouse: true }, "part_cards"],
    ["부담부증여", { transferType: "burdened_gift" }, "burdened_gift"],
  ])("IC-8b %s → 닫힘 · ④ 키 없음", (_n, o, reason) => {
    const a = inh(o);
    expect(inheritanceIncidentalCostClosedReason(a)).toBe(reason);
    expect(inheritanceIncidentalCostPayload(a, 1, false)).toEqual({});
  });
  it("IC-8c 재개발 의제취득일 이후 · 승계 입주권 의제취득일 전은 열림 · 매매는 대상 아님", () => {
    expect(inheritanceIncidentalCostClosedReason(inh({ assetKind: "redevelopment_apt" }))).toBeNull();
    expect(inheritanceIncidentalCostClosedReason(inh({ assetKind: "right_to_move_in", isSuccessorRightToMoveIn: true, acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }))).toBeNull();
    expect(inheritanceIncidentalCostClosedReason(inh({ acquisitionCause: "purchase" }))).toBeUndefined();
  });
});

describe("⑥ 사이드바 — 계산 전 프리뷰", () => {
  const single = (a: Record<string, unknown>) =>
    ({ ...createDefaultTransferFormData(), transferDate: "2026-02-16", assets: [{ ...makeDefaultAsset(1), assetKind: "land", actualSalePrice: "900000000", ...a }] }) as unknown as TransferFormData;
  it("IC-9 단건 상속 평가액 4억 + 부대비용 1천만 = 410,000,000 · 단건 증여 신고가액 5억 + 23,000,000", () => {
    const inh = single({ acquisitionCause: "inheritance", acquisitionDate: "2010-01-01", inheritanceStartDate: "2010-01-01", publishedValueAtInheritance: "400000000", inheritanceIncidentalCost: "10000000" });
    expect(computeTransferPerAssetSummary(inh, null).rows[0].acqPrice).toBe(410_000_000);
    const gift = single({ acquisitionCause: "gift", acquisitionDate: "2010-01-01", fixedAcquisitionPrice: "500000000", inheritanceIncidentalCost: "23000000" });
    expect(computeTransferPerAssetSummary(gift, null).rows[0].acqPrice).toBe(523_000_000);
    // 닫힌 경로(부담부증여 아님 · 소유자 분리 아님 …)가 아니면 더하고, 매매는 칸 값이 남아 있어도 더하지 않는다
    const purchase = single({ acquisitionCause: "purchase", acquisitionDate: "2010-01-01", fixedAcquisitionPrice: "500000000", inheritanceIncidentalCost: "23000000" });
    expect(computeTransferPerAssetSummary(purchase, null).rows[0].acqPrice).toBe(500_000_000);
  });
});
