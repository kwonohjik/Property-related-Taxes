/**
 * 증여·상속으로 받은 나중 부수토지의 거주요건 — 동일세대(⑫ → ⑭ → 엔진).
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md` §9.
 *
 * 화면 폼(답 「아니오」) → ④ 본문에 와이어 `landSameHousehold`를 덧붙여 route에 태운다. 화면 답이 본문에 실리는 경로는
 * `__tests__/calc/later-land-household.screen-path.test.ts`가 고정한다.
 * 「대용」 = 같은 입력의 소재지만 지정 이력이 없는 춘천으로 바꿔 「요건 없음」을 잰 값.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { sumResidenceMonthsFrom } from "@/lib/stores/calc-wizard-asset-residence";
import { judgeRegulatedArea } from "@/lib/regulated-area";
import { buildMultiBody, postMulti } from "../calc/_helpers/single-multi-route-parity";
import { A_LAND_CARRYOVER } from "../calc/_helpers/split-carryover-a-form";
import { cAsset, cForm } from "../calc/_helpers/split-carryover-c-form";
import { HOUSE, LAND, blockedFields, count, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
const CHUNCHEON = { regionCode: "5111010100", addressJibun: "강원특별자치도 춘천시 봉의동 1-1" };
const PRICE_20 = { actualSalePrice: "2000000000" };

const interval = (moveInDate: string, moveOutDate: string): J => ({
  residenceInputMode: "interval", residencePeriods: [{ moveInDate, moveOutDate }],
});

/** 건물 2015-03-15 매매 · 토지를 `landDate`에 취득 · 양도 9억 · 1주택 · 거주 0 */
const SPLIT = (landDate: string, o: J = {}): J =>
  HOUSE({
    ...MAPO, acquisitionDate: "2015-03-15", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: landDate, actualSalePrice: "900000000",
    landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", standardPricePerSqmAtTransfer: "2000000", acquisitionArea: "100",
    transferArea: "100", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000", ...o,
  });
const BY = (cause: string, o: J = {}): J => ({
  landAcquisitionCause: cause, landCauseHost: "purchase", landAcqMode: "actual", buildingAcqMode: "actual", ...o,
});
const GIFT = (date: string, o: J = {}) => SPLIT(date, BY("gift", { landGiftSameHousehold: "no", ...o }));
const INHERIT = (date: string, decedent: string, o: J = {}) =>
  SPLIT(date, BY("inheritance", { landDecedentAcquisitionDate: decedent, landDecedentSameHousehold: "no", ...o }));
const PART_CARRY = (gift: string, donor: string, o: J = {}) =>
  SPLIT(gift, BY("carryover_gift", {
    landGiftSameHousehold: "no",
    landCarryover: {
      ...A_LAND_CARRYOVER, giftRegistryDate: gift, donorAcquisitionDate: donor, donorAcquisitionPrice: "100000000",
      giftTaxCalculated: "0", giftTaxBase: "300000000",
    },
    ...o,
  }));

type Household = { cause: "gift" | "inheritance"; basisDate: string; wasRegulatedAtBasisDate?: boolean };

/** ④가 실을 와이어 값 — 그 자산 소재지의 기준일 조정 여부 + 구간 입력이면 [기준일, 양도일] 겹침 개월 */
const wire = (asset: J, h: Household) => ({
  wasRegulatedAtBasisDate: judgeRegulatedArea({ address: asset.addressJibun, regionCode: asset.regionCode || undefined }, h.basisDate).isRegulated,
  ...h,
  ...(asset.residenceInputMode === "interval" ? { residenceMonths: sumResidenceMonthsFrom(asset.residencePeriods, h.basisDate) } : {}),
});

type Orders = "single" | "first" | "second";

/** 단건 · 함께 양도 첫째 · 둘째. `h`를 주면 그 주택 자산에 동일세대 값을 싣는다. */
async function threeWays(asset: J, h?: Household) {
  const land = LAND(MAPO);
  const forms = {
    single: mkForm({ assets: [asset], n: 0 }),
    first: mkForm({ assets: [asset, land], n: 0 }),
    second: mkForm({ assets: [land, asset], n: 0 }),
  };
  const out = {} as Record<Orders, number>;
  for (const k of ["single", "first", "second"] as const) {
    expect(blockedFields(forms[k]), k).toEqual([]);
    out[k] = (
      await run(forms[k], (body) => {
        if (!h) return;
        const target = k === "second" ? body.companionAssets[0] : body;
        target.landSameHousehold = wire(asset, h);
      })
    ).tax;
  }
  return out;
}
const all = (v: number) => ({ single: v, first: v, second: v });

