/**
 * 나중 취득 부수토지 거주요건 — 재확인에서 나온 결함(F1~F4). 화면 경로(④ → ⑫⑭ → 엔진).
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md`.
 *
 * 기대 세액은 ㄱ 도입 전(5add2cb9a)의 값 — ㄱ·①·② 밖의 사안은 1원도 바뀌지 않아야 한다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { deriveColumns } from "@/components/calc/results/transfer/FilingFormTableColumns";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { oneHouseJudgmentExtraDefaults } from "@/lib/stores/one-house-extra-fields.types";
import { HOUSE, LAND, MIX, blockedFields, mkForm, other, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
const CHUNCHEON = { regionCode: "5111010100", addressJibun: "강원특별자치도 춘천시 봉의동 1-1" };
const GANGNAM = { regionCode: "1168010600", addressJibun: "서울특별시 강남구 역삼동 1-1" };
const facts = (o: J): J => ({ importedOneHouseFacts: { ...oneHouseJudgmentExtraDefaults, ...o } });
const interval = (from: string, to: string): J => ({ residenceInputMode: "interval", residencePeriods: [{ moveInDate: from, moveOutDate: to }] });
const direct = (months: string): J => ({ residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: months });

const exec = async (assets: J[], form: J = {}, houses: J[] = []) => {
  const f = mkForm({ assets, form, houses });
  expect(blockedFields(f)).toEqual([]);
  return run(f);
};

interface CardCase {
  region: J;
  house: string;
  gift: string;
  donor: string;
  residence: J;
  /** 주택 양도가 · 토지 양도가 */
  prices?: [number, number];
  relation?: "lineal" | "spouse";
  /** 증여자 취득가액 · 증여 당시 평가액 — 생략하면 1,000,000 · 토지 양도가 − 2,000만 */
  donorPrice?: number;
  giftValue?: number;
}

/** 함께 양도 — 주택 + 이월과세 부수토지 카드 */
const card = async ({ region, house, gift, donor, residence, prices = [1_400_000_000, 600_000_000], relation = "lineal", donorPrice = 1_000_000, giftValue }: CardCase) => {
  const h = HOUSE({ ...region, acquisitionDate: house, actualSalePrice: String(prices[0]), buildingFootprintArea: "100", ...residence });
  const c = LAND({
    ...region, landNature: "appurtenant", actualSalePrice: String(prices[1]), acquisitionCause: "carryover_gift", acquisitionDate: "",
    useEstimatedAcquisition: false, fixedAcquisitionPrice: "", landGiftSameHousehold: "no",
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: gift, donorAcquisitionDate: donor, donorAcquisitionPrice: String(donorPrice), useEstimatedAcquisition: false,
      giftDateValuation: String(giftValue ?? prices[1] - 20_000_000), giftTaxAmount: "0", donorRelation: relation, donorSameHousehold: "no",
    },
  });
  const r = await exec([h, c]);
  return { ...r, landLthd: r.cards[1].longTermHoldingDeduction as number };
};

/** 배우자 증여 · 양도가 20억(주택 2/3 · 토지 1/3) */
const SPOUSE_20 = { relation: "spouse" as const, prices: [1_333_333_333, 666_666_667] as [number, number], donorPrice: 100_000_000, giftValue: 250_000_000 };

describe("F1 이월과세 부수토지 카드 — 별도 세대는 수증일이 거주요건의 취득일이다(사전-2023-법규재산-0444)", () => {
  const MAPO_A: Omit<CardCase, "residence"> = { region: MAPO, house: "2015-03-15", gift: "2025-01-10", donor: "2019-04-01" };

  it("수증일이 비조정 → 거주요건 없음(14억+6억)", async () => {
    expect((await card({ ...MAPO_A, residence: interval("2019-04-01", "2024-12-31") })).tax).toBe(45_460_000);
    expect((await card({ ...MAPO_A, residence: interval("2019-05-01", "2023-05-01") })).tax).toBe(50_752_000);
    expect((await card({ ...MAPO_A, residence: direct("48") })).tax).toBe(50_752_000);
  }, 60_000);

  it("6억+3억", async () => {
    expect((await card({ ...MAPO_A, residence: interval("2019-04-01", "2024-12-31"), prices: [600_000_000, 300_000_000] })).tax).toBe(10_500_000);
  }, 60_000);

  it("A안 토지 카드의 장특은 그대로다(비조정 · 마포 수증일 비조정)", async () => {
    // 배우자 · 20억(2/3 : 1/3)
    for (const [region, donor] of [[CHUNCHEON, "2005-03-15"], [MAPO, "2019-04-01"]] as const) {
      const r = await card({ ...SPOUSE_20, region, house: "2019-03-15", gift: "2023-06-01", donor, residence: interval("2019-04-15", "2022-04-15") });
      expect({ donor, tax: r.tax, landLthd: r.landLthd }).toEqual({ donor, tax: 107_460_000, landLthd: 90_666_666 });
    }
  }, 60_000);
});

