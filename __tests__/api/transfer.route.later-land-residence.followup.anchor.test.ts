/**
 * 나중 취득 부수토지 거주요건 — 검증에서 나온 후속 결함(E1~E6). 화면 경로(④ → ⑫⑭ → 엔진).
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md`.
 *
 * 성공 기준: **같은 자산이면 단건 = 함께 양도 첫째 = 함께 양도 둘째**, 순서 무관.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { oneHouseJudgmentExtraDefaults } from "@/lib/stores/one-house-extra-fields.types";
import { HOUSE, LAND, MIX, blockedFields, count, mkForm, other, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
const SEP = (b: string, l: string, o: J = {}): J => ({
  hasSeperateLandAcquisitionDate: true,
  landAcquisitionPrice: "300000000",
  buildingAcquisitionPrice: "200000000",
  mixedAcqLandPricePerSqmAtBuildingAcq: "1000000",
  acquisitionDate: b,
  landAcquisitionDate: l,
  actualSalePrice: "900000000",
  residencePeriodMonthsAsset: "0",
  ...o,
});

type Orders = "single" | "first" | "second";
type Extra = { form?: J; houses?: J[] };

async function threeWays(mix: J, { form = {}, houses }: Extra = {}) {
  const land = LAND(MAPO);
  const base = houses ? { houses, form } : { n: 0, form };
  const forms = {
    single: mkForm({ assets: [MIX(mix)], ...base }),
    first: mkForm({ assets: [MIX(mix), land], ...base }),
    second: mkForm({ assets: [land, MIX(mix)], ...base }),
  };
  const out = {} as Record<Orders, Awaited<ReturnType<typeof run>>>;
  for (const k of ["single", "first", "second"] as const) {
    expect(blockedFields(forms[k]), k).toEqual([]);
    out[k] = await run(forms[k]);
  }
  return out;
}

const taxes = (r: Record<Orders, { tax: number }>) => ({ single: r.single.tax, first: r.first.tax, second: r.second.tax });
const all = (v: number) => ({ single: v, first: v, second: v });
const facts = (o: J): J => ({ importedOneHouseFacts: { ...oneHouseJudgmentExtraDefaults, ...o } });
const DIRECT_MONTHS_NOTICE = "거주 시점을 알 수 없";

const WIN_WIN = facts({
  winWinRentalSpecial: true, winWinRentalContractDate: "2022-01-10", winWinRentalIncreaseRatePct: "3",
  winWinRentalPriorLeaseMonths: "24", winWinRentalLeaseMonths: "24",
});

describe("E1 상생임대 겸용 + 나중 취득 토지 — 상생 계약 요건은 주택 취득일로 본다", () => {
  const WW = (l: string, p = "900000000") => ({ ...MAPO, ...SEP("2019-03-15", l, { actualSalePrice: p }) });

  it.each(["2023-06-01", "2022-01-10"])("토지 %s · 9억 → 세 경로 0", async (l) => {
    expect(taxes(await threeWays(WW(l), { form: WIN_WIN }))).toEqual(all(0));
  }, 60_000);

  it.each([["2023-06-01", 45_249_017], ["2022-01-10", 43_218_853]] as const)("토지 %s · 15억 → 세 경로 = 단건 %i", async (l, tax) => {
    expect(taxes(await threeWays(WW(l, "1500000000"), { form: WIN_WIN }))).toEqual(all(tax));
  }, 60_000);
});

/** 동일세대 상속 겸용(건물 = 상속개시일 2019-03-15 · 본인 거주 12개월 + 상속 전 동일세대 거주 12개월) */
const INH = (start: string, l: string, p: string): J => ({
  ...MAPO, ...SEP("2019-03-15", l, { actualSalePrice: p, residencePeriodMonthsAsset: "12" }),
  acquisitionCause: "inheritance", inheritanceStartDate: "2019-03-15", inheritanceAssetKind: "house_individual",
  publishedValueAtInheritance: "500000000", fixedAcquisitionPrice: "500000000", decedentAcquisitionDate: start,
  decedentSameHouseholdBeforeInheritance: true, decedentCohabitationHoldingStartDate: start,
  decedentCohabitationResidenceMonths: "12",
});

describe("E2 동일세대 상속 겸용 — 세대 보유·거주 통산은 주택 상속개시일로 본다", () => {
  it.each([
    ["2017-09-01", "2005-01-04"], ["2017-09-01", "2015-01-05"], ["2017-09-01", "2018-01-05"], ["2012-01-05", "2005-01-04"],
  ])("통산 시작 %s · 토지 %s · 9억 → 세 경로 0", async (start, l) => {
    expect(taxes(await threeWays(INH(start, l, "900000000")))).toEqual(all(0));
  }, 60_000);

  it.each([["2005-01-04", 61_778_066], ["2015-01-05", 68_874_721], ["2018-01-05", 74_197_213]] as const)(
    "토지 %s · 15억 → 세 경로 = 단건 %i",
    async (l, tax) => {
      expect(taxes(await threeWays(INH("2017-09-01", l, "1500000000")))).toEqual(all(tax));
    },
    60_000,
  );
});

