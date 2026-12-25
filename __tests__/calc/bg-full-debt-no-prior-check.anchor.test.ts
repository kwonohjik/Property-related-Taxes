/**
 * anchor — 양도세 부담부증여에서 인수채무가 증여가액 이상이면 앞 증여를 검사하지도 싣지도 않는다(사용자 결정 2026-12-25·12-26).
 * 채무액 부분은 양도(소득세법 §88 1호 후단)라 엔진이 증여세를 계산하지 않는다. 종전에는 쓰이지 않는 사전증여 행의
 * 산출세액·과세표준·납부세액공제를 요구해 계산이 막혔다. 비교 단위 = 엔진이 증여세를 1회 계산하는 단위.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { captureBody } from "./_one-house-pr3a-calc-route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-property-payload";
import { bgDebtCoversGift, withoutUnusedBgPriorGifts } from "@/lib/calc/transfer-bg-prior-not-used";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

/** 겹쳐 쌓이지 않는 합산(법규과-2208)에 산출세액·과세표준까지 빈 행 — 종전에는 모두 막혔다 */
const PRIORS: AssetForm["bgPriorGifts"] = [
  { giftDate: "2018-11-02", giftAmount: "58509000", giftTaxPaid: "", computedTax: "", giftTaxBase: "" },
];
const R6_PRIORS: AssetForm["bgPriorGifts"] = [
  { giftDate: "2011-06-30", giftAmount: "15230000", giftTaxPaid: "9732400", computedTax: "9732400", giftTaxBase: "97324000" },
  { giftDate: "2018-11-02", giftAmount: "58509000", giftTaxPaid: "8107900", computedTax: "8107900", giftTaxBase: "81079000" },
];

const asset = (id: number, over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(id), addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2009-03-01",
    ownershipNumerator: "100", ownershipDenominator: "100",
    transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgDonorRelation: "lineal_ascendant_adult",
    bgLendingDepositTotal: "400000000", bgMortgageDebtAmount: "600000000", standardPriceAtTransfer: "1000000000", standardPriceAtAcq: "500000000",
    bgPriorGifts: PRIORS,
    ...over,
  }) as AssetForm;
const LAND: Partial<AssetForm> = { assetKind: "land", landNature: "standalone", transferArea: "100", acquisitionArea: "100" };
const GB: Partial<AssetForm> = {
  assetKind: "general_building", gbBuildingAcquisitionCause: "purchase", useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual",
  gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "8000000", gbTransferBuildingValue: "150000000",
  gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "100000000", gbZoneType: "general_residential", bgGiftBuildingStdPriceAtTransfer: "200000000",
};
const HALF: Partial<AssetForm> = { ownershipNumerator: "50", ownershipRemainderThirdParty: "yes", bgLendingDepositTotal: "0" };
const form = (assets: AssetForm[], over: Partial<TransferFormData> = {}): TransferFormData =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate: "2025-12-11", filingDate: "2026-05-31", assets, houses: [], presaleRights: [], contractTotalPrice: "", totalTransferExpense: "0",
    householdHousingCount: "1", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, ...over,
  }) as TransferFormData;

const priorIssues = (f: TransferFormData) =>
  [0, 1, 2, 3, 4, 5].flatMap((s) => collectStepIssues(s, f)).filter((i) => /사전증여|부담부증여 증여세 —/.test(i.message));
const allIssues = (f: TransferFormData) => [0, 1, 2, 3, 4, 5].flatMap((s) => collectStepIssues(s, f)).map((i) => i.message);
/** 엔진이 앞 증여를 실제로 쓰지 않는지 — ④가 뺀 행을 본문에 되돌려 넣고 비교한다(뺀 본문끼리 비교하면 늘 같다) */
const WIRE_PRIOR = { giftDate: "2020-01-15", giftAmount: 400_000_000, giftTaxPaid: 58_200_000, computedTax: 60_000_000, giftTaxBase: 350_000_000, giftTaxTimeBarred: true, roundMarriageBirthDeduction: 0 };
const withWirePriors = (body: Record<string, unknown>) => {
  const b = structuredClone(body) as Record<string, Record<string, unknown> | undefined>;
  for (const k of ["burdenedGiftInfo", "burdenedGiftWholeInfo"]) if (b[k]) b[k]!.priorGiftsWithin10Years = [WIRE_PRIOR];
  return b;
};
async function run(f: TransferFormData, patch: (b: Record<string, unknown>) => Record<string, unknown> = (b) => b) {
  const body = patch(await captureBody(f));
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }));
  return { body, status: res.status, json: (await res.json()) as { data?: Record<string, never> } };
}

