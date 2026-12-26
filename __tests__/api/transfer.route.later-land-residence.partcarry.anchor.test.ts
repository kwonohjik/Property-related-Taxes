/**
 * 나중 취득 부수토지 거주요건 × 이월과세 — 화면 경로(④ → ⑫⑭ → 엔진).
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md` §3-4 · §9.
 *
 * · 파트 이월과세(토지만 · 건물만): 구간 입력도 토지 보유기간과 겹친 개월만 센다(직접 입력과 같은 사실이면 같은 세액).
 * · 통째 이월과세 × 동일세대: 토지분 재판정도 「증여 전 같은 세대 거주 개월」을 센다(시점 미상 — 직접 입력 규칙 R12 + 확인 필요).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { buildMultiBody, postMulti } from "../calc/_helpers/single-multi-route-parity";
import { A_LAND_CARRYOVER } from "../calc/_helpers/split-carryover-a-form";
import { cAsset, cForm } from "../calc/_helpers/split-carryover-c-form";
import { HOUSE, blockedFields, count, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const GANGNAM = { regionCode: "1168010600", addressJibun: "서울특별시 강남구 역삼동 1-1" };
const interval = (moveInDate: string, moveOutDate: string): J => ({ residenceInputMode: "interval", residencePeriods: [{ moveInDate, moveOutDate }] });
const direct = (months: string): J => ({ residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: months });

const SPLIT_BASE = {
  ...GANGNAM, hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", actualSalePrice: "900000000", saleSplitMode: "actual",
  landTransferPrice: "600000000", buildingTransferPrice: "300000000", landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000",
  standardPricePerSqmAtTransfer: "2000000", acquisitionArea: "100", transferArea: "100",
  landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000",
};
/** 토지만 이월과세 — 건물 매매 2016-03-01 · 토지 증여 2023-03-01(증여자 2000-01-01) */
const LAND_ONLY_CARRY = (o: J): J =>
  HOUSE({
    ...SPLIT_BASE, acquisitionDate: "2016-03-01", landCauseHost: "purchase", landAcquisitionCause: "carryover_gift", landAcquisitionDate: "2023-03-01",
    landGiftSameHousehold: "no",
    landCarryover: { ...A_LAND_CARRYOVER, giftRegistryDate: "2023-03-01", donorAcquisitionDate: "2000-01-01", donorAcquisitionPrice: "100000000", giftTaxCalculated: "0", giftTaxBase: "300000000" },
    ...o,
  });
/** 건물만 이월과세 — 건물 증여 2016-03-01(증여자 2010-06-01) · 토지 매매 2021-03-01 */
const BUILDING_ONLY_CARRY = (o: J): J =>
  HOUSE({
    ...SPLIT_BASE, acquisitionCause: "carryover_gift", acquisitionDate: "", landCauseHost: "carryover_gift", landAcquisitionCause: "purchase",
    landAcquisitionDate: "2021-03-01",
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: "2016-03-01", donorAcquisitionDate: "2010-06-01", donorAcquisitionPrice: "100000000", giftTaxCalculated: "0",
      giftTaxBase: "300000000", donorRelation: "lineal", donorSameHousehold: "no", giftDateValuation: "200000000",
    },
    ...o,
  });

const single = async (asset: J, patch: (body: J) => void = () => {}) => {
  const f = mkForm({ assets: [asset], n: 0 });
  expect(blockedFields(f)).toEqual([]);
  return (await run(f, patch)).tax;
};
const multi = async (asset: J) => {
  const r = await postMulti((await buildMultiBody([mkForm({ assets: [asset], n: 0 })])) as J);
  expect(r.status).toBe(200);
  return r.totalTax;
};

/**
 * 장기보유특별공제의 거주 연수는 파트 이월과세에서 종전대로 **거주 합계**를 쓴다(토지 보유기간 겹침은 거주요건만 읽는다) —
 * 그래서 토지 취득 전에 36개월을 산 구간 입력의 세액은 「직접 36개월 + 토지 겹침 0」과 같고, 거주 합계 자체가 0인 직접 0개월과는 다르다.
 */