const gift = (basisDate: string, o: Partial<Household> = {}): Household => ({ cause: "gift", basisDate, ...o });
const inherit = (basisDate: string): Household => ({ cause: "inheritance", basisDate });

const single = async (asset: J, h?: Household) => {
  const f = mkForm({ assets: [asset], n: 0 });
  expect(blockedFields(f)).toEqual([]);
  return run(f, (body) => {
    if (h) body.landSameHousehold = wire(asset, h);
  });
};

const REJUDGED_GIFT = "증여자와 계속 같은 세대라는 입력";
const EXEMPT_INHERITANCE = "상속개시 당시 동일세대라는 입력";

describe("동일세대 증여 — 증여자가 그 토지를 취득한 날로 다시 판정한다(D1)", () => {
  it("H1-a: 증여 2019 · 증여자 2016(2017.8.3 전) → 0 · 별도세대·미전송은 6,105,000", async () => {
    expect(await threeWays(GIFT("2019-03-15"), gift("2016-03-01"))).toEqual(all(0));
    expect(await threeWays(GIFT("2019-03-15"))).toEqual(all(6_105_000));
  }, 60_000);

  it("R1: 증여자 취득일에도 조정 · 거주 0 → 그대로 과세", async () => {
    expect(await threeWays(GIFT("2021-03-15"), gift("2019-03-15"))).toEqual(all(6_600_000));
  }, 60_000);

  it.each([
    ["H3 20억", "2019-03-15", "2016-03-01", PRICE_20, 274_650_000, 166_660_000],
    ["R2", "2021-03-15", "2016-03-01", {}, 6_600_000, 0],
    ["R2 20억", "2021-03-15", "2016-03-01", PRICE_20, 283_050_000, 169_860_000],
    ["R3 증여자 취득일이 주택보다 먼저", "2021-03-15", "2010-01-04", {}, 6_600_000, 0],
  ] as const)("%s — 별도세대 %s 증여 · 증여자 %s", async (_id, date, donor, o, separate, same) => {
    expect((await single(GIFT(date, o))).tax).toBe(separate);
    expect((await single(GIFT(date, o), gift(donor))).tax).toBe(same);
  }, 60_000);

  it.each([
    ["R4", "2018-02-01", "2020-02-28", {}, 5_565_000, 0],
    ["R4 20억", "2018-02-01", "2020-02-28", PRICE_20, 218_370_000, 120_260_000],
    ["R5", "2020-03-16", "2022-03-15", {}, 5_565_000, 0],
  ] as const)("%s — 구간 %s~%s는 증여자 취득일부터 센다", async (_id, from, to, o, separate, same) => {
    const asset = GIFT("2021-03-15", { ...interval(from, to), ...o });
    expect((await single(asset)).tax).toBe(separate);
    expect((await single(asset, gift("2018-01-05"))).tax).toBe(same);
  }, 60_000);

  it("R7: 직접 12개월은 다시 판정해도 24 미만", async () => {
    const asset = GIFT("2021-03-15", { residenceInputMode: "direct", residencePeriodMonthsAsset: "12" });
    expect((await single(asset, gift("2018-01-05"))).tax).toBe(6_600_000);
  }, 60_000);

  it("구간 입력 = 직접 입력(같은 사실 — 전부 증여 뒤 36개월)", async () => {
    const h = gift("2018-01-05");
    const byInterval = (await single(GIFT("2019-03-15", interval("2019-04-01", "2022-04-01")), h)).tax;
    const byDirect = (await single(GIFT("2019-03-15", { residencePeriodMonthsAsset: "36" }), h)).tax;
    expect(byInterval).toBe(byDirect);
  }, 60_000);

  it("고지 — 요건을 거둔 결과는 확인 필요, 다시 판정해도 과세면 사유에 증여자 취득일부터의 개월", async () => {
    const relieved = await single(GIFT("2019-03-15"), gift("2016-03-01"));
    expect(count(relieved.warnings, REJUDGED_GIFT)).toBe(1);
    expect(count(relieved.warnings, "국유지 불하 회신")).toBe(0);

    const asset = GIFT("2021-03-15", interval("2020-03-16", "2021-03-15"));
    const taxed = await single(asset, gift("2019-03-15"));
    const reason = JSON.stringify(taxed.result.steps);
    expect(reason).toContain("증여자 취득일부터");
    expect(reason).toContain("거주 12개월");
    expect(count(taxed.warnings, "증여자가 그 토지를 취득한 날부터 셌습니다")).toBe(1);
  }, 60_000);

  it("법정동코드 없이 — 기준일 조정 여부는 와이어 값을 읽는다", async () => {
    const asset = GIFT("2021-03-15", { regionCode: "" });
    expect((await single(asset, gift("2019-03-15", { wasRegulatedAtBasisDate: true }))).tax).toBe(6_600_000);
    expect((await single(asset, gift("2019-03-15", { wasRegulatedAtBasisDate: false }))).tax).toBe(0);
    // 코드도 값도 없으면 지정 여부를 모른다 — 완화하지 않는다
    expect((await single(asset, gift("2019-03-15", { wasRegulatedAtBasisDate: undefined }))).tax).toBe(6_600_000);
  }, 60_000);
});

