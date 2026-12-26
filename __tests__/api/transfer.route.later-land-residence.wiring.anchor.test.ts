/**
 * 나중에 취득한 부수토지의 거주요건 — ④ 배선(`landWasRegulatedAtAcquisition`)과 케이스 매트릭스 나머지 행.
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md` §3-4 · §4-1 · §6(T8 역방향 · T12 다건).
 *
 * 법정동코드가 없고 **주소만** 있는 요청은 ④가 싣는 판정값이 없으면 토지분 거주요건이 걸리지 않는다 — 경로마다 코드가 있는 요청과 같은 세액이어야 한다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { buildMultiBody, postMulti, runSingle } from "../calc/_helpers/single-multi-route-parity";
import { HOUSE, LAND, MIX, blockedFields, count, mkForm, run, shares, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

/** 마포 — 주소 문자열만(법정동코드 없음) */
const MAPO_ADDRESS = { regionCode: "", addressJibun: "서울특별시 마포구 아현동 1-1" };
const CHUNCHEON = { regionCode: "5111010100", addressJibun: "강원특별자치도 춘천시 봉의동 1-1" };
const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
const NOTICE = "국유지 불하 회신";
const DIRECT = "거주 시점을 알 수 없";

/** 건물 2015-03-15 · 토지 2019-03-15 별개 취득 주택 — 토지분 차익 6,000만 */
const SEP_HOUSE = (o: J = {}): J =>
  HOUSE({
    acquisitionDate: "2015-03-15", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2019-03-15", actualSalePrice: "900000000",
    landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", standardPricePerSqmAtTransfer: "2000000", acquisitionArea: "100",
    transferArea: "100", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000", ...o,
  });

/** 겸용 — 토지 취득일 `l` · 건물 취득일 `b` · 거주 0 */
const SEP_MIX = (b: string, l: string, o: J = {}): J =>
  MIX({
    hasSeperateLandAcquisitionDate: true, landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000",
    mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", acquisitionDate: b, landAcquisitionDate: l, actualSalePrice: "900000000",
    residencePeriodMonthsAsset: "0", ...o,
  });

const interval = (from: string, to: string): J => ({ residenceInputMode: "interval", residencePeriods: [{ moveInDate: from, moveOutDate: to }] });

async function threeWays(asset: J, landAddress: J = {}) {
  const single = await run(mkForm({ assets: [asset], n: 0 }));
  const first = await run(mkForm({ assets: [asset, LAND(landAddress)], n: 0 }));
  const second = await run(mkForm({ assets: [LAND(landAddress), asset], n: 0 }));
  return { single, first, second };
}
const taxes = (r: Awaited<ReturnType<typeof threeWays>>) => [r.single.tax, r.first.tax, r.second.tax];
const notices = (r: Awaited<ReturnType<typeof threeWays>>, text: string) => [r.single, r.first, r.second].map((x) => count(x.warnings, text));

