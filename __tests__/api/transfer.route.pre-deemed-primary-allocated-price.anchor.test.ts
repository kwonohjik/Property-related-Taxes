/**
 * 의제취득일(1985.1.1.) 전 상속·증여 자산이 일괄양도의 **첫 자산(주 자산)**일 때 — ③(환산, 영 §176조의2④)의 양도가액.
 * 계획서 docs/00-pm/building-std-pre-deemed-key.plan.md §1.6 · §4.3 PR-A · 사용자 결정 Q-5 a(2026-12-24).
 *
 * ③의 양도가액은 「양도당시의 실지거래가액」이고, 일괄양도에서는 영 §166⑥으로 안분한 그 자산의 양도가액이다.
 * 컴패니언은 `bundled-split-helpers.ts`가 안분 양도가액을 넘겼지만, 주 자산은 `engine-input.ts`가 계약 총액으로 만든
 * `inheritedAcquisition.transferPrice`가 그대로 남아 엔진이 계약 총액으로 ③을 계산해 3자 max를 골랐다.
 * ⇒ 같은 사실을 첫 자산에 두느냐 두 번째 자산에 두느냐로 결정세액이 654,150원 달랐다(수정 전 244,539,150 vs 243,885,000).
 *
 * 화면 경로 그대로 — 폼 → ⑧(`collectStepIssues`) → ④(`captureBody`) → ⑫~⑭(route POST). 세율 mock.
 * 시료 S: 건물 상속 1980 · ① 평가액 5천만 · ③ 분자(의제취득일 기준시가) 3천만 · 양도시 기준시가 3.4억
 *        + 토지 매수 2020 · 취득가액 1억 · 기준시가 3억 · 계약 총액 10억 · 양도일 2026-02-16.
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
import { allIssues } from "../calc/_helpers/redev-one-house-route";
import { captureBody } from "../calc/_helpers/redev-one-house-route";
import { postTransfer } from "../calc/_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const BLD: Loose = {
  addressJibun: "서울 강남구 테스트동 1-1", assetKind: "building", acquisitionCause: "inheritance", acquisitionDate: "1980-01-01",
  inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01", publishedValueAtInheritance: "50000000", inheritanceValuationMethod: "supplementary",
  standardPriceAtAcq: "30000000", standardPriceAtTransfer: "340000000", acquisitionArea: "100", transferArea: "100",
};
/** 같은 사실의 토지(의제취득일 전 상속) — 자산 종류와 무관한 결함인지 본다. */
const PD_LAND: Loose = { ...BLD, addressJibun: "서울 강남구 테스트동 3-1", assetKind: "land", landNature: "standalone" };
/**
 * 상가 상속 1983 · §164⑥ 8칸(`commercialInheritanceValuation` — 취득당시 기준시가 509,090,909 자동) — V-9: 첫 자산에 실리는
 * 다른 §163⑨ 키도 ③ 양도가액을 따로 싣지 않고 `inheritedAcquisition.transferPrice` 한 길로 간다(`route-inherited-acquisition.ts`).
 * ① 7억은 ③(안분 기준 565,656,565)과 ③(계약 총액 기준 848,484,848) 사이라 수정 전 첫 자산만 ③을 골랐다.
 */
const CB: Loose = {
  addressJibun: "서울 강남구 테스트동 4-1", assetKind: "commercial_building", acquisitionCause: "inheritance", acquisitionDate: "1983-07-26",
  inheritanceStartDate: "1983-07-26", decedentAcquisitionDate: "1970-01-01", transferType: "regular", standardPriceAtTransfer: "600000000",
  standardPriceAtAcq: "200000000", publishedValueAtInheritance: "700000000",
  // 양도시 기준시가 600M = 호별고시가 7,500,000 × 80㎡(V-9 PR-B — 총액만 있으면 ⑧이 막는다) · 최초 고시 다목 700M = 8,750,000 × 80㎡(종전 10,000,000 × 70㎡와 같은 값)
  cbExclusiveArea: "50", cbSharedArea: "30", cbUnitPriceAtTransfer: "7500000", cbLandArea: "100", cbUnitPriceAtFirstOrAcq: "8750000", cbLandPricePerSqmAtAcq: "500000",
  cbLandPricePerSqmAtFirst: "700000", cbBuildingStdPriceAtAcq: "30000000", cbBuildingStdPriceAtFirst: "40000000", cbAcqBuildingStdBy164_5: true,
};
const LAND: Loose = {
  addressJibun: "서울 강남구 테스트동 2-1", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2020-06-01", transferType: "regular",
  fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100", landNature: "standalone", standardPriceAtTransfer: "300000000",
};

function form(assets: Loose[], over: Loose = {}): TransferFormData {
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, contractTotalPrice: "1000000000",
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a } as AssetForm)),
  }, over)) as TransferFormData;
}

/** 의제취득일 전 자산(`preDeemedBreakdown`이 있는 항목)과 결정세액 */
async function run(assets: Loose[], over: Loose = {}) {
  const f = form(assets, over);
  const body = (await captureBody(f)) as Loose;
  const r = await postTransfer(body);
  const d = (r.json?.data ?? {}) as Loose;
  const props = (d.aggregated?.properties ?? []) as Loose[];
  const bd = (p: Loose) => p.inheritedAcquisitionDetail?.preDeemedBreakdown as Loose | undefined;
  const pd = props.find((p) => bd(p)) ?? ((d.result ?? {}) as Loose);
  return {
    fe8: allIssues(f).map((i) => i.field), status: r.status, err: r.json?.error,
    tax: (d.aggregated?.determinedTax ?? d.result?.determinedTax) as number | undefined,
    transferPrice: pd.transferPrice as number | undefined, acq: pd.acquisitionPrice as number | undefined,
    breakdown: bd(pd),
  };
}