describe("동일세대 상속 — 요건 없음 + 확인 필요(D1)", () => {
  it("H2 단건·첫째·둘째", async () => {
    const asset = INHERIT("2019-03-15", "2005-01-04");
    expect(await threeWays(asset, inherit("2005-01-04"))).toEqual(all(0));
    expect(await threeWays(asset)).toEqual(all(6_105_000));
  }, 60_000);

  it("I1: 피상속인 취득일에도 조정 · 거주 0 → 0(요건 없음)", async () => {
    const asset = INHERIT("2021-03-15", "2019-03-15");
    expect((await single(asset)).tax).toBe(6_600_000);
    const r = await single(asset, inherit("2019-03-15"));
    expect(r.tax).toBe(0);
    expect(count(r.warnings, EXEMPT_INHERITANCE)).toBe(1);
  }, 60_000);

  it("H2 20억 · I4 구간", async () => {
    const big = INHERIT("2019-03-15", "2005-01-04", PRICE_20);
    expect((await single(big)).tax).toBe(274_650_000);
    expect((await single(big, inherit("2005-01-04"))).tax).toBe(166_660_000);
    const i4 = INHERIT("2021-03-15", "2018-01-05", interval("2018-02-01", "2020-02-28"));
    expect((await single(i4)).tax).toBe(5_565_000);
    expect((await single(i4, inherit("2018-01-05"))).tax).toBe(0);
  }, 60_000);
});

describe("토지 파트 이월과세 — 별도세대는 증여일, 동일세대는 「둘 다」", () => {
  it.each([
    ["P1", "2019-03-15", "2005-03-15", {}, 6_105_000, 0],
    ["P1 20억", "2019-03-15", "2005-03-15", PRICE_20, 274_650_000, 166_660_000],
    ["P2", "2021-03-15", "2019-03-15", {}, 6_600_000, 6_600_000],
    ["P3 20억", "2021-03-15", "2016-03-01", PRICE_20, 283_050_000, 169_860_000],
    ["P4 증여일 해제", "2023-03-15", "2019-03-15", {}, 0, 0],
  ] as const)("%s — 증여 %s · 증여자 %s", async (_id, date, donor, o, separate, same) => {
    expect((await single(PART_CARRY(date, donor, o))).tax).toBe(separate);
    expect((await single(PART_CARRY(date, donor, o), gift(donor))).tax).toBe(same);
  }, 60_000);
});