describe("④ 배선 — 법정동코드 없이 주소만 입력한 자산", () => {
  it("분리취득 주택: 단건 · 함께 두 순서 6,105,000", async () => {
    const r = await threeWays(SEP_HOUSE(MAPO_ADDRESS), MAPO_ADDRESS);
    expect(r.single.body.landWasRegulatedAtAcquisition).toBe(true);
    expect(r.second.body.companionAssets[0].landWasRegulatedAtAcquisition).toBe(true);
    expect(taxes(r)).toEqual([6_105_000, 6_105_000, 6_105_000]);
  }, 60_000);

  it("겸용: 단건 · 함께 두 순서 64,292,295", async () => {
    const r = await threeWays(SEP_MIX("2015-03-15", "2019-03-15", MAPO_ADDRESS), MAPO_ADDRESS);
    expect(r.single.body.landWasRegulatedAtAcquisition).toBe(true);
    expect(r.second.body.companionAssets[0].landWasRegulatedAtAcquisition).toBe(true);
    expect(taxes(r)).toEqual([64_292_295, 64_292_295, 64_292_295]);
  }, 60_000);

  it("부수토지 카드: 짝 주택의 주소(카드 주소 아님) · 카드 취득일로 판정해 44,470,000", async () => {
    const h = HOUSE({ acquisitionDate: "2015-03-15", actualSalePrice: "600000000", buildingFootprintArea: "100", ...MAPO_ADDRESS });
    const l = LAND({ landNature: "appurtenant", acquisitionDate: "2019-03-15", actualSalePrice: "300000000", ...CHUNCHEON, regionCode: "" });
    const f = mkForm({ assets: [h, l], n: 0 });
    expect(blockedFields(f)).toEqual([]);
    const r = await run(f);
    expect(r.body.companionAssets[0].landWasRegulatedAtAcquisition).toBe(true);
    expect(r.tax).toBe(44_470_000);
  }, 60_000);

  it("같은 물건 지분 분할(60/40): 주소만 입력해도 법정동코드가 있을 때와 같은 세액", async () => {
    const taxOf = async (loc: J) =>
      (await run(mkForm({ assets: shares(SEP_HOUSE(loc)), n: 0, form: { assetSplitMode: "fractional", contractTotalPrice: "900000000" } }))).tax;
    const byCode = await taxOf(MAPO);
    expect(byCode).toBeGreaterThan(0);
    expect(await taxOf(MAPO_ADDRESS)).toBe(byCode);
  }, 60_000);

  it("다건(T12): 단건과 같은 총세액", async () => {
    const form = mkForm({ assets: [SEP_HOUSE(MAPO_ADDRESS)], n: 0 });
    const single = await runSingle(form);
    const body = (await buildMultiBody([form])) as J;
    expect(body.properties[0].landWasRegulatedAtAcquisition).toBe(true);
    const multi = await postMulti(body);
    expect(multi.status).toBe(200);
    // 6,105,000 + 지방소득세 610,500
    expect([single.totalTax, multi.totalTax]).toEqual([6_715_500, 6_715_500]);
  }, 60_000);

  it("가드: 토지가 먼저이거나 같은 날이면 값을 싣지 않는다", async () => {
    for (const l of ["2010-03-15", "2015-03-15"]) {
      const r = await run(mkForm({ assets: [SEP_HOUSE({ ...MAPO_ADDRESS, landAcquisitionDate: l })], n: 0 }));
      expect(r.body.landWasRegulatedAtAcquisition, l).toBeUndefined();
    }
  }, 60_000);
});

describe("케이스 매트릭스 §4-1 — 겸용 세 경로", () => {
  it("먼저 · 주택 충족(조정 취득 · 거주 24개월) → 비과세", async () => {
    const r = await threeWays(SEP_MIX("2019-03-15", "2015-03-15", { ...MAPO, residencePeriodMonthsAsset: "24" }), MAPO);
    expect(taxes(r)).toEqual([0, 0, 0]);
  }, 60_000);

  it("같은 날 · 주택 미달(조정 취득 · 거주 0) → 주택 판정대로 과세 · 나중 토지 고지 없음", async () => {
    const r = await threeWays(SEP_MIX("2019-03-15", "2019-03-15", MAPO), MAPO);
    expect(r.single.tax).toBeGreaterThan(0);
    expect(new Set(taxes(r)).size).toBe(1);
    expect(notices(r, NOTICE)).toEqual([0, 0, 0]);
  }, 60_000);

  it("나중(보유 2년 미만) · 주택 충족 → 토지분만 과세(보유 사유 우선 · 거주 고지 없음)", async () => {
    const r = await threeWays(SEP_MIX("2019-03-15", "2025-01-10", { ...MAPO, residencePeriodMonthsAsset: "24" }), MAPO);
    expect(r.single.result.housingPart.laterLandExclusionCause).toBe("holding");
    expect(r.single.tax).toBeGreaterThan(0);
    expect(new Set(taxes(r)).size).toBe(1);
    expect(notices(r, NOTICE)).toEqual([0, 0, 0]);
  }, 60_000);

  it("나중 · 조정 · 토지 보유 중 거주 24개월 이상(구간) → 비과세 · 고지 없음", async () => {
    const r = await threeWays(SEP_MIX("2015-03-15", "2019-03-15", { ...MAPO, ...interval("2019-04-01", "2021-05-01") }), MAPO);
    expect(taxes(r)).toEqual([0, 0, 0]);
    expect(notices(r, NOTICE)).toEqual([0, 0, 0]);
    expect(notices(r, DIRECT)).toEqual([0, 0, 0]);
  }, 60_000);

  it("나중 · 비조정(춘천) · 주택 요건 없음 → 비과세", async () => {
    const r = await threeWays(SEP_MIX("2015-03-15", "2019-03-15", CHUNCHEON), CHUNCHEON);
    expect(taxes(r)).toEqual([0, 0, 0]);
  }, 60_000);
});

