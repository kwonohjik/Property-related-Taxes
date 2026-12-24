/**
 * anchor(폼 → ④ → ⑫ → Route) — 겸용주택 상속·증여의 비교 구간 표시(`mixedUse.sec163_9Compare`)를 취득일·취득원인과 대조한다.
 * 계획서 `docs/00-pm/sec164-8-remaining-limits-fix.plan.md` §5 (사용자 결정 Q-4 (a) — 어긋나면 400, 서버가 고쳐 계산하지 않는다).
 *
 * 종전: 서버로 직접 보낸 요청은 표시가 취득일과 달라도 200이었다(예: 2005-04-09 상속에서 상가분 표시가 빠지면 274,804,737 → 286,410,000).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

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
import { captureBody } from "./_helpers/redev-one-house-route";
import { postTransfer } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const INHERIT = { acquisitionCause: "inheritance", inheritanceStartDate: "2005-04-09", decedentAcquisitionDate: "1990-01-01" };
const asset = (over: Loose = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionDate: "2005-04-09", isMixedUseHouse: true, ...INHERIT,
    addressJibun: "서울특별시 용산구 보광동 1", actualSalePrice: "1500000000",
    residentialFloorArea: "100", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
    mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
    mixedTransferHousingBuildingStdPrice: "100000000", mixedAcqLandPricePerSqm: "1400000", mixedAcqCommercialBuildingPrice: "50000000",
    mixedIsMetropolitanArea: true, mixedBuildingUnit: "dong", mixedCommercialBaseArea: "99999",
    useEstimatedAcquisition: false, usePreHousingDisclosure: true, phdHousingType: "individual",
    phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "200000000",
    phdLandPricePerSqmAtAcq: "1400000", phdLandPricePerSqmAtFirst: "1400000",
    phdBuildingStdPriceAtAcq: "40000000", phdBuildingStdPriceAtFirst: "40000000", phdBuildingStdPriceAtTransfer: "100000000",
    ...over,
  }) as unknown as AssetForm;
const form = (assets: AssetForm[], over: Loose = {}): TransferFormData =>
  ({
    ...createDefaultTransferFormData(), assets, transferDate: "2024-03-01", filingDate: "2024-05-31", contractTotalPrice: "1500000000",
    isOneHousehold: false, householdHousingCount: "2", householdNoPresaleRightsConfirmed: true, ...over,
  }) as unknown as TransferFormData;


const find = (o: unknown, k: string): any => { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!o || typeof o !== "object") return undefined;
  if (k in o) return (o as Loose)[k];
  for (const v of Object.values(o)) {
    const x = find(v, k);
    if (x !== undefined) return x;
  }
  return undefined;
};
/** 화면이 만든 요청을 고쳐 보낸다(`patch` 없으면 화면 그대로). */
async function send(f: TransferFormData, patch?: (b: Loose) => void) {
  const body = (await captureBody(f)) as Loose;
  patch?.(body);
  const r = await postTransfer(body as never);
  const text = JSON.stringify(r.json);
  return { body, status: r.status as number, text, era: text.includes("비교 구간 표시(sec163_9Compare)"), tax: find(r.json, "determinedTax") as number | undefined, json: r.json as Loose };
}
const one = (over: Loose, patch?: (b: Loose) => void) => send(form([asset(over)]), patch);
const set = (cmp: Loose | undefined) => (b: Loose) => {
  if (cmp) b.mixedUse.sec163_9Compare = cmp;
  else delete b.mixedUse.sec163_9Compare;
};
/** 두 시점 합계가 다르다 — 준용 가액 차단과 무관한 시료 */
const D = { phdBuildingStdPriceAtFirst: "50000000", mixedHousingInheritedValueOverride: "150000000", mixedCommercialInheritedValueOverride: "250000000" };
const on = (date: string, over: Loose = {}): Loose => ({ ...D, acquisitionDate: date, inheritanceStartDate: date, decedentAcquisitionDate: "1970-01-01", ...over });
const AFTER = { usePreHousingDisclosure: false, mixedAcqHousingPrice: "180000000", mixedAcqHousingBuildingStdPrice: "40000000" };
const PURCHASE = { acquisitionCause: "purchase", useEstimatedAcquisition: true, inheritanceStartDate: "", decedentAcquisitionDate: "" };
const clause = { era: "clause", cause: "inheritance" };
const outside = { ...clause, commercialOutsideClause: true };