const RENTAL_155_20: J = {
  rentalHousingException: {
    applyException: true, scenario: "A", priorRentalExemptionHistory: "none",
    rentalUnits: [{
      ...makeDefaultRentalUnit(), businessRegistrationDate: "2018-06-01", rentalRegistrationDate: "2018-06-01", rentalRegisteredDate: "2018-06-01",
      rentalCategory: "long_general", rentalAcquisitionType: "purchase", standardPriceAtRentalStart: "300,000,000", requirementsConfirmed: true,
      rentalMonths: "96",
    }],
  },
};
const interval = (moveInDate: string, moveOutDate: string): J => ({
  residencePeriodMonthsAsset: "24", residenceInputMode: "interval", residencePeriods: [{ moveInDate, moveOutDate }],
});

describe("E3 §155⑳ 거주주택 특례 × 겸용 × 함께 양도 — 첫째도 토지 거주요건을 따른다", () => {
  const houses = [other("h1", { isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "300000000", acquisitionDate: "2018-06-01" })];
  const CASES = [
    ["2015-03-15", "2019-03-15", "2015-04-01", "2018-04-01", "900000000", 56_264_098],
    ["2015-03-15", "2019-03-15", "2015-04-01", "2018-04-01", "2000000000", 267_434_698],
    ["2019-03-15", "2021-03-15", "2019-03-20", "2021-03-20", "900000000", 62_519_836],
    ["2019-03-15", "2021-03-15", "2019-03-20", "2021-03-20", "2000000000", 295_897_000],
  ] as const;

  it.each(CASES)("건물 %s · 토지 %s · 거주 %s~%s · %s → 단건 = 첫째 = %i", async (b, l, from, to, p, tax) => {
    const mix = MIX({ ...MAPO, ...SEP(b, l, { actualSalePrice: p, ...interval(from, to) }), ...RENTAL_155_20 });
    const single = mkForm({ assets: [mix], houses });
    const first = mkForm({ assets: [mix, LAND(MAPO)], houses });
    expect(blockedFields(single)).toEqual([]);
    expect(blockedFields(first)).toEqual([]);
    expect((await run(single)).tax).toBe(tax);
    expect((await run(first)).tax).toBe(tax);
  }, 60_000);
});

/** 주 자산 주택 2015-03-15(6억) + 부수토지 카드(3억) */
const cardForm = (card: J, house: J = {}, form: J = {}) => {
  const h = HOUSE({ ...MAPO, acquisitionDate: "2015-03-15", actualSalePrice: "600000000", buildingFootprintArea: "100", ...house });
  const l = LAND({ ...MAPO, landNature: "appurtenant", actualSalePrice: "300000000", ...card });
  const f = mkForm({ assets: [h, l], n: 0, form });
  expect(blockedFields(f)).toEqual([]);
  return f;
};
const BEFORE_GIFT = interval("2015-04-01", "2018-04-01");
const carryoverCard = (o: J = {}): J => ({
  acquisitionCause: "carryover_gift", acquisitionDate: "", useEstimatedAcquisition: false, fixedAcquisitionPrice: "",
  landGiftSameHousehold: "no",
  carryover: {
    ...CARRYOVER_DEFAULTS, giftRegistryDate: "2019-03-15", donorAcquisitionDate: "2005-03-15", donorAcquisitionPrice: "100000000",
    useEstimatedAcquisition: false, giftDateValuation: "250000000", giftTaxAmount: "0", donorRelation: "spouse", donorSameHousehold: "no",
  },
  ...o,
});

describe("E4 이월과세 부수토지 카드 — 증여 등기접수일을 토지 취득일로 읽는다", () => {
  it("거주 구간이 전부 증여 전 → 같은 날짜의 거주 0과 같은 과세 · 「개월 수로 입력」 고지 없음", async () => {
    const before = await run(cardForm(carryoverCard(), BEFORE_GIFT));
    const none = await run(cardForm(carryoverCard()));
    expect(before.body.companionAssets[0].landHoldingResidenceMonths).toBe(0);
    expect(before.tax).toBeGreaterThan(0);
    expect(count(before.warnings, DIRECT_MONTHS_NOTICE)).toBe(0);
    expect(none.tax).toBeGreaterThan(0);
  }, 60_000);

  it("법정동코드 없이 주소만 입력해도 코드가 있을 때와 같다", async () => {
    const addressOnly = { regionCode: "" };
    const coded = await run(cardForm(carryoverCard()));
    const plain = await run(cardForm(carryoverCard(addressOnly), addressOnly));
    expect(coded.tax).toBeGreaterThan(0);
    expect(plain.tax).toBe(coded.tax);
  }, 60_000);
});

