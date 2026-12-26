/**
 * 증여·상속으로 받은 나중 부수토지의 동일세대 질문 — 화면 폼 → ⑧ → ④ → ⑫⑭ → 엔진(본문을 손대지 않는다).
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md` §9.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { migrateAsset } from "@/lib/stores/calc-wizard-asset-migrate";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { buildMultiBody, postMulti } from "./_helpers/single-multi-route-parity";
import { A_LAND_CARRYOVER } from "./_helpers/split-carryover-a-form";
import { cAsset, cForm } from "./_helpers/split-carryover-c-form";
import { HOUSE, LAND, blockedFields, count, mkForm, run, type J } from "../api/_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
const GANGNAM = { regionCode: "1168010600", addressJibun: "서울특별시 강남구 역삼동 1-1" };
const CHUNCHEON = { regionCode: "5111010100", addressJibun: "강원특별자치도 춘천시 봉의동 1-1" };
const PRICE_20 = { actualSalePrice: "2000000000" };
const interval = (moveInDate: string, moveOutDate: string): J => ({ residenceInputMode: "interval", residencePeriods: [{ moveInDate, moveOutDate }] });

const SPLIT = (landDate: string, o: J = {}): J =>
  HOUSE({
    ...MAPO, acquisitionDate: "2015-03-15", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: landDate, actualSalePrice: "900000000",
    landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", standardPricePerSqmAtTransfer: "2000000", acquisitionArea: "100",
    transferArea: "100", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000", ...o,
  });
const BY = (cause: string, o: J = {}): J => ({ landAcquisitionCause: cause, landCauseHost: "purchase", landAcqMode: "actual", buildingAcqMode: "actual", ...o });
const GIFT = (date: string, answer: string, donor = "", o: J = {}) => SPLIT(date, BY("gift", { landGiftSameHousehold: answer, landDonorAcquisitionDate: donor, ...o }));
const INHERIT = (date: string, decedent: string, answer: string, o: J = {}) =>
  SPLIT(date, BY("inheritance", { landDecedentAcquisitionDate: decedent, landDecedentSameHousehold: answer, ...o }));
const PART_CARRY = (gift: string, donor: string, answer: string, o: J = {}) =>
  SPLIT(gift, BY("carryover_gift", {
    landGiftSameHousehold: answer,
    landCarryover: { ...A_LAND_CARRYOVER, giftRegistryDate: gift, donorAcquisitionDate: donor, donorAcquisitionPrice: "100000000", giftTaxCalculated: "0", giftTaxBase: "300000000" },
    ...o,
  }));

/** 단건 · 함께 양도 첫째 · 둘째 */
async function threeWays(asset: J) {
  const land = LAND(MAPO);
  const forms = { single: mkForm({ assets: [asset], n: 0 }), first: mkForm({ assets: [asset, land], n: 0 }), second: mkForm({ assets: [land, asset], n: 0 }) };
  const out = {} as Record<keyof typeof forms, number>;
  for (const k of ["single", "first", "second"] as const) {
    expect(blockedFields(forms[k]), k).toEqual([]);
    out[k] = (await run(forms[k])).tax;
  }
  return out;
}
const all = (v: number) => ({ single: v, first: v, second: v });
const single = async (asset: J) => {
  const f = mkForm({ assets: [asset], n: 0 });
  expect(blockedFields(f)).toEqual([]);
  return run(f);
};