describe("T8 부수토지 카드 — 순서·토지 먼저", () => {
  const house = (o: J = {}) => HOUSE({ acquisitionDate: "2015-03-15", actualSalePrice: "600000000", buildingFootprintArea: "100", ...o });
  const card = (d: string, o: J = {}) => LAND({ landNature: "appurtenant", acquisitionDate: d, actualSalePrice: "300000000", ...o });
  const NO_PAIR = "짝 주택을 정하지 못해";

  /**
   * 화면은 ⑧이 「주택을 첫 자산으로」로 막는다 — 첫 자산이 토지인 요청은 API 본문으로만 온다.
   * 짝 주택을 정하려면 그 주택의 정착면적이 있어야 하는데 화면 ④는 두 번째 자산에 싣지 않아 본문에 직접 넣는다
   * (없으면 첫 자산이 일반 토지로 계산돼 이 규칙에 닿지 않는다).
   * 한계: 법정동코드 없이 **주소만** 있는 역방향 본문은 토지분 거주요건이 걸리지 않아 순서에 따라 세액이 다르다.
   */
  const reverse = (o: J = {}) =>
    run(mkForm({ assets: [card("2019-03-15", o), house(o)], n: 0 }), (body) => {
      body.companionAssets[0].buildingFootprintArea = 100;
    });
  const forward = (o: J = {}) => run(mkForm({ assets: [house(o), card("2019-03-15", o)], n: 0 }));

  it("역방향(첫 자산 토지 — API 본문 · 짝 주택 성립) = 주택 먼저 44,470,000", async () => {
    const [r, f] = [await reverse(), await forward()];
    expect(count(r.warnings, NO_PAIR)).toBe(0);
    expect(count(r.warnings, NOTICE)).toBe(1);
    expect(r.cards.map((c) => c.isExempt)).toEqual([false, true]);
    expect([r.tax, f.tax]).toEqual([44_470_000, 44_470_000]);
  }, 60_000);

  it("같은 구성 · 비조정(춘천) 대조 — 두 순서 모두 비과세", async () => {
    const [r, f] = [await reverse(CHUNCHEON), await forward(CHUNCHEON)];
    expect(count(r.warnings, NO_PAIR)).toBe(0);
    expect(r.cards.map((c) => c.isExempt)).toEqual([true, true]);
    expect([r.tax, f.tax]).toEqual([0, 0]);
  }, 60_000);

  it("토지 먼저(2005) · 주택 미달(2019 조정 · 거주 0) → 카드도 과세 · 거주 고지 없음", async () => {
    const r = await run(mkForm({ assets: [house({ acquisitionDate: "2019-03-01" }), card("2005-01-04")], n: 0 }));
    expect(r.cards.map((c) => c.isExempt)).toEqual([false, false]);
    expect(r.tax).toBe(64_990_000);
    expect(count(r.warnings, NOTICE)).toBe(0);
  }, 60_000);
});

/**
 * 파트 이월과세(토지만 · §97의2①) — A안의 토지 취득일은 증여자 취득일(G-3과 같이 시나리오 입력의 취득일을 쓴다 · 설계 §8).
 * 건물 2015-03-15(거주요건 없음) · 토지 2023-03-01 증여(증여자 2019-03-15 취득) · 강남 · 1세대1주택 · 거주 0.
 */
describe("T12 파트 이월과세 — 시나리오 토지 취득일 기준", () => {
  const BODY = {
    propertyType: "housing", useEstimatedAcquisition: false, transferPrice: 900_000_000, transferDate: "2026-06-10", acquisitionPrice: 0, expenses: 0,
    isOneHousehold: true, householdHousingCount: 1, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
    isNonBusinessLand: false, residencePeriodMonths: 0, annualBasicDeductionUsed: 0, regionCode: "1168010600",
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual",
    landTransferPrice: 500_000_000, buildingTransferPrice: 400_000_000, landStandardPriceAtTransfer: 500_000_000, buildingStandardPriceAtTransfer: 400_000_000,
    acquisitionCause: "purchase", acquisitionDate: "2015-03-15", buildingAcquisitionPrice: 200_000_000,
    landAcquisitionDate: "2023-03-01", landAcquisitionPrice: 300_000_000, landAcquisitionCause: "carryover_gift",
    carryoverGiftEvent: { giftRegistryDate: "2023-03-01", giftTaxCalculated: 20_000_000, giftTaxBase: 300_000_000, donorRelation: "lineal" },
    landCarryoverPart: { donorAcquisitionDate: "2019-03-15", donorAcquisitionPrice: 100_000_000 },
  };
  const post = async (body: J) => {
    const res = await POST(
      new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    );
    const json = (await res.json()) as J;
    expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
    return json.data.result as J;
  };

  it("토지분은 거주요건 미달로 과세 — 건물분만 비과세", async () => {
    const r = await post(BODY);
    expect(r.splitDetail.laterLandExemptCause).toBe("residence");
    expect(r.splitDetail.land.carryover.judgment).toBe("applied");
    expect(r.calculatedTax).toBe(103_780_000);
  });
});