/** 건물 `b` · 토지 2019-03-15 별개 취득 주택 — 토지분 차익 6,000만 */
const SPLIT_HOUSE = (b = "2015-03-15", o: J = {}): J =>
  HOUSE({
    ...MAPO, acquisitionDate: b, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2019-03-15", actualSalePrice: "900000000",
    landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", standardPricePerSqmAtTransfer: "2000000", acquisitionArea: "100",
    transferArea: "100", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000", ...o,
  });
const MORTGAGE = {
  longTermMortgageSpecial: true, longTermMortgageContractDate: "2015-01-10", longTermMortgageBorrowerAge: "65", longTermMortgageContractYears: "15",
  longTermMortgageMaturityLumpSum: true, longTermMortgageIsTransferredHouseMortgaged: true,
};

describe("E5 장기저당담보주택 거주 면제 — 주택 경로와 같은 게이트", () => {
  const tax = async (extra: J, houses: J[]) => {
    const f = mkForm({ assets: [SPLIT_HOUSE()], houses, form: extra });
    expect(blockedFields(f)).toEqual([]);
    return (await run(f)).tax;
  };
  const newHouse = [other("h1", { acquisitionDate: "2025-01-10" })];

  it("일시적 2주택 — 담보가 있어도 토지분은 과세(6,105,000)", async () => {
    expect(await tax({}, newHouse)).toBe(6_105_000);
    expect(await tax(facts(MORTGAGE), newHouse)).toBe(6_105_000);
  }, 60_000);

  it("1주택 담보 → 0", async () => {
    expect(await tax(facts(MORTGAGE), [])).toBe(0);
  }, 60_000);

  it("동거봉양 합가 2주택 · 담보주택 먼저 양도 → 0", async () => {
    const form = {
      ...facts({ ...MORTGAGE, longTermMortgageParentalCareMerge: true }),
      parentalCareMergeDate: "2020-05-01", parentalCareParentAge: "over_60", isFirstTransferredInMerge: true,
    };
    expect(await tax(form, [other("h1", { acquisitionDate: "2018-03-01", mergeOrigin: "counterpart_side" })])).toBe(0);
  }, 60_000);
});

describe("E2×E3 동일세대 상속 겸용 × §155⑳ — 토지 카드도 통산 거주를 쓴다(첫째 = 단건)", () => {
  const houses = [other("h1", { isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "300000000", acquisitionDate: "2018-06-01" })];
  // 둘째 자리의 §155⑳ 불일치는 이 변경 전부터 있던 별건이라 첫째만 본다
  it.each([
    ["2005-01-04", "900000000", 0], ["2018-01-05", "900000000", 0],
    ["2005-01-04", "1500000000", 61_778_066], ["2018-01-05", "1500000000", 74_197_213],
  ] as const)("토지 %s · 양도가 %s → 단건 = 첫째 = %i", async (l, p, tax) => {
    const r = await threeWays({ ...INH("2017-09-01", l, p), ...RENTAL_155_20 }, { houses });
    expect({ single: r.single.tax, first: r.first.tax }).toEqual({ single: tax, first: tax });
  }, 60_000);
});

describe("E3-b 부수토지 카드 × §155⑳ A — 거주 사유로 빠진 카드도 주택의 표2 1주택 축을 따른다", () => {
  it("거주 구간이 전부 토지 취득 전 → 표2 보유분 28%(임대 호가 없는 T8과 같은 34,085,000)", async () => {
    const houses = [other("h1", { isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "300000000", acquisitionDate: "2018-06-01" })];
    const h = HOUSE({
      ...MAPO, acquisitionDate: "2015-03-15", actualSalePrice: "600000000", buildingFootprintArea: "100",
      ...interval("2015-04-01", "2018-04-01"), ...RENTAL_155_20,
    });
    const l = LAND({ ...MAPO, landNature: "appurtenant", acquisitionDate: "2019-03-15", actualSalePrice: "300000000" });
    const f = mkForm({ assets: [h, l], houses });
    expect(blockedFields(f)).toEqual([]);
    expect((await run(f)).tax).toBe(34_085_000);
  }, 60_000);
});

describe("E6 비과세 대상이 아닌 주택 — 거주 사유 「부수토지 비과세 제외」 단계를 만들지 않는다", () => {
  const stepLabels = (r: J): string[] => (r.steps as J[]).map((s) => s.label);
  const three = [other("h1"), other("h2")];

  it("3주택 · 토지 2021-03-15(조정) 취득 → 거주 사유 단계 없음", async () => {
    // 토지 취득 당시 조정대상지역이라 거주요건 대상이지만, 주택이 비과세가 아니라 거둘 것이 없다
    const f = mkForm({ assets: [SPLIT_HOUSE("2019-03-15", { landAcquisitionDate: "2021-03-15", actualSalePrice: "2000000000" })], houses: three });
    const r = await run(f);
    expect(stepLabels(r.result)).not.toContain("부수토지 비과세 제외");
  }, 60_000);

  it("1주택이면 종전대로 단계가 있다", async () => {
    const f = mkForm({ assets: [SPLIT_HOUSE()], n: 0 });
    expect(stepLabels((await run(f)).result)).toContain("부수토지 비과세 제외");
  }, 60_000);
});