describe("④ D1 — 화면 답이 본문에 실려 세액까지 닿는다", () => {
  it("증여 예 0 · 아니오 6,105,000 (단건 = 함께 첫째 = 둘째)", async () => {
    expect(await threeWays(GIFT("2019-03-15", "yes", "2016-03-01"))).toEqual(all(0));
    expect(await threeWays(GIFT("2019-03-15", "no", "2016-03-01"))).toEqual(all(6_105_000));
  }, 90_000);

  it("상속 예 0 · 아니오 6,105,000", async () => {
    expect(await threeWays(INHERIT("2019-03-15", "2005-01-04", "yes"))).toEqual(all(0));
    expect(await threeWays(INHERIT("2019-03-15", "2005-01-04", "no"))).toEqual(all(6_105_000));
  }, 90_000);

  it.each([
    ["R1 증여자 취득일에도 조정", GIFT("2021-03-15", "yes", "2019-03-15"), 6_600_000],
    ["R2 20억", GIFT("2021-03-15", "yes", "2016-03-01", PRICE_20), 169_860_000],
    ["R4 구간(증여 전 거주)", GIFT("2021-03-15", "yes", "2018-01-05", interval("2018-02-01", "2020-02-28")), 0],
    ["R4 20억", GIFT("2021-03-15", "yes", "2018-01-05", { ...interval("2018-02-01", "2020-02-28"), ...PRICE_20 }), 120_260_000],
    ["R7 직접 12개월", GIFT("2021-03-15", "yes", "2018-01-05", { residencePeriodMonthsAsset: "12" }), 6_600_000],
    ["I4 상속 구간", INHERIT("2021-03-15", "2018-01-05", "yes", interval("2018-02-01", "2020-02-28")), 0],
    ["P1 파트 이월과세", PART_CARRY("2019-03-15", "2005-03-15", "yes"), 0],
    ["P3 20억", PART_CARRY("2021-03-15", "2016-03-01", "yes", PRICE_20), 169_860_000],
    ["P2 증여자 취득일에도 조정", PART_CARRY("2021-03-15", "2019-03-15", "yes"), 6_600_000],
  ] as const)("%s", async (_id, asset, tax) => {
    expect((await single(asset)).tax).toBe(tax);
  }, 60_000);

  it("법정동코드 없이 주소만 — 기준일 조정 여부를 ④가 판정해 싣는다", async () => {
    expect((await single(GIFT("2021-03-15", "yes", "2019-03-15", { regionCode: "" }))).tax).toBe((await single(GIFT("2021-03-15", "no", "", { regionCode: "" }))).tax);
    expect((await single(GIFT("2021-03-15", "yes", "2016-03-01", { regionCode: "" }))).tax).toBe(0);
  }, 60_000);

  it("신축 호스트 — 토지 증여 예", async () => {
    const asset = (answer: string) =>
      GIFT("2019-03-15", answer, "2016-03-01", {
        acquisitionCause: "newConstruction", landCauseHost: "newConstruction", occupancyApprovalDate: "2015-03-15", fixedAcquisitionPrice: "200000000",
      });
    const no = (await single(asset("no"))).tax;
    expect(no).toBeGreaterThan(0);
    expect((await single(asset("yes"))).tax).toBe(0);
  }, 60_000);

  it("다건 1건 = 단건", async () => {
    // 다건 totalTax는 지방소득세 포함(단건 결정세액 6,105,000 × 1.1)
    for (const [answer, totalTax] of [["yes", 0], ["no", 6_715_500]] as const) {
      const r = await postMulti((await buildMultiBody([mkForm({ assets: [GIFT("2019-03-15", answer, "2016-03-01")], n: 0 })])) as J);
      expect([r.status, r.totalTax]).toEqual([200, totalTax]);
    }
  }, 60_000);
});

const house = (o: J = {}) => HOUSE({ ...MAPO, acquisitionDate: "2015-03-15", actualSalePrice: "600000000", buildingFootprintArea: "100", ...o });
const card = (o: J) => LAND({ ...MAPO, landNature: "appurtenant", actualSalePrice: "300000000", ...o });
const giftCard = (answer: string, donor: string) =>
  card({ acquisitionCause: "gift", acquisitionDate: "2021-03-15", donorAcquisitionDate: donor, useEstimatedAcquisition: false, fixedAcquisitionPrice: "250000000", landGiftSameHousehold: answer });
const inheritCard = (answer: string) =>
  card({
    acquisitionCause: "inheritance", acquisitionDate: "2019-03-15", inheritanceStartDate: "2019-03-15", decedentAcquisitionDate: "2005-01-04",
    inheritanceAssetKind: "land", publishedValueAtInheritance: "250000000", useEstimatedAcquisition: false, fixedAcquisitionPrice: "250000000", landDecedentSameHousehold: answer,
  });