describe("양도세 부담부증여 — 채무 ≥ 증여가액이면 앞 증여를 보지 않는다", () => {
  const cases: [string, TransferFormData][] = [
    ["단건 — 채무 = 기준시가", form([asset(1)])],
    ["단건 — R-6 차단 행", form([asset(1, { bgPriorGifts: R6_PRIORS })])],
    ["단건 — 담보평가가 기준시가보다 커서 채무 = 증여가액", form([asset(1, { standardPriceAtTransfer: "700000000" })])],
    ["단건 시가 — 채무 = 시가", form([asset(1, { bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1000000000", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "300000000" })])],
    ["공유 지분 50% — 채무 = 지분분 가액", form([asset(1, { ...HALF, bgMortgageDebtAmount: "500000000" })])],
    ["일반건물 — 채무 = 증여일 기준시가 합계", form([asset(1, GB)])],
    ["지분 분할 취득 60·40 — 채무 = 물건 전체 가액", form([asset(1, { ownershipNumerator: "60" }), asset(2, { ownershipNumerator: "40", transferType: "regular", acquisitionDate: "2015-03-01", bgPriorGifts: [] })], { assetSplitMode: "fractional", contractTotalPrice: "1000000000" })],
    ["함께 양도 — 두 물건 모두 채무 = 가액", form([asset(1), asset(2, { ...LAND, bgPriorGifts: [] })], { assetSplitMode: "companion" })],
  ];
  it.each(cases)("%s → ⑧ 통과 · 행 미전송 · 결과는 앞 증여가 없는 신고와 같다", async (_n, f) => {
    expect(bgDebtCoversGift(f)).toBe(true);
    expect(allIssues(f)).toEqual([]);
    const r = await run(f);
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain("2018-11-02");
    const withRows = await run(f, withWirePriors);
    expect(withRows.status, JSON.stringify(withRows.json)).toBe(200);
    expect(withRows.json).toEqual(r.json);
    expect(f.assets[0].bgPriorGifts?.length).toBeGreaterThan(0); // 폼에 입력한 값은 남는다
  });

  it("대조군 — 채무가 1원 적으면 같은 행이 결과를 바꾼다", async () => {
    const f = form([asset(1, { bgMortgageDebtAmount: "599999999", bgPriorGifts: [] })]);
    const [without, withRows] = [await run(f), await run(f, withWirePriors)];
    expect([without.status, withRows.status]).toEqual([200, 200]);
    expect(withRows.json).not.toEqual(without.json);
  });

  it("다건 본문에도 싣지 않는다", () => {
    expect(JSON.stringify(buildPropertyPayload(form([asset(1)])))).not.toContain("2018-11-02");
    expect(JSON.stringify(buildPropertyPayload(form([asset(1, { bgMortgageDebtAmount: "599999999" })])))).toContain("2018-11-02");
  });
});

describe("비해당 — 증여받은 재산이 있으면 종전대로 검사하고 싣는다", () => {
  const cases: [string, TransferFormData][] = [
    ["채무가 1원 적다", form([asset(1, { bgMortgageDebtAmount: "599999999" })])],
    ["공유 지분 — 채무가 지분분 가액보다 1원 적다", form([asset(1, { ...HALF, bgMortgageDebtAmount: "499999999" })])],
    ["함께 양도 — 한 물건만 채무 = 가액(계약 전체로는 증여분이 있다)", form([asset(1), asset(2, { ...LAND, bgLendingDepositTotal: "0", bgMortgageDebtAmount: "0", bgPriorGifts: [] })])],
    ["일반 양도", form([asset(1, { transferType: "" as never, bgPriorGifts: PRIORS })])],
  ];
  it("일반건물 — 채무가 양도시 기준시가보다 크고 증여일 기준시가보다 작으면 증여분이 있다", () => {
    expect(bgDebtCoversGift(form([asset(1, { ...GB, bgMortgageDebtAmount: "570000000", bgMortgageSetAmount: "500000000" })]))).toBe(false);
  });

  it.each(cases)("%s", (_n, f) => {
    expect(bgDebtCoversGift(f)).toBe(false);
    expect(withoutUnusedBgPriorGifts(f)).toBe(f);
    if (f.assets[0].transferType === "burdened_gift") expect(priorIssues(f)[0]?.message ?? "").toContain("당시 산출세액");
  });
});