describe("부수토지 카드(F-13)", () => {
  const house = (o: J = {}) => HOUSE({ ...MAPO, acquisitionDate: "2015-03-15", actualSalePrice: "600000000", buildingFootprintArea: "100", ...o });
  const card = (o: J) => LAND({ ...MAPO, landNature: "appurtenant", actualSalePrice: "300000000", ...o });
  const giftCard = (donor: string) =>
    card({ acquisitionCause: "gift", acquisitionDate: "2021-03-15", donorAcquisitionDate: donor, useEstimatedAcquisition: false, fixedAcquisitionPrice: "250000000", landGiftSameHousehold: "no" });
  const inheritCard = card({
    acquisitionCause: "inheritance", acquisitionDate: "2019-03-15", inheritanceStartDate: "2019-03-15", decedentAcquisitionDate: "2005-01-04",
    inheritanceAssetKind: "land", publishedValueAtInheritance: "250000000", useEstimatedAcquisition: false, fixedAcquisitionPrice: "250000000",
    landDecedentSameHousehold: "no",
  });
  const carryCard = (gift: string, donor: string) =>
    card({
      acquisitionCause: "carryover_gift", acquisitionDate: "", useEstimatedAcquisition: false, fixedAcquisitionPrice: "", landGiftSameHousehold: "no",
      carryover: {
        ...CARRYOVER_DEFAULTS, giftRegistryDate: gift, donorAcquisitionDate: donor, donorAcquisitionPrice: "100000000", useEstimatedAcquisition: false,
        giftDateValuation: "250000000", giftTaxAmount: "0", donorRelation: "lineal", donorSameHousehold: "no",
      },
    });
  const both = async (c: J, h?: Household) => {
    const f = mkForm({ assets: [house(), c], n: 0 });
    expect(blockedFields(f)).toEqual([]);
    return run(f, (body) => {
      if (h) body.companionAssets[0].landSameHousehold = wire({ ...MAPO }, h);
    });
  };

  it("C1 증여 2021 · 증여자 2016 → 예 0 · C1-b 증여자 2019 → 그대로", async () => {
    expect((await both(giftCard("2016-03-01"))).tax).toBe(5_115_000);
    expect((await both(giftCard("2016-03-01"), gift("2016-03-01"))).tax).toBe(0);
    expect((await both(giftCard("2019-03-15"), gift("2019-03-15"))).tax).toBe(5_115_000);
  }, 60_000);

  it("C2 이월과세 — 증여일 해제면 별도세대도 요건 없음 · 증여일 조정이면 「둘 다」", async () => {
    expect((await both(carryCard("2023-03-15", "2019-03-15"))).tax).toBe(0);
    const separate = (await both(carryCard("2021-03-15", "2016-03-01"))).tax;
    expect(separate).toBeGreaterThan(0);
    expect((await both(carryCard("2021-03-15", "2016-03-01"), gift("2016-03-01"))).tax).toBe(0);
    const kept = (await both(carryCard("2021-03-15", "2019-03-15"))).tax;
    expect(kept).toBeGreaterThan(0);
    expect((await both(carryCard("2021-03-15", "2019-03-15"), gift("2019-03-15"))).tax).toBe(kept);
  }, 60_000);

  it("C3 상속 카드 → 예 0", async () => {
    expect((await both(inheritCard)).tax).toBe(4_815_000);
    const r = await both(inheritCard, inherit("2005-01-04"));
    expect(r.tax).toBe(0);
    expect(count(r.warnings, EXEMPT_INHERITANCE)).toBe(1);
  }, 60_000);
});

describe("통째 이월과세 — 증여자의 토지·건물 취득일이 다름(C)", () => {
  /** 20억(토지 13억 · 건물 7억) · 증여자 건물 2016-03-01 · 1주택 · 거주 0 */
  const whole = (giftDate: string, donorLand: string, household: "yes" | "no", location = MAPO) => {
    const asset = cAsset({
      ...location, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0",
      carryover: {
        ...CARRYOVER_DEFAULTS, giftRegistryDate: giftDate, donorAcquisitionDate: "2016-03-01", donorAcquisitionPrice: "50,000,000",
        giftTaxCalculated: "30,000,000", giftTaxBase: "900,000,000", donorRelation: "lineal", donorSameHousehold: household,
        ...(household === "yes" ? { donorHouseholdHoldingStartDate: "2016-03-01", donorPriorHouseholdResidenceMonths: "0" } : {}),
      },
      landCarryover: { ...CARRYOVER_DEFAULTS, donorAcquisitionDate: donorLand, donorAcquisitionPrice: "50,000,000" },
      actualSalePrice: "2,000,000,000", landTransferPrice: "1,300,000,000", buildingTransferPrice: "700,000,000",
      landStandardPriceAtTransfer: "1,300,000,000", buildingStandardPriceAtTransfer: "700,000,000",
    });
    return cForm({ transferDate: "2026-06-10", filingDate: "", isOneHousehold: true, householdHousingCount: "1", contractTotalPrice: "2000000000" }, asset);
  };
  /** `strip`: ④가 싣는 동일세대 사실을 뺀 값(요건을 거두지 않은 판정) */
  const tax = async (f: ReturnType<typeof whole>, strip = false) => {
    expect(blockedFields(f)).toEqual([]);
    return (await run(f, (body) => {
      if (strip) delete body.landSameHousehold;
    })).tax;
  };

  it("C-1 증여일 해제 · 예 → 「아니오」와 같은 값", async () => {
    expect(await tax(whole("2023-03-15", "2019-03-15", "no"))).toBe(226_857_360);
    expect(await tax(whole("2023-03-15", "2019-03-15", "yes"))).toBe(226_857_360);
  }, 60_000);

  const GANGNAM = { regionCode: "1168010600", addressJibun: "서울특별시 강남구 역삼동 1-1" };

  it.each([
    ["증여자 토지 2019(지정 중) — 둘 다 지정이라 과세 유지", "2019-03-15", 504_021_000, 504_021_000],
    ["증여자 토지 2017-01(비지정) — 거둔다", "2017-01-05", 471_747_000, 218_511_120],
    ["증여자 토지 = 건물 2016 — 주택 판정을 따른다", "2016-03-01", 471_747_000, 214_808_400],
  ] as const)("강남 증여 2023(지정 중 · 10년 이내) %s", async (_id, donorLand, before, after) => {
    const f = whole("2023-03-15", donorLand, "yes", GANGNAM);
    expect(await tax(f, true)).toBe(before);
    expect(await tax(f)).toBe(after);
  }, 60_000);

  it("C-2 증여 2021(5년 경과) · C-3 증여자 토지 2016 — 불변", async () => {
    expect(await tax(whole("2021-03-15", "2019-03-15", "yes"))).toBe(131_460_000);
    expect(await tax(whole("2021-03-15", "2019-03-15", "no"))).toBe(378_810_000);
    expect(await tax(whole("2023-03-15", "2016-03-01", "yes"))).toBe(214_808_400);
  }, 60_000);
});