const carryCard = (answer: string, gift: string, donor: string) =>
  card({
    acquisitionCause: "carryover_gift", acquisitionDate: "", useEstimatedAcquisition: false, fixedAcquisitionPrice: "", landGiftSameHousehold: answer,
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: gift, donorAcquisitionDate: donor, donorAcquisitionPrice: "100000000", useEstimatedAcquisition: false,
      giftDateValuation: "250000000", giftTaxAmount: "0", donorRelation: "lineal", donorSameHousehold: "no",
    },
  });
const cardRun = async (c: J) => {
  const f = mkForm({ assets: [house(), c], n: 0 });
  expect(blockedFields(f)).toEqual([]);
  return run(f);
};

describe("④ 부수토지 카드", () => {
  it("증여 · 상속 · 이월과세 카드의 답이 닿는다", async () => {
    expect((await cardRun(giftCard("yes", "2016-03-01"))).tax).toBe(0);
    expect((await cardRun(giftCard("no", "2016-03-01"))).tax).toBe(5_115_000);
    expect((await cardRun(giftCard("yes", "2019-03-15"))).tax).toBe(5_115_000);
    expect((await cardRun(inheritCard("yes"))).tax).toBe(0);
    expect((await cardRun(inheritCard("no"))).tax).toBe(4_815_000);
    expect((await cardRun(carryCard("yes", "2021-03-15", "2016-03-01"))).tax).toBe(0);
    expect((await cardRun(carryCard("no", "2021-03-15", "2016-03-01"))).tax).toBeGreaterThan(0);
  }, 90_000);
});