describe("EC-1 화면이 만든 요청은 거부되지 않고 금액이 그대로다", () => {
  it.each([
    ["1980 상속", on("1980-06-01"), { era: "pre_deemed", cause: "inheritance" }, 261_206_464],
    ["1984-12-31 상속", on("1984-12-31"), { era: "pre_deemed", cause: "inheritance" }, 261_206_464],
    ["1985-01-01 상속", on("1985-01-01"), clause, 286_410_000],
    ["2000-12-31 상속", on("2000-12-31"), clause, 286_410_000],
    ["2001-01-01 상속", on("2001-01-01"), outside, 274_804_737],
    ["2005-04-29 상속", on("2005-04-29"), outside, 274_804_737],
    ["2005-04-30 상속", on("2005-04-30", AFTER), undefined, 286_410_000],
    ["2010 상속", on("2010-06-01", AFTER), undefined, 304_890_000],
    ["2000 증여", on("2000-06-01", { acquisitionCause: "gift", inheritanceStartDate: "", decedentAcquisitionDate: "", donorAcquisitionDate: "1990-01-01" }), { era: "clause", cause: "gift" }, 292_444_737],
    ["2000 매매", on("2000-06-01", PURCHASE), undefined, 261_206_464],
  ] as const)("%s", async (_n, over, cmp, tax) => {
    const r = await one(over as Loose);
    expect(r.body.mixedUse.sec163_9Compare).toEqual(cmp);
    expect([r.status, r.tax], r.text.slice(0, 300)).toEqual([200, tax]);
  });
});

describe("EC-2 표시가 취득일·취득원인과 다르면 400", () => {
  it.each([
    ["2010 상속 + clause", on("2010-06-01", AFTER), clause],
    ["2005-06-01 상속(§164⑦ 환산) + clause", on("2005-06-01", { phdFirstDisclosureDate: "2006-04-28" }), outside],
    ["매매 + clause · 상속", on("2000-06-01", PURCHASE), clause],
    ["2000 상속 + 원인 증여", on("2000-06-01"), { era: "clause", cause: "gift" }],
    ["2005-04-09 상속 + 상가분 단서 밖 표시 누락", on("2005-04-09"), clause],
    ["2000 상속 + 상가분 단서 밖 표시", on("2000-06-01"), outside],
    ["2000 상속 + 표시 없음", on("2000-06-01"), undefined],
    ["2000 상속 + pre_deemed", on("2000-06-01"), { era: "pre_deemed", cause: "inheritance" }],
    ["1980 상속 + clause", on("1980-06-01"), clause],
    ["1980 상속 + 표시 없음", on("1980-06-01"), undefined],
  ] as const)("%s", async (_n, over, cmp) => {
    const r = await one(over as Loose, set(cmp as Loose | undefined));
    expect([r.status, r.era], r.text.slice(0, 300)).toEqual([400, true]);
  });

  it("commercialOutsideClause: false는 표시 없음과 같다", async () => {
    expect((await one(on("2000-06-01"), set({ ...clause, commercialOutsideClause: false }))).status).toBe(200);
  });
});

describe("EC-3 부담부증여", () => {
  const bg = (over: Loose = {}) => on("2000-06-01", {
    transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1500000000", bgMortgageDebtAmount: "600000000",
    bgLendingDepositTotal: "0", bgDonorRelation: "lineal_descendant", bgHousingAppraisalDeclared: "none", bgMortgageAttribution: "unallocated", bgAcquisitionMethod: "", ...over,
  });
  it("시가 — 화면 요청은 통과하고, 어긋난 표시는 400", async () => {
    const r = await one(bg());
    expect(r.body.mixedUse.sec163_9Compare).toEqual(clause);
    expect(r.status, r.text.slice(0, 300)).toBe(200);
    const bad = await one(bg(), set(outside));
    expect([bad.status, bad.era]).toEqual([400, true]);
  });
  it("시가 · 표시 없음 — 이 대조가 아니라 엔진 leaf(MB-18)가 막는다", async () => {
    const r = await one(bg(), set(undefined));
    expect([r.status, r.era], r.text.slice(0, 300)).toEqual([400, false]);
  });
  it("기준시가 평가 — 표시가 없는 것이 정상이라 거부하지 않는다", async () => {
    const r = await one({ ...bg({ bgValuationMode: "sangjeungbeop_standard" }), acquisitionDate: "1980-06-01", inheritanceStartDate: "1980-06-01" });
    expect(r.body.mixedUse.sec163_9Compare).toBeUndefined();
    expect([r.status, r.tax], r.text.slice(0, 300)).toEqual([200, 86_725_900]);
  });
});

describe("EC-4 두 번째 겸용 자산 — 함께 양도 · 지분 분할", () => {
  const two = (over: Loose) => [asset({ ...on("2000-06-01"), assetId: "a1", ...over }), asset({ ...on("2000-06-01"), assetId: "a2", ...over })];
  const patchSecond = (b: Loose) => { b.companionAssets[0].mixedUse.sec163_9Compare = outside; };
  it.each([
    ["함께 양도", form(two({ actualSalePrice: "750000000" }), { bundledSaleMode: "actual" })],
    ["지분 분할 50:50", form(two({ ownershipNumerator: "50", ownershipDenominator: "100" }), { assetSplitMode: "fractional" })],
  ])("%s — 화면 요청은 거부되지 않고, 두 번째 자산 표시만 어긋나면 400", async (_n, f) => {
    const r = await send(f);
    expect(r.body.companionAssets[0].mixedUse.sec163_9Compare).toEqual(clause);
    expect(r.status, r.text.slice(0, 400)).toBe(200);
    const bad = await send(f, patchSecond);
    expect([bad.status, bad.era]).toEqual([400, true]);
    expect(bad.text).toContain("companionAssets");
  });
});