describe("F1-c 토지 카드의 비과세 판정도 같은 사실(수증일 · 거주)을 읽는다 — 판정 엔진 왕복에서 버려지지 않는다", () => {
  // 증여자 2019-04-01(마포 조정) 취득 · 수증 2023-06-01(마포 비조정) · 거주 0 → 거주요건 없음
  const base: CardCase = { region: MAPO, house: "2015-03-15", gift: "2023-06-01", donor: "2019-04-01", residence: direct("0"), ...SPOUSE_20 };

  it("9억: 주택·토지 모두 비과세", async () => {
    expect((await card({ ...base, prices: [600_000_000, 300_000_000] })).tax).toBe(0);
  }, 30_000);

  it("20억: 토지 카드는 고가주택 부분 비과세", async () => {
    const r = await card({ ...base, prices: [1_333_333_333, 666_666_667] });
    expect(r.cards[1].isPartialExempt).toBe(true);
    expect(r.tax).toBe(155_033_333);
  }, 30_000);
});

describe("F4 비조정 이월과세 부수토지 카드 — 장특의 거주 연수는 종전 그대로", () => {
  const base: CardCase = { ...SPOUSE_20, region: CHUNCHEON, house: "2015-03-15", gift: "2019-03-15", donor: "2005-03-15", residence: interval("2015-04-15", "2018-04-15") };

  it("증여 2019-03-15", async () => {
    const r = await card(base);
    expect({ tax: r.tax, landLthd: r.landLthd }).toEqual({ tax: 77_910_000, landLthd: 66_666_666 });
  }, 60_000);

  it("증여 2021-03-15", async () => {
    expect((await card({ ...base, gift: "2021-03-15" })).tax).toBe(82_976_666);
  }, 60_000);
});

describe("F1-b 수증일이 조정대상지역이면 ㄱ — 거주는 수증일부터의 것만(구간 = 직접 입력)", () => {
  const G: Omit<CardCase, "residence"> = { region: GANGNAM, house: "2015-03-15", gift: "2023-03-01", donor: "2019-03-15" };

  /** 토지 카드의 과세대상 양도차익 — 장특(거주 연수)과 무관하게 비과세 여부를 본다 */
  const landTaxable = async (residence: J) => {
    const c = (await card({ ...G, residence })).cards[1];
    return c.income + c.longTermHoldingDeduction;
  };

  it("거주가 모두 증여 전 = 거주 0 (토지분 전액 과세) · 수증 뒤 거주 36개월 = 직접 36", async () => {
    const full = await landTaxable(direct("0"));
    expect(await landTaxable(interval("2019-04-01", "2022-04-01"))).toBe(full);
    const after = await landTaxable(interval("2023-03-01", "2026-03-01"));
    expect(after).toBeLessThan(full);
    expect(await landTaxable(direct("36"))).toBe(after);
  }, 60_000);
});

describe("F2 겸용 함께 양도 × 장기저당 — 2년 미만 보유한 나중 토지는 계속 과세", () => {
  const MORTGAGE = {
    longTermMortgageSpecial: true, longTermMortgageContractDate: "2015-01-10", longTermMortgageBorrowerAge: "65", longTermMortgageContractYears: "15",
    longTermMortgageMaturityLumpSum: true, longTermMortgageIsTransferredHouseMortgaged: true,
  };
  const mix = (land: string, price: number): J =>
    MIX({
      ...MAPO, hasSeperateLandAcquisitionDate: true, landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000",
      mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", acquisitionDate: "2019-03-15", landAcquisitionDate: land,
      actualSalePrice: String(price), residencePeriodMonthsAsset: "0",
    });
  const MERGE = {
    form: {
      ...facts({ ...MORTGAGE, longTermMortgageParentalCareMerge: true }),
      parentalCareMergeDate: "2020-05-01", parentalCareParentAge: "over_60", isFirstTransferredInMerge: true,
    },
    houses: [other("h1", { acquisitionDate: "2018-03-01", mergeOrigin: "counterpart_side" })],
  };
  const both = async (asset: J, form: J, houses: J[]) => ({
    first: (await exec([asset, LAND(MAPO)], form, houses)).tax,
    second: (await exec([LAND(MAPO), asset], form, houses)).tax,
  });

  it.each([
    ["2025-01-10", 900_000_000, 67_835_634, 67_835_634],
    ["2025-01-10", 2_000_000_000, 486_810_631, 484_382_371],
    ["2025-08-01", 900_000_000, 81_028_258, 81_028_258],
    ["2025-08-01", 2_000_000_000, 581_150_795, 575_297_612],
  ])("토지 %s · %i", async (land, price, tax, mergeTax) => {
    expect(await both(mix(land, price), facts(MORTGAGE), [])).toEqual({ first: tax, second: tax });
    expect(await both(mix(land, price), MERGE.form, MERGE.houses)).toEqual({ first: mergeTax, second: mergeTax });
  }, 60_000);
});

