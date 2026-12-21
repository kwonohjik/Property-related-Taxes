/**
 * anchor(⑧·④·⑫·⑭ 다건) — 의제취득일(1985.1.1.) 전 매수 자산, ②를 산정할 수 없는 입력은 다건이 받는다
 * (계획서 docs/02-design/features/multi-pre-deemed-purchase-no-compare-allow.plan.md §6 3단계 · V-2·V-5).
 *
 * 환산 모드 + 「취득 당시 실지거래가액」 칸 빔 → 엔진 비교 STEP이 아무것도 하지 않는다. 다건 ④는 `preDeemedPurchase`를 싣지 않지만
 * 단건(싣는다)과 결과가 같아야 한다. 기대값은 하드코딩하지 않고 단건 route 결과로 정한다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { NextRequest } from "next/server";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { runSingle, buildMultiBody, postMulti } from "./_helpers/single-multi-route-parity";
import { rosterForDeclaredCount } from "./_helpers/roster-for-declared-count";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type Obj = Record<string, unknown>;

function form(o: Partial<AssetForm>): TransferFormData {
  const f = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: "2026-01-12", isOneHousehold: false, residencePeriodMonths: "0",
    // 계약 총액 = 양도가액(다르면 일반건물은 계약 총액으로 안분해 차손이 난다 — 결정세액 0끼리 같아지는 무구별 픽스처)
    contractTotalPrice: String(o.actualSalePrice ?? "").replace(/,/g, ""),
    householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: true,
  });
  f.assets = [{ ...makeDefaultAsset(1), ...o } as AssetForm];
  return f;
}

// 토지 · 1984.6.1. 매수(취득일 칸 = 의제취득일) · 환산 · 1990.8.30. 전 토지라 §164④ 칸(취득시 기준시가 칸은 화면이 채운 값 — 500,000 × 200㎡ × 등급 비율 1) · 실가 칸 빔
const LAND_EST: Partial<AssetForm> = {
  addressJibun: "테스트 24", regionCode: "2826010100", assetKind: "land", landNature: "standalone", acquisitionArea: "200", transferArea: "200",
  acquisitionCause: "purchase", transferType: "regular", actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000",
  acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: "1984-06-01", standardPriceAtTransfer: "250000000", standardPriceAtAcq: "100000000",
  useEstimatedAcquisition: true, fixedAcquisitionPrice: "", pre1990Enabled: true, pre1990GradeMode: "value",
  pre1990Grade_current: "100000", pre1990Grade_prev: "100000", pre1990Grade_atAcq: "100000", pre1990PricePerSqm_1990: "500000",
} as Partial<AssetForm>;

describe("다건 — 의제취득일 전 매수 · ② 미산정 입력", () => {
  it("⑧ 통과 · 다건 ④도 단건 ④와 같은 preDeemedPurchase를 싣는다(후속 §9)", async () => {
    const f = form(LAND_EST);
    expect(validateMultiSupportedMode(f)).toBeNull();
    const s = await runSingle(f);
    expect(s.body.preDeemedPurchase).toEqual({ originalAcquisitionDate: "1984-06-01" });
    const m = await buildMultiBody([f]);
    expect((m.properties as Obj[])[0].preDeemedPurchase).toEqual(s.body.preDeemedPurchase);
  });

  it("단건(preDeemedPurchase 있음·없음)과 다건의 취득가액·필요경비·양도차익·장기보유특별공제·결정세액이 같다", async () => {
    const f = form(LAND_EST);
    const s = await runSingle(f);
    expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
    // 단건 본문에서 preDeemedPurchase만 빼도 결과가 같다(V-2)
    const { preDeemedPurchase: _pd, ...without } = s.body;
    const res = await SINGLE(new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(without) }));
    const r2 = (((await res.json()) as Obj).data as Obj).result as Obj;
    expect(r2.determinedTax).toBe(s.r.determinedTax);
    expect(r2.estimatedBase).toBe(s.r.estimatedBase);
    expect(r2.expenses).toBe(s.r.expenses);
    expect(s.r.preDeemedPurchaseDetail).toBeUndefined();

    const mb = await buildMultiBody([f]);
    const m = await postMulti(mb);
    expect(m.status, JSON.stringify(m.json).slice(0, 400)).toBe(200);
    const p = m.props[0];
    // 단건 결과의 취득가액 = estimatedBase(환산) · 필요경비 = expenses
    expect(p.acquisitionPrice).toBe(s.r.estimatedBase);
    expect(p.necessaryExpense).toBe(s.r.expenses);
    expect(p.transferGain).toBe(s.r.transferGain);
    expect(p.longTermHoldingDeduction).toBe(s.r.longTermHoldingDeduction);
    expect((m.json.data as Obj).determinedTax).toBe(s.r.determinedTax);
    expect(Number(s.r.determinedTax)).toBeGreaterThan(0);
  });
});

/**
 * 후속(Q-3 · 분리 파트 · 일반건물) — ②가 산정되는 입력도 다건 ④·⑫·⑭가 단건과 같은 leaf로 옮긴다.
 * 기대값은 단건 route 결과: 결정세액·자산 행 `preDeemedPurchaseDetail`(일반건물은 집계 결정세액)이 같다.
 */