describe("파트 이월과세 — 거주 구간 입력에도 거주요건은 토지 보유기간 중 거주만 센다", () => {
  it.each([
    // [이름, 자산, 거주 0(직접) 세액, 토지 취득 전 36개월 구간 세액, 토지 취득 뒤 겹침이 24개월 미만인 구간]
    ["토지만 이월과세", LAND_ONLY_CARRY, 48_270_000, 27_365_000, interval("2022-05-01", "2024-01-01")],
    ["건물만 이월과세", BUILDING_ONLY_CARRY, 6_600_000, 4_485_000, interval("2020-05-01", "2022-01-01")],
  ] as const)("%s", async (_id, asset, taxed, preOnly, straddle) => {
    expect(await single(asset(direct("0")))).toBe(taxed);
    expect(await single(asset(interval("2017-01-01", "2020-01-01")))).toBe(preOnly);
    expect(await single(asset(direct("36")), (b) => { b.landHoldingResidenceMonths = 0; })).toBe(preOnly);
    expect(await single(asset(straddle))).toBe(taxed);
    expect(await single(asset(direct("10")))).toBe(taxed);
    expect(await single(asset(direct("36")))).toBe(0);
    expect(await single(asset(interval("2023-04-01", "2026-04-01")))).toBe(0);
  }, 90_000);

  it.each([
    ["토지만 이월과세", LAND_ONLY_CARRY, 53_097_000, 30_101_500],
    ["건물만 이월과세", BUILDING_ONLY_CARRY, 7_260_000, 4_933_500],
  ] as const)("다건 1건 = 단건 — %s", async (_id, asset, direct0, preOnly) => {
    expect(await multi(asset(direct("0")))).toBe(direct0);
    expect(await multi(asset(interval("2017-01-01", "2020-01-01")))).toBe(preOnly);
  }, 90_000);
});

/** 통째 이월과세(증여자 건물 2016-03-01 · 토지 `donorLand`) · 증여 2023-03-15 · 20억(토지 13억 · 건물 7억) · 동일세대 「예」 */
const whole = (prior: string, own: J, donorLand = "2019-03-15") => {
  const asset = cAsset({
    ...GANGNAM, ...own,
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: "2023-03-15", donorAcquisitionDate: "2016-03-01", donorAcquisitionPrice: "50,000,000",
      giftTaxCalculated: "30,000,000", giftTaxBase: "900,000,000", donorRelation: "lineal", donorSameHousehold: "yes",
      donorHouseholdHoldingStartDate: "2016-03-01", donorPriorHouseholdResidenceMonths: prior,
    },
    landCarryover: { ...CARRYOVER_DEFAULTS, donorAcquisitionDate: donorLand, donorAcquisitionPrice: "50,000,000" },
    actualSalePrice: "2,000,000,000", landTransferPrice: "1,300,000,000", buildingTransferPrice: "700,000,000",
    landStandardPriceAtTransfer: "1,300,000,000", buildingStandardPriceAtTransfer: "700,000,000",
  });
  return cForm({ transferDate: "2026-06-10", filingDate: "", isOneHousehold: true, householdHousingCount: "1", contractTotalPrice: "2000000000" }, asset);
};
const wholeRun = async (f: ReturnType<typeof whole>) => {
  expect(blockedFields(f)).toEqual([]);
  return run(f);
};
const UNDATED_PRIOR = "증여 전 같은 세대 거주 개월은 거주 시점을 알 수 없어";

describe("통째 이월과세 × 동일세대 — 토지분도 증여 전 같은 세대 거주를 센다", () => {
  it.each([
    // [이름, 증여 전 거주, 본인 거주, 산출세액(ㄱ 도입 전과 같다), 시점 미상 개월에 기댔는가]
    ["30개월 · 본인 0", "30", direct("0"), 183_022_800, 1],
    ["23개월 · 본인 직접 12", "23", direct("12"), 183_022_800, 1],
    ["23개월 · 본인 구간 12개월", "23", interval("2023-04-01", "2024-03-31"), 183_022_800, 1],
    // 60개월은 토지 취득 전 36개월을 빼도 24개월이 토지 보유 중이다
    ["60개월 · 본인 0", "60", direct("0"), 183_022_800, 0],
  ] as const)("%s", async (_id, prior, own, tax, undated) => {
    const r = await wholeRun(whole(prior, own));
    expect(r.tax).toBe(tax);
    expect(count(r.warnings, UNDATED_PRIOR)).toBe(undated);
  }, 60_000);

  it("토지 보유 12개월만 겹치면 과세 그대로 — 거주는 증여자 토지 취득일부터", async () => {
    expect((await wholeRun(whole("60", direct("0"), "2022-03-15"))).tax).toBe(470_235_000);
  }, 60_000);

  it("증여 전 23개월 · 본인 0 — 2년이 안 돼 토지분 과세", async () => {
    expect((await wholeRun(whole("23", direct("0")))).tax).toBe(504_021_000);
  }, 60_000);

  it("증여 전 거주 0 · 본인 36개월 — 본인 거주만으로 충족(고지 없음)", async () => {
    const r = await wholeRun(whole("0", direct("36")));
    expect(r.tax).toBe(150_186_400);
    expect(count(r.warnings, UNDATED_PRIOR)).toBe(0);
  }, 60_000);
});