/** 20억(토지 13억 · 건물 7억) · 증여자 건물 2016-03-01 · 1주택 · 거주 0 */
const whole = (giftDate: string, donorLand: string, household: "yes" | "no", location: J = MAPO) => {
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
const wholeTax = async (f: ReturnType<typeof whole>) => {
  expect(blockedFields(f)).toEqual([]);
  return (await run(f)).tax;
};

describe("④ 통째 이월과세 — 주택 질문의 답을 토지 판정에도 쓴다", () => {
  it("마포 증여 2023(해제) · 예 = 아니오", async () => {
    expect(await wholeTax(whole("2023-03-15", "2019-03-15", "yes"))).toBe(226_857_360);
    expect(await wholeTax(whole("2023-03-15", "2019-03-15", "no"))).toBe(226_857_360);
  }, 60_000);

  it.each([
    ["2019-03-15", 504_021_000],
    ["2017-01-05", 218_511_120],
    ["2016-03-01", 214_808_400],
  ] as const)("강남 증여 2023 · 증여자 토지 %s · 예", async (donorLand, tax) => {
    expect(await wholeTax(whole("2023-03-15", donorLand, "yes", GANGNAM))).toBe(tax);
  }, 60_000);

  it("법정동코드 없이 주소만 — 코드가 있을 때와 같다", async () => {
    for (const [gift, donorLand] of [["2023-03-15", "2019-03-15"], ["2021-03-15", "2019-03-15"]] as const)
      for (const h of ["yes", "no"] as const)
        expect(await wholeTax(whole(gift, donorLand, h, { ...MAPO, regionCode: "" })), `${gift} ${h}`).toBe(await wholeTax(whole(gift, donorLand, h)));
  }, 90_000);
});

/* ── ⑧ ─────────────────────────────────────────────────────────── */
const issues = (assets: J[], form: J = {}) => collectStepIssues(0, mkForm({ assets, n: 0, form }));
const fields = (assets: J[], form: J = {}) => issues(assets, form).map((i) => i.field);

describe("⑧ — 미응답·날짜", () => {
  it.each([
    ["D1 증여", GIFT("2019-03-15", ""), "landGiftSameHousehold"],
    ["D1 상속", INHERIT("2019-03-15", "2005-01-04", ""), "landDecedentSameHousehold"],
    ["D1 이월과세", PART_CARRY("2019-03-15", "2005-03-15", ""), "landGiftSameHousehold"],
    ["D1 증여 예 · 날짜 없음", GIFT("2019-03-15", "yes", ""), "landDonorAcquisitionDate"],
    ["D1 증여 예 · 날짜 역전", GIFT("2019-03-15", "yes", "2019-03-15"), "landDonorAcquisitionDate"],
    ["D1 상속 예 · 날짜 역전", INHERIT("2019-03-15", "2019-03-15", "yes"), "landDecedentAcquisitionDate"],
  ] as const)("%s", (id, asset, field) => {
    expect(fields([asset])).toEqual([field]);
    // 토지 파트 이월과세는 두 번째 자산이면 취득 원인 차단이 먼저다(함께 양도 미지원)
    if (id !== "D1 이월과세") expect(fields([LAND(MAPO), asset])).toContain(field);
    expect(issues([asset])[0].message).toContain("토지");
  });

  it("카드", () => {
    expect(fields([house(), giftCard("", "2016-03-01")])).toEqual(["landGiftSameHousehold"]);
    expect(fields([house(), inheritCard("")])).toEqual(["landDecedentSameHousehold"]);
    expect(fields([house(), carryCard("", "2021-03-15", "2016-03-01")])).toEqual(["landGiftSameHousehold"]);
    expect(fields([house(), giftCard("yes", "")])).toEqual(["donorAcquisitionDate"]);
  });

  it("1세대가 아니면 묻지 않아도 진행한다", () => {
    expect(fields([GIFT("2019-03-15", "")], { isOneHousehold: false })).toEqual([]);
  });

  it("이력의 옛 입력(새 필드 없음) — 복원하면 빈 답이고 ⑧이 묻는다", () => {
    const { landGiftSameHousehold: _a, landDecedentSameHousehold: _b, ...old } = GIFT("2019-03-15", "") as Record<string, unknown>;
    const restored = migrateAsset(old) as J;
    expect([restored.landGiftSameHousehold, restored.landDecedentSameHousehold]).toEqual(["", ""]);
    expect(fields([restored])).toEqual(["landGiftSameHousehold"]);
  });
});

describe("질문이 없는 자산 — 남아 있는 「예」는 보내지도 막지도 않는다", () => {
  const sent = (assets: J[]) => {
    const body = buildTransferTaxRequestBody(mkForm({ assets, n: 0 })) as J;
    return [body.landSameHousehold, ...(body.companionAssets ?? []).map((c: J) => c.landSameHousehold)].filter(Boolean);
  };
  it.each([
    ["매매 토지", SPLIT("2019-03-15", { landGiftSameHousehold: "yes", landDonorAcquisitionDate: "2016-03-01" })],
    ["비조정(춘천)", GIFT("2019-03-15", "yes", "2016-03-01", CHUNCHEON)],
    ["해제 뒤 증여", GIFT("2023-03-15", "yes", "2016-03-01")],
    ["토지가 주택보다 먼저", GIFT("2014-03-15", "yes", "2010-03-01")],
    ["2017.8.3 전 토지", GIFT("2017-01-05", "yes", "2016-03-01", { acquisitionDate: "2010-03-15" })],
    ["원인을 상속으로 바꾼 뒤 남은 증여 답", INHERIT("2019-03-15", "2005-01-04", "", { landGiftSameHousehold: "yes", landDecedentSameHousehold: "no" })],
  ] as const)("%s", (_id, asset) => {
    expect(sent([asset])).toEqual([]);
    expect(fields([asset]).filter((f) => f === "landGiftSameHousehold")).toEqual([]);
  });

  it("주 주택보다 먼저 취득한 카드 · 매매 카드", () => {
    expect(sent([house({ acquisitionDate: "2022-03-15" }), giftCard("yes", "2016-03-01")])).toEqual([]);
    expect(sent([house(), card({ acquisitionDate: "2019-03-15", fixedAcquisitionPrice: "250000000", landGiftSameHousehold: "yes", donorAcquisitionDate: "2016-03-01" })])).toEqual([]);
  });
});

describe("고지", () => {
  it("옛 「예」 결과의 확인 필요 문구", async () => {
    const r = await single(GIFT("2019-03-15", "yes", "2016-03-01"));
    expect(count(r.warnings, "증여자와 계속 같은 세대라는 입력")).toBe(1);
  }, 60_000);
});
