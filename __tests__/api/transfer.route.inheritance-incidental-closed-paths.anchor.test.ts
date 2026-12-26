/**
 * anchor — 상속·증여 「취득세 등 부대비용」(영 §89①3호) 2차: 닫혀 있던 경로 열기.
 * 계획서 `docs/00-pm/inheritance-incidental-closed-paths.plan.md` §3·§6 (Q-1~Q-5 a · 2026-12-22 사용자 결정).
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | IC2-7 | 소유자 분리(건물만·토지만 본인) × 상속 · 부대비용 10,000,000 | 소유 파트 취득가액 +10,000,000(안분 없음) · 차익 −10,000,000 · 비소유 파트 불변 · 산식 각주 |
 * | IC2-4 | D2 건물 상속 + 토지 매매 · 부대비용 10,000,000 | 건물 파트 +10,000,000 · ④ `buildingIncidentalCost` · 자산 단위 의제 미전송 · 사이드바 합계 가산 |
 * | IC2-5 | 부담부증여 K-4 · 채무비율 2/5 | 단서 밖 · 단서 구간(§164 칸 비움) · 단서 구간(STEP 0.45) 모두 차익 −4,000,000 — 두 경로가 함께 실려도 한 번만 |
 * | IC2-7p | 소유자 분리 × 의제취득일 전 ① 채택(평가액 9억 · 1984 상속) | 건물만 27,785,000 → 25,335,000 · 건물 파트 +10,000,000 |
 * | IC2-4s | D2 × 지분 1/2 | 건물 파트 +5,000,000(① 평가액과 같은 지분율) · 차익 −5,000,000 |
 * | IC2-5s | 부담부증여 K-4 × 지분 1/2 | 차익 −4,000,000 · echo 5,000,000(지분 몫) |
 * | IC2-9 | 신고서(⑦) 취득가액 칸 각주 | D2 건물 칸 「건물 취득가액에 취득세 등 부대비용 10,000,000 포함 (소득세법 시행령 §89 ① 3호)」 — 상세명세서·합산 신고서·PDF와 같은 leaf |
 * | IC2-8 | 닫힘 술어 | 다필지 안내 문구 · 가업상속 · 일반건물·겸용 · 부담부증여 × 입주권·소유자 분리 |
 * 재개발 의제취득일 전(IC2-1·2)은 엔진 anchor `__tests__/tax-engine/transfer-tax/redevelopment/pre-deemed-incidental-cost.anchor.test.ts`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { allIssues, captureBody, postTransfer } from "../calc/_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { splitAcqFormulaText } from "@/components/calc/results/transfer/split-acq-text";
import { inheritanceIncidentalCostClosedReason, inheritanceIncidentalCostClosedNote } from "@/lib/calc/inheritance-incidental-cost";
vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const HH = { transferDate: "2023-02-16", filingDate: "2023-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false, householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true };
const INH: Loose = {
  addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", buildingOwnerSameHousehold: true, landOnlyBuildingSoldTogether: true, buildingOwnerHouseholdMerged: false, acquisitionCause: "inheritance", acquisitionDate: "2015-01-01",
  decedentAcquisitionDate: "2005-01-01", actualSalePrice: "1,200,000,000", publishedValueAtInheritance: "300,000,000",
  inheritanceValuationMethod: "supplementary", fixedAcquisitionPrice: "", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtTransfer: "5600000", buildingStandardPriceAtTransfer: "840000000", standardPricePerSqmAtAcq: "2400000",
  standardPriceAtAcq: "480000000", buildingStandardPriceAtAcq: "360000000", standardPriceAtTransfer: "1400000000",
};
const D2: Loose = {
  addressJibun: "서울 강남구 테스트동 3-3", assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2018-05-01", inheritanceStartDate: "2018-05-01",
  decedentAcquisitionDate: "2000-01-01", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-01-10", landCauseHost: "inheritance", landAcquisitionCause: "purchase",
  landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "300,000,000", buildingAcquisitionPrice: "400,000,000",
  saleSplitMode: "actual", landTransferPrice: "700,000,000", buildingTransferPrice: "500,000,000", actualSalePrice: "1,200,000,000",
  landStandardPriceAtTransfer: "700,000,000", buildingStandardPriceAtTransfer: "500,000,000", acquisitionArea: "100", transferArea: "100",
};
const form = (a: Loose): TransferFormData =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), { ...HH, contractTotalPrice: String(a.actualSalePrice).replace(/,/g, ""), assets: [{ ...makeDefaultAsset(1), ...a } as AssetForm] })) as TransferFormData;
async function run(a: Loose) {
  const f = form(a);
  const body = (await captureBody(f)) as Loose;
  const r = await postTransfer(body);
  const res = (r.result ?? {}) as Loose;
  const sd = res.splitDetail;
  let side: unknown;
  try { side = computeTransferPerAssetSummary(f, r.json?.data).rows[0]?.acqPrice; } catch (e) { side = String(e).slice(0, 60); }
  return { fe8: allIssues(f).map((i) => i.field), status: r.status, err: r.json?.error ? JSON.stringify(r.json.error).slice(0, 200) : undefined, tax: res.calculatedTax, gain: res.transferGain,
    sd, land: sd ? [sd.land.acquisitionPrice, sd.land.incidentalCost] : undefined, bld: sd ? [sd.building.acquisitionPrice, sd.building.incidentalCost] : undefined,
    bodyInc: body.inheritedAcquisition?.incidentalCost, bodyBInc: body.buildingIncidentalCost, side };
}
const bg = (market: string, debt: string, actual: string, land = false): Loose => ({
  transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: market,
  bgMortgageDebtAmount: debt, bgLendingDepositTotal: "0", bgAcquisitionMethod: "actual",
  ...(land ? { bgActualAcquisitionLand: actual } : { bgActualAcquisitionTotal: actual }),
});
const LAND: Loose = {
  addressJibun: "제주특별자치도 강남구 테스트동 1-1", assetKind: "land", acquisitionCause: "inheritance", acquisitionDate: "1988-06-01",
  decedentAcquisitionDate: "1980-01-01", actualSalePrice: "500,000,000", publishedValueAtInheritance: "100,000,000",
  inheritanceValuationMethod: "supplementary", standardPriceAtTransfer: "300,000,000", fixedAcquisitionPrice: "",
  acquisitionArea: "100", transferArea: "100",
  pre1990Enabled: true, pre1990PricePerSqm_1990: "5,000,000", pre1990Grade_current: "100", pre1990Grade_prev: "90", pre1990Grade_atAcq: "80",
};

const INC = { inheritanceIncidentalCost: "10,000,000" };

describe("IC2-7 소유자 분리 — 소유 파트에 전액(Q-1 a)", () => {
  it.each([
    ["building_only", 154_500_000, 151_140_000],
    ["land_only", 94_022_000, 90_830_000],
  ] as const)("%s", async (owns, taxBefore, taxAfter) => {
    const a = await run({ ...INH, selfOwns: owns });
    const b = await run({ ...INH, selfOwns: owns, ...INC });
    expect([b.fe8, b.status]).toEqual([[], 200]);
    expect(a.tax).toBe(taxBefore);
    expect(b.tax).toBe(taxAfter);
    expect(b.gain).toBe(a.gain - 10_000_000);
    expect(b.bodyInc).toBe(10_000_000);
    const [own, other] = owns === "building_only" ? [b.bld, b.land] : [b.land, b.bld];
    const [ownA, otherA] = owns === "building_only" ? [a.bld, a.land] : [a.land, a.bld];
    expect(own).toEqual([ownA![0] + 10_000_000, 10_000_000]);
    expect(other![0]).toBe(otherA![0]);
    expect(splitAcqFormulaText(b.sd)).toContain(`${owns === "building_only" ? "건물" : "토지"} 취득가액에 취득세 등 부대비용 10,000,000 포함 (소득세법 시행령 §89 ① 3호)`);
  });
});

const SHARE = { ownershipNumerator: "1", ownershipDenominator: "2", ownershipRemainderThirdParty: "yes" };

describe("IC2-7p 소유자 분리 × 의제취득일 전 ① 채택", () => {
  it("건물만 · 평가액 9억 · 1984 상속 → 건물 파트 +10,000,000 · 27,785,000 → 25,335,000", async () => {
    const pre = { ...INH, selfOwns: "building_only", acquisitionDate: "1984-01-01", inheritanceStartDate: "1984-01-01", decedentAcquisitionDate: "1970-01-01", publishedValueAtInheritance: "900,000,000" };
    const a = await run(pre);
    const b = await run({ ...pre, ...INC });
    expect([b.fe8, b.status]).toEqual([[], 200]);
    expect([a.tax, b.tax]).toEqual([27_785_000, 25_335_000]);
    expect(b.bld).toEqual([a.bld![0] + 10_000_000, 10_000_000]);
    expect(b.land![0]).toBe(a.land![0]);
  });
});

describe("IC2-4 D2 건물 상속 + 토지 매매 — 건물 파트에 가산(C-2)", () => {
  it("IC2-4s 지분 1/2 → 건물 +5,000,000 · 차익 −5,000,000", async () => {
    const a = await run({ ...D2, ...SHARE, actualSalePrice: "600,000,000" });
    const b = await run({ ...D2, ...SHARE, actualSalePrice: "600,000,000", ...INC });
    expect([b.fe8, b.status, b.bodyBInc]).toEqual([[], 200, 5_000_000]);
    expect(b.bld).toEqual([a.bld![0] + 5_000_000, 5_000_000]);
    expect(b.gain).toBe(a.gain - 5_000_000);
  });
  it("IC2-9 신고서 취득가액 칸 각주", async () => {
    const f = form({ ...D2, ...INC });
    const r = await postTransfer((await captureBody(f)) as Loose);
    const row = buildRows(r.result as never, "split-2col", f, f.assets[0]).find((x) => x.label === "취득가액") as Loose;
    expect(row.values.building).toBe(410_000_000);
    expect(row.roseNotes.building).toBe("건물 취득가액에 취득세 등 부대비용 10,000,000 포함 (소득세법 시행령 §89 ① 3호)");
  });
  it("건물 410,000,000 · 차익 −10,000,000 · 세액 128,260,000 → 124,580,000 · 사이드바 710,000,000", async () => {
    const a = await run(D2);
    const b = await run({ ...D2, ...INC });
    expect([b.fe8, b.status]).toEqual([[], 200]);
    expect([a.tax, b.tax]).toEqual([128_260_000, 124_580_000]);
    expect(b.bld).toEqual([410_000_000, 10_000_000]);
    expect(b.land).toEqual([300_000_000, undefined]);
    expect([b.bodyBInc, b.bodyInc]).toEqual([10_000_000, undefined]);
    expect([a.side, b.side]).toEqual([700_000_000, 710_000_000]);
  });
});

describe("IC2-5 부담부증여 K-4 — 실지 A에 더한 뒤 × 채무비율 2/5 · 한 번만(C-3)", () => {
  async function bgRun(a: Loose) {
    const f = form(a);
    const body = (await captureBody(f)) as Loose;
    const r = await postTransfer(body);
    const res = (r.result ?? {}) as Loose;
    return {
      fe8: allIssues(f).map((i) => i.field), status: r.status, gain: res.transferGain as number,
      inhInc: body.inheritedAcquisition?.incidentalCost, bgInc: body.burdenedGiftInfo?.incidentalCost,
      echo: res.transferBurdenedGiftBreakdown?.acquisitionIncidentalCost,
      side: computeTransferPerAssetSummary(f, r.json?.data).rows[0]?.acqPrice,
    };
  }
  const BLANK164 = { pre1990Enabled: false, pre1990PricePerSqm_1990: "", pre1990Grade_current: "", pre1990Grade_prev: "", pre1990Grade_atAcq: "" };
  it.each([
    ["단서 밖(1991 상속)", { acquisitionDate: "1991-06-01" }, 160_000_000, false],
    ["단서 구간 · §164 칸 비움", BLANK164, 160_000_000, false],
    ["단서 구간 · STEP 0.45(§164 승)", {}, 104_446_760, true],
  ] as const)("%s", async (_n, over, gainBefore, viaStep) => {
    const base = { ...LAND, ...bg("500,000,000", "200,000,000", "100,000,000", true), ...over };
    const a = await bgRun(base);
    const b = await bgRun({ ...base, ...INC });
    expect([b.fe8, b.status]).toEqual([[], 200]);
    expect(a.gain).toBe(gainBefore);
    expect(b.gain).toBe(gainBefore - 4_000_000);
    expect(b.bgInc).toBe(10_000_000);
    expect(b.inhInc).toBe(viaStep ? 10_000_000 : undefined);
    expect(b.echo).toBe(viaStep ? undefined : 10_000_000);
    expect(b.side).toBe((a.side as number) + 4_000_000);
  });
});

describe("IC2-5s 부담부증여 K-4 × 지분 1/2", () => {
  it("차익 −4,000,000 · echo 5,000,000(지분 몫)", async () => {
    const base = { ...LAND, ...bg("500,000,000", "200,000,000", "100,000,000", true), ...SHARE, acquisitionDate: "1991-06-01", actualSalePrice: "250,000,000" };
    const go = async (a: Loose) => {
      const f = form(a);
      const r = await postTransfer((await captureBody(f)) as Loose);
      const res = (r.result ?? {}) as Loose;
      return { fe8: allIssues(f).map((i) => i.field), gain: res.transferGain as number, echo: res.transferBurdenedGiftBreakdown?.acquisitionIncidentalCost };
    };
    const a = await go(base);
    const b = await go({ ...base, ...INC });
    expect(b.fe8).toEqual([]);
    expect(b.gain).toBe(a.gain - 4_000_000);
    expect([a.echo, b.echo]).toEqual([undefined, 5_000_000]);
  });
});

describe("IC2-8 닫힘 술어 · 안내", () => {
  const inh = (o: Partial<AssetForm>) => ({ ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2010-01-01", inheritanceStartDate: "2010-01-01", ...o }) as AssetForm;
  it.each([
    ["다필지", { assetKind: "land", parcelMode: true, parcels: [{ id: "p1" }] }, "multi_parcel"],
    ["일반건물", { assetKind: "general_building" }, "part_cards"],
    ["겸용", { isMixedUseHouse: true }, "part_cards"],
    ["부담부증여 × 입주권", { assetKind: "right_to_move_in", transferType: "burdened_gift" }, "burdened_gift"],
    ["부담부증여 × 소유자 분리", { transferType: "burdened_gift", selfOwns: "land_only", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2005-01-01" }, "burdened_gift"],
    ["열림 — 소유자 분리", { selfOwns: "land_only", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2005-01-01" }, null],
    ["열림 — D2", { hasSeperateLandAcquisitionDate: true, landCauseHost: "inheritance", landAcquisitionCause: "purchase", landAcquisitionDate: "2005-01-01" }, null],
    ["열림 — 부담부증여 주택", { transferType: "burdened_gift" }, null],
    ["열림 — 재개발 의제취득일 전", { assetKind: "redevelopment_apt", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }, null],
  ] as const)("%s → %s", (_n, o, reason) => {
    expect(inheritanceIncidentalCostClosedReason(inh(o as Partial<AssetForm>))).toBe(reason);
  });
  it("다필지 안내 — 필지 취득가액 칸에 합쳐 입력(Q-2 a)", () => {
    expect(inheritanceIncidentalCostClosedNote("multi_parcel")).toContain("필지마다 「취득가액」 칸에 상속개시일(증여일) 평가액과 그 필지분 취득세 등 부대비용");
  });
});