describe("F3 대체주택(영 §156의2⑤ — 보유·거주기간 제한 없음)에는 토지 거주요건을 걸지 않는다", () => {
  const REPL = {
    replacementHouseSpecial: true, replBusinessApprovalDate: "2018-06-01", replCompletionDate: "2025-06-01",
    replSoldBeforeCompletion: false, replResidenceMonths: "12", replWillResideNewHouse: true,
  };
  const houses = [other("h1", { acquisitionDate: "2010-03-01" })];
  const split = (price: number): J =>
    HOUSE({
      ...MAPO, acquisitionDate: "2019-03-15", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2021-03-15", actualSalePrice: String(price),
      landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", standardPricePerSqmAtTransfer: "2000000", acquisitionArea: "100",
      transferArea: "100", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000", ...direct("12"),
    });

  it.each([[900_000_000, 0], [2_000_000_000, 334_510_000]])("분리취득 %i — 단건 = 첫째 = 둘째", async (price, tax) => {
    const got = {
      single: (await exec([split(price)], REPL, houses)).tax,
      first: (await exec([split(price), LAND(MAPO)], REPL, houses)).tax,
      second: (await exec([LAND(MAPO), split(price)], REPL, houses)).tax,
    };
    expect(got).toEqual({ single: tax, first: tax, second: tax });
  }, 60_000);

  it.each([[900_000_000, 0], [2_000_000_000, 309_709_998]])("부수토지 카드 %i — 분리취득 주택과 같은 결론(비과세 대상)", async (price, tax) => {
    const house = HOUSE({ ...MAPO, acquisitionDate: "2019-03-15", actualSalePrice: String(Math.round((price * 2) / 3)), buildingFootprintArea: "100", ...direct("12") });
    const land = LAND({ ...MAPO, landNature: "appurtenant", acquisitionDate: "2021-03-15", actualSalePrice: String(Math.round(price / 3)) });
    const r = await exec([house, land], REPL, houses);
    expect(r.tax).toBe(tax);
    expect(r.cards[1].isExempt || r.cards[1].isPartialExempt).toBe(true);
  }, 60_000);
});

const MAPO_MIX = (o: J = {}): J => MIX({ hasSeperateLandAcquisitionDate: true, landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000",
  mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", acquisitionDate: "2015-03-15", landAcquisitionDate: "2019-03-15", actualSalePrice: "900000000",
  residencePeriodMonthsAsset: "0", regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1", ...o });
const BARE = LAND({ regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" });

describe("B1 함께 양도 겸용 — 신고서 토지 열의 거주기간은 단건과 같다", () => {
  const RES = { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2015-04-01", moveOutDate: "2018-04-01" }] };

  it("거주가 모두 토지 취득 전 → 주택 부수토지 열 '-' (건물 열은 3년 그대로)", async () => {
    const f = mkForm({ assets: [MAPO_MIX(RES), BARE], n: 0 });
    const r = await run(f);
    const rows = buildAggregateRows(aggregateToFilingResult(r.result) as never, { properties: r.result.properties, aggregated: r.result }, f);
    const row = rows.find((x) => x.label.trim() === "거주기간") as J;
    const singleForm = mkForm({ assets: [MAPO_MIX(RES)], n: 0 });
    const single = await run(singleForm);
    const view = mixedUseToFilingResult(single.result);
    const sRow = buildRows(view, deriveColumns(view).mode, singleForm, undefined, undefined).find((x) => x.label.trim() === "거주기간") as J;
    expect(sRow.values.housingLand).toBe("-");
    expect(row.values["mu-house-land#primary"]).toBe(sRow.values.housingLand);
    expect(row.values["mu-house-bld#primary"]).toBe(sRow.values.housingBuilding);
    expect(row.values["mu-comm-land#primary"]).toBe("-");
  }, 30_000);
});

describe("B2 겸용 단건 보유 사유 — 상세명세서 상가 문장은 과세한 토지분을 말한다", () => {
  it("토지 1년 보유 → '상가 토지분 … 보유 1년 0%'", async () => {
    const form = mkForm({ assets: [MAPO_MIX({ landAcquisitionDate: "2025-01-10" })], n: 0 });
    const r = await run(form);
    expect(r.tax).toBe(132_943_484);
    const item = buildStatementItems(mixedUseToFilingResult(r.result), form, undefined, undefined, 900_000_000).get("ltCommercialPart") as J;
    expect(item.formula).toContain("상가 토지분 과세대상 양도차익 × 표1 [보유 1년 0%] = 0");
  }, 30_000);
});