describe("PR-A — 의제취득일 전 상속 첫 자산 ③ = 안분 양도가액 기준", () => {
  it("A1 건물 상속 1980 · 첫 자산 — 결정세액 = 두 번째 자산 자리 값 243,885,000(수정 전 244,539,150)", async () => {
    const first = await run([BLD, LAND]);
    const second = await run([LAND, BLD]);
    expect([first.fe8, first.status, first.err]).toEqual([[], 200, undefined]);
    expect([second.fe8, second.status, second.err]).toEqual([[], 200, undefined]);
    expect(second.tax).toBe(243_885_000);
    expect(first.tax).toBe(243_885_000);
  });

  it("A2 첫 자산 echo — ③ = 안분 양도가액 531,250,000 × 3천만 ÷ 3.4억 = 46,875,000 · ① 채택 · 취득가액 5천만(수정 전 ③ 88,235,294 채택 · 취득가액 46,875,000)", async () => {
    const r = await run([BLD, LAND]);
    expect(r.transferPrice).toBe(531_250_000);
    expect(r.breakdown).toMatchObject({ reportedAmount: 50_000_000, convertedAmount: 46_875_000, selectedMethod: "reported", convertedDenominator: 340_000_000 });
    expect(r.acq).toBe(50_000_000);
  });

  it("A3 토지 의제취득일 전 상속 · 첫 자산 — 두 번째 자산 자리와 같은 값(수정 전 244,539,150 vs 243,885,000)", async () => {
    const first = await run([PD_LAND, LAND]);
    const second = await run([LAND, PD_LAND]);
    expect([first.fe8, first.status, first.err]).toEqual([[], 200, undefined]);
    expect([second.fe8, second.status]).toEqual([[], 200]);
    expect(second.tax).toBe(243_885_000);
    expect(first.tax).toBe(second.tax);
    expect(first.breakdown?.convertedAmount).toBe(46_875_000);
  });

  it("A4 구분 기재(actual) 모드 · 첫 자산 — 그 자산의 양도가액으로 ③(수정 전 계약 총액 10억 기준)", async () => {
    const actual = { bundledSaleMode: "actual" };
    const first = await run([{ ...BLD, actualSalePrice: "531250000" }, { ...LAND, actualSalePrice: "468750000" }], actual);
    const second = await run([{ ...LAND, actualSalePrice: "468750000" }, { ...BLD, actualSalePrice: "531250000" }], actual);
    expect([first.fe8, first.status, first.err]).toEqual([[], 200, undefined]);
    expect([second.fe8, second.status]).toEqual([[], 200]);
    expect(second.tax).toBe(243_885_000);
    expect(first.tax).toBe(second.tax);
    expect(first.breakdown).toMatchObject({ convertedAmount: 46_875_000, selectedMethod: "reported" });
  });

  it("A5 계약 20억 — ③이 두 기준 모두 이김 · 첫 자산 = 두 번째 자산 = 576,995,250(회귀) · 두 자리 모두 ③ 93,750,000", async () => {
    const over = { contractTotalPrice: "2000000000" };
    const first = await run([BLD, LAND], over);
    const second = await run([LAND, BLD], over);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect([first.tax, second.tax]).toEqual([576_995_250, 576_995_250]);
    // 안분 양도가액 1,062,500,000 × 3천만 ÷ 3.4억 = 93,750,000 — 컴패니언 자리도 이 값이어야 한다(이중 축소 회귀)
    for (const r of [first, second]) expect(r.breakdown).toMatchObject({ convertedAmount: 93_750_000, selectedMethod: "converted" });
  });

  it("A6 단건 — 양도가액이 곧 그 자산 값 · 결정세액 230,804,223 · ③ 88,235,294(회귀 · 계획서 §1.5)", async () => {
    const r = await run([{ ...BLD, actualSalePrice: "1000000000" }]);
    expect([r.fe8, r.status, r.err]).toEqual([[], 200, undefined]);
    expect(r.tax).toBe(230_804_223);
    expect(r.breakdown).toMatchObject({ convertedAmount: 88_235_294, selectedMethod: "converted" });
  });

  it("A7 상가 상속 1983 · §164⑥ 8칸 · 첫 자산 — 결정세액 46,243,333 = 두 번째 자산 자리(수정 전 81,716,141) · ③ = 안분 기준 565,656,565(V-9)", async () => {
    const first = await run([CB, LAND]);
    const second = await run([LAND, CB]);
    expect([first.fe8, first.status, first.err]).toEqual([[], 200, undefined]);
    expect([second.fe8, second.status]).toEqual([[], 200]);
    // 수정 전 첫 자산 81,716,141(③ 848,484,848 채택) vs 두 번째 자산 46,243,333
    expect([first.tax, second.tax]).toEqual([46_243_333, 46_243_333]);
    for (const r of [first, second]) {
      expect(r.transferPrice).toBe(666_666_667);
      expect(r.breakdown).toMatchObject({ reportedAmount: 700_000_000, convertedAmount: 565_656_565, sec164Amount: 509_090_909, selectedMethod: "reported" });
    }
  });
});