// 주택 · 토지만 1984.6.1. 매수(분리 파트) · 실가 모드 — pre-deemed-purchase-split.anchor의 HOUSE와 같은 값
const HOUSE_SPLIT: Partial<AssetForm> = {
  addressJibun: "테스트 5-1", regionCode: "2826010100", assetKind: "housing", acquisitionCause: "purchase", transferType: "regular",
  hasSeperateLandAcquisitionDate: true, usePreHousingDisclosure: false,
  landAcquisitionDate: "1985-01-01", acquisitionDate: "1990-03-01", preDeemedOriginalLandAcquisitionDate: "1984-06-01",
  actualSalePrice: "1,000,000,000", fixedSalePrice: "1,000,000,000", landTransferPrice: "500,000,000", buildingTransferPrice: "500,000,000", saleSplitMode: "actual",
  landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "100,000,000", buildingAcquisitionPrice: "400,000,000",
  acquisitionArea: "200", transferArea: "200", houseSizeType: "regular", standardPriceAtTransfer: "500000000",
  landStandardPriceAtTransfer: "250000000", buildingStandardPriceAtTransfer: "250000000",
} as Partial<AssetForm>;
// 일반건물 · 매매 일괄 · 1984.6.1. · 실가 5억 — pre-deemed-purchase-gb.anchor의 GB와 같은 값
const GB_BUNDLED: Partial<AssetForm> = {
  addressJibun: "테스트 3-1", regionCode: "2826010100", assetKind: "general_building", acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "1985-01-01", landAcquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: "1984-06-01",
  actualSalePrice: "1,000,000,000", fixedSalePrice: "1,000,000,000", fixedAcquisitionPrice: "500,000,000",
  gbLandArea: "205", gbBuildingArea: "200", gbBuildingFootprintArea: "100", gbZoneType: "general_residential",
  gbTransferLandPricePerSqm: "2000000", gbTransferBuildingValue: "300000000", gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "150000000",
} as Partial<AssetForm>;

/** 단건 결정세액 — 일반건물은 `mode: bundled`라 `data.aggregated`에 있다 */
const singleTax = (json: Obj) => {
  const d = json.data as Obj;
  return ((d.aggregated as Obj | undefined)?.determinedTax ?? (d.result as Obj).determinedTax) as number;
};

describe("다건 — 의제취득일 전 매수 · ②가 산정되는 입력(후속 Q-3·분리 파트·일반건물)", () => {
  it.each([
    ["P-2 토지 환산 + 실가 칸 3억", { ...LAND_EST, preDeemedActualPrice: "300,000,000" }, true],
    ["P-3 토지 실가 모드 1억", { ...LAND_EST, useEstimatedAcquisition: false, fixedAcquisitionPrice: "100,000,000", pre1990Enabled: false }, true],
    ["P-6 주택 토지 파트만 1985 전(실가)", HOUSE_SPLIT, true],
    ["P-7 일반건물 일괄 실가", GB_BUNDLED, false],
  ] as [string, Partial<AssetForm>, boolean][])("%s → ⑧ 통과 · 단건과 결정세액·비교 명세가 같다", async (_n, o, perAssetDetail) => {
    const f = rosterForDeclaredCount(form(o)) as TransferFormData;
    expect(validateMultiSupportedMode(f)).toBeNull();
    const s = await runSingle(f);
    expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
    const m = await postMulti(await buildMultiBody([f]));
    expect(m.status, JSON.stringify(m.json).slice(0, 600)).toBe(200);
    expect(singleTax(s.json)).toBeGreaterThan(0);
    expect((m.json.data as Obj).determinedTax).toBe(singleTax(s.json));
    if (!perAssetDetail) {
      // 일반건물 — 비교 명세는 단건 `aggregated.generalBuildingValuationDetail`, 다건 `generalBuildingDetailsByAsset[자산]`에 실린다
      const sd = ((s.json.data as Obj).aggregated as Obj).generalBuildingValuationDetail as Obj;
      const md = ((m.json.data as Obj).generalBuildingDetailsByAsset as Record<string, Obj>).p1;
      expect(sd.preDeemedPurchase).toMatchObject({ selected: "clause2" });
      expect(md.preDeemedPurchase).toEqual(sd.preDeemedPurchase);
    }
    if (perAssetDetail) {
      expect(s.r.preDeemedPurchaseDetail).toBeDefined();
      expect(m.props[0].preDeemedPurchaseDetail).toEqual(s.r.preDeemedPurchaseDetail);
    }
  });
});