describe("다건 — ⑫·⑭가 값을 옮긴다", () => {
  it("R2: 다건 1건 = 단건", async () => {
    const f = mkForm({ assets: [GIFT("2021-03-15")], n: 0 });
    const body = (await buildMultiBody([f])) as J;
    const before = await postMulti(body);
    body.properties[0].landSameHousehold = wire({ ...MAPO }, gift("2016-03-01"));
    const after = await postMulti(body);
    expect([before.status, after.status]).toEqual([200, 200]);
    expect((before.props[0] as J).calculatedTax ?? before.totalTax).not.toBe((after.props[0] as J).calculatedTax ?? after.totalTax);
    expect(after.totalTax).toBe(0);
  }, 60_000);

  it("다건도 원인이 다른 답은 400", async () => {
    const body = (await buildMultiBody([mkForm({ assets: [GIFT("2021-03-15")], n: 0 })])) as J;
    body.properties[0].landSameHousehold = { cause: "inheritance", basisDate: "2016-03-01" };
    expect((await postMulti(body)).status).toBe(400);
  }, 60_000);
});

describe("⑫ — 받을 수 없는 조합", () => {
  const post = async (asset: J, h: unknown, companion = false) => {
    const f = mkForm({ assets: companion ? [LAND(MAPO), asset] : [asset], n: 0 });
    const { buildTransferTaxRequestBody } = await import("@/lib/calc/transfer-tax-api");
    const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f))) as J;
    (companion ? body.companionAssets[0] : body).landSameHousehold = h;
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
    }));
    return { status: res.status, fields: Object.keys(((await res.json()) as J).error?.fieldErrors ?? {}) };
  };

  it.each([
    ["매매 토지에 증여 답", SPLIT("2019-03-15"), { cause: "gift", basisDate: "2016-03-01" }],
    ["증여 토지에 상속 답", GIFT("2019-03-15"), { cause: "inheritance", basisDate: "2016-03-01" }],
    ["상속 토지에 증여 답", INHERIT("2019-03-15", "2005-01-04"), { cause: "gift", basisDate: "2016-03-01" }],
    ["기준일이 토지 취득일 이후", GIFT("2019-03-15"), { cause: "gift", basisDate: "2019-03-15" }],
  ] as const)("%s → 400 (주 자산·함께 양도)", async (_id, asset, h) => {
    expect(await post(asset, h)).toEqual({ status: 400, fields: ["landSameHousehold"] });
    expect(await post(asset, h, true)).toEqual({ status: 400, fields: ["companionAssets.0.landSameHousehold"] });
  }, 60_000);
});

describe("가드 — 요건이 없던 시료는 동일세대 값이 있어도 없어도 같다", () => {
  it("G4 보유 2년 미만(G-3) · G6 증여일 해제", async () => {
    for (const [date, tax] of [["2025-01-10", 34_500_000], ["2023-03-15", 0]] as const) {
      expect((await single(GIFT(date))).tax).toBe(tax);
      expect((await single(GIFT(date), gift("2016-03-01"))).tax).toBe(tax);
    }
  }, 60_000);

  it("춘천(지정 이력 없음)", async () => {
    const asset = GIFT("2021-03-15", CHUNCHEON);
    expect((await single(asset, gift("2016-03-01"))).tax).toBe((await single(asset)).tax);
  }, 60_000);
});
