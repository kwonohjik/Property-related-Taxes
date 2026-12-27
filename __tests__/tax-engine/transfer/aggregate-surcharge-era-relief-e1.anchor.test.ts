/**
 * anchor: 연간 합산 · 다주택 중과 — 가산율 연혁 · 시행일 경계 · 완화 가산율 묶음 (계획서 E §2.4 — PR E1)
 *
 * 화면 폼 → ④ → ⑫ → ⑭ → 엔진(`runMulti`)으로 돌린다. 세율은 DB 없이 쓰는 표(`loadFallbackTransferRates`)다.
 * 금액은 산출세액이고 다른 값은 따로 적는다.
 * 기준 시료: 강남구 주택(1168010100), 매매 취득, 실거래가, 필요경비 0, 거주 0, 1세대, 양도 당시 조정대상지역.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/tax-rates")>()),
  preloadTaxRates: vi.fn(),
}));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-house-entry";
import { runMulti, runSingle } from "../../calc/_helpers/single-multi-route-parity";
import { SURCHARGE_ERA_RATE_SPLIT_NOTICE } from "@/lib/tax-engine/transfer-surcharge-relief";
import { SURCHARGE_RELIEF_RATE_SPLIT_NOTICE } from "@/lib/tax-engine/transfer-surcharge-relief";
import { lossOffsetRateKey } from "@/lib/tax-engine/loss-offset-rate-key";
import { toDate } from "@/lib/api/date-coerce";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { clauseLabelOf } from "@/lib/tax-engine/transfer-tax-aggregate-reduction-per-clause";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";
import { crossLossOffsetRateKey } from "@/lib/tax-engine/cross-loss-offset-rate-key";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => vi.unstubAllGlobals());

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const GANGNAM = "1168010100";
const row = (id: string, acq: string): HouseEntry =>
  ({
    id, region: "capital", regionCode: GANGNAM, acquisitionDate: acq, officialPrice: "900000000", isInherited: false,
    isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, addressJibun: `주소 ${id}`,
  }) as HouseEntry;
function mk(id: string, acq: string, td: string, sale: string, cost: string, houses: HouseEntry[], over: J = {}, asset: J = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: td, isOneHousehold: true, contractTotalPrice: sale, householdNoPresaleRightsConfirmed: true,
    householdNoOtherHousesConfirmed: houses.length === 0, residencePeriodMonths: "0", houses,
    householdHousingCount: String(houses.length + 1), isRegulatedArea: true, wasRegulatedAtAcquisition: false, ...over,
  });
  Object.assign(f.assets[0], {
    assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: acq, actualSalePrice: sale, fixedAcquisitionPrice: cost,
    addressJibun: `주소 ${id}`, regionCode: GANGNAM, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", ...asset,
  });
  return f;
}
const land = (id: string, td: string, sale: string, cost: string) =>
  mk(id, "2015-01-01", td, sale, cost, [], { isRegulatedArea: false }, { assetKind: "land", isNonBusinessLand: false, acquisitionArea: "100", transferArea: "100" });

async function multi(forms: TransferFormData[]) {
  const m = await runMulti(forms);
  expect(m.status).toBe(200);
  const d = m.json.data as J;
  return {
    calc: d.calculatedTax as number,
    local: d.localIncomeTax as number,
    method: d.comparedTaxApplied as string,
    warnings: (d.warnings ?? []) as string[],
    notices: (d.lawChangeNotices ?? []) as { id: string; text: string }[],
    loss: ((d.lossOffsetTable ?? []) as J[]).map((l) => [l.fromPropertyId, l.toPropertyId, l.amount]),
    props: m.props as J[],
  };
}

const big = () => [row("X", "2013-01-01"), row("Y", "2015-01-01"), row("Z", "2016-01-01")];
const yes = { surchargeReliefHouse: "yes" };
const no = { surchargeReliefHouse: "no" };
const H = (id: string, acq: string, td: string, sale: string, cost: string, a: J = {}) => mk(id, acq, td, sale, cost, big(), {}, a);
const SPLIT = {
  hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2004-03-01", landAcqMode: "actual", buildingAcqMode: "actual",
  landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", landSplitMode: "actual", landTransferPrice: "600000000",
  buildingTransferPrice: "400000000", standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "200000000",
  acquisitionArea: "100", transferArea: "100",
};

/**
 * SR1225-87 — 완화 가산율(§104⑧) 묶음의 단기 · 분리취득 · 차손. 지금 값을 고정해 가산율 연혁 구분(SR1225-30)의 안전망으로 쓴다.
 * 87a: 완화 대상 주택을 정하는 시행령이 보유 2년 미만을 제외하면 이 조합(단기 + 완화)은 없어진다 — 시행령이 나오면 다시 본다.
 */
describe("SR1225-87 완화 가산율 묶음 — 지금 값 고정", () => {
  it("E1-87a 단기 완화 혼합 — 예→아니오 2,632,560,000 / 역순 2,632,185,000", async () => {
    const a = await multi([H("A", "2026-01-10", "2027-05-20", "2900000000", "900000000", yes), H("B", "2026-02-10", "2027-07-20", "2900000000", "900000000", no)]);
    const b = await multi([H("B", "2026-02-10", "2027-05-20", "2900000000", "900000000", no), H("A", "2026-01-10", "2027-07-20", "2900000000", "900000000", yes)]);
    expect([a.calc, b.calc]).toEqual([2_632_560_000, 2_632_185_000]);
  });
  it("E1-87b 분리취득(토지 2026-02-01) 예 + 단독 아니오 — 정순 508,620,000 / 역순 508,370,000", async () => {
    const A = (td: string) => H("A", "2014-01-01", td, "1000000000", "500000000", { ...yes, ...SPLIT, landAcquisitionDate: "2026-02-01" });
    const a = await multi([A("2027-05-20"), H("B", "2014-01-01", "2027-06-20", "900000000", "500000000", no)]);
    const b = await multi([H("B", "2014-01-01", "2027-05-20", "900000000", "500000000", no), A("2027-06-20")]);
    expect([a.calc, b.calc]).toEqual([508_620_000, 508_370_000]);
  });
  it("E1-87c 분리 완화 차손 + 비완화 + 완화 — 281,870,000, 차손 2억 · 1억이 모두 완화 주택으로", async () => {
    const r = await multi([
      H("A", "2014-01-01", "2027-05-20", "1000000000", "1300000000", { ...yes, ...SPLIT, landAcquisitionPrice: "800000000", buildingAcquisitionPrice: "500000000" }),
      H("B", "2014-01-01", "2027-06-20", "900000000", "500000000", no),
      H("C", "2014-01-01", "2027-07-20", "900000000", "500000000", yes),
    ]);
    expect(r.calc).toBe(281_870_000);
    expect(r.loss).toEqual([["p1", "p3", 200_000_000], ["p1", "p3", 100_000_000]]);
  });
});

/**
 * SR1225-30 — 2021.6.1. 전후로 가산율이 다른 중과 주택을 한 과세기간에 양도하면 가산율별로 따로 계산해 더한다(사용자 결정 Q-16).
 * 4주택 세대: A(2021-05-20 · 3주택 +20%p 시기) · B(2021-07-20 · 3주택 +30%p 시기). 손계산(2021년 누진표):
 *   A 497,500,000 × (40% + 20%) − 25,400,000 = 273,100,000 · B 400,000,000 × (40% + 30%) − 25,400,000 = 254,600,000 → 527,700,000.
 */
describe("SR1225-30 가산율 개정 시행일이 낀 과세기간 — 가산율별로 따로 계산", () => {
  const rB = () => row("B", "2013-01-01");
  const rC = () => row("C", "2015-01-01");
  const rD = () => row("D", "2016-01-01");
  const A = (td = "2021-05-20") => mk("A", "2014-01-01", td, "1000000000", "500000000", [rB(), rC(), rD()]);
  const B = (td = "2021-07-20") => mk("B", "2013-01-01", td, "900000000", "500000000", [rC(), rD()]);
  const a = (td = "2021-05-20") => mk("A", "2014-01-01", td, "500000000", "700000000", [rB(), rC(), rD()]);
  const L = (td = "2021-09-10") => land("L", td, "800000000", "400000000");
  const eraNotices = (w: string[]) => w.filter((x) => x === SURCHARGE_ERA_RATE_SPLIT_NOTICE);

  it("E1-30a 차익 — A→B · B→A 둘 다 527,700,000, 지방 52,770,000, 고지 1건", async () => {
    for (const forms of [[A(), B()], [B(), A()]]) {
      const r = await multi(forms);
      expect(r.calc).toBe(527_700_000);
      expect(r.local).toBe(52_770_000);
      expect(eraNotices(r.warnings)).toHaveLength(1);
      // 완화(§104⑧) 고지는 나오지 않는다
      expect(r.warnings).not.toContain(SURCHARGE_RELIEF_RATE_SPLIT_NOTICE);
    }
  });
  it("E1-30b 짝 — 둘 다 5월 521,050,000 / 둘 다 6.1. 이후 610,800,000, 고지 0", async () => {
    const may = await multi([A(), B("2021-05-31")]);
    const after = await multi([A("2021-06-01"), B()]);
    expect([may.calc, after.calc]).toEqual([521_050_000, 610_800_000]);
    expect(eraNotices([...may.warnings, ...after.warnings])).toHaveLength(0);
  });
  it("E1-30e 짝 — 2020년(가산율 하나)은 두 순서 521,050,000 · 차손 213,750,000, 2021년 하반기 차손 230,300,000 — 통산 키 그대로", async () => {
    const x1 = await multi([A("2020-05-20"), B("2020-07-20")]);
    const x2 = await multi([B("2020-07-20"), A("2020-05-20")]);
    expect([x1.calc, x2.calc]).toEqual([521_050_000, 521_050_000]);
    expect(x1.props.map((p) => p.lossOffsetRateKey)).toEqual(["prog:104-7-3", "prog:104-7-3"]);
    const l2020 = await multi([a("2020-05-20"), B("2020-07-20"), L("2020-09-10")]);
    expect(l2020.calc).toBe(213_750_000);
    expect(l2020.loss).toEqual([["p1", "p2", 200_000_000]]);
    const l2021h2 = await multi([a("2021-06-20"), B(), L()]);
    expect(l2021h2.calc).toBe(230_300_000);
    expect(l2021h2.loss).toEqual([["p1", "p2", 200_000_000]]);
    expect(eraNotices([...x1.warnings, ...l2020.warnings, ...l2021h2.warnings])).toHaveLength(0);
  });
  it("E1-30c 차손 — 5월 차손 2억은 같은 세율이 아니어서 B 106,382,979 · 토지 93,617,021로 나뉜다(영 §167의2①2호), 257,345,105", async () => {
    for (const [forms, from, to] of [[[a(), B(), L()], "p1", "p2"], [[B(), a(), L()], "p2", "p1"]] as const) {
      const r = await multi([...forms]);
      expect(r.calc).toBe(257_345_105);
      expect(r.local).toBe(25_734_510);
      expect(r.loss).toEqual([[from, to, 106_382_979], [from, "p3", 93_617_021]]);
    }
  });
  it("통산 키 — 2021.5.31. 이전 ⑦ 호만 가산율을 붙인다(크로스 표에는 없다)", () => {
    const k = (clause: "104-7-1" | "104-7-3", d: string) =>
      lossOffsetRateKey({ rateClause: clause, appliedRate: 0.6, propertyType: "housing", propertyId: "x", surchargeReliefRate: undefined, transferDate: toDate(d, "transferDate") });
    expect([k("104-7-3", "2021-05-31"), k("104-7-1", "2021-05-31")]).toEqual(["prog:104-7-3:0.2", "prog:104-7-1:0.1"]);
    expect([k("104-7-3", "2021-06-01"), k("104-7-3", "2020-05-20"), k("104-7-3", "2018-04-01")]).toEqual(["prog:104-7-3", "prog:104-7-3", "prog:104-7-3"]);
    expect(crossLossOffsetRateKey("real_estate", k("104-7-3", "2021-05-31"))).toBe("x:re:prog:104-7-3:0.2");
  });
  it("E1-30d 단기 승자도 ⑦ 후보로 판정 — 둘 다 363,150,000, 지방 36,315,000", async () => {
    const sa = () => mk("A", "2020-09-01", "2021-05-20", "1000000000", "700000000", [rB(), rC(), rD()]);
    const sb = () => mk("B", "2020-10-01", "2021-07-20", "900000000", "600000000", [rC(), rD()]);
    for (const forms of [[sa(), sb()], [sb(), sa()]]) {
      const r = await multi(forms);
      expect(r.calc).toBe(363_150_000);
      expect(r.local).toBe(36_315_000);
    }
  });
});

/**
 * SR1225-86 — 지방세법 §103의3⑥2호 단서(동일한 호 합산)는 2020.1.1. 시행(법률 제16855호 부칙 제1조 · 제3조)이다.
 * 2019년 양도분의 지방 기준은 둘 이상의 호에 해당하는 자산을 합산하지 않고 자산마다 큰 세액을 더한다. 국세는 그대로다.
 * 손계산(2018년 누진표): 297,500,000의 2주택 중과와 1년 미만 40% 중 큰 값 123,400,000 + 100,000,000 × 40% = 40,000,000 → 163,400,000 ÷ 10.
 */
describe("SR1225-86 지방세법 §103의3⑥2호 단서 시행 전(2019년 양도)", () => {
  const hs = (n: number) => big().slice(0, n);
  const acqOf = (td: string) => (td < "2019-02-01" ? "2018-05-01" : td < "2019-12-01" ? "2018-11-01" : "2019-05-01");
  const pair = (td: string, n: number) => [
    mk("A", acqOf(td), td, "600000000", "300000000", hs(n)),
    mk("B", acqOf(td), td, "400000000", "300000000", hs(n)),
  ];
  it.each(["2019-01-01", "2019-06-15", "2019-12-31"])("E1-86a %s 2주택 단기 3억 + 1억 — 지방 16,340,000, 국세 173,350,000 그대로", async (td) => {
    const r = await multi(pair(td, 1));
    expect(r.calc).toBe(173_350_000);
    expect(r.local).toBe(16_340_000);
  });
  it("E1-86b 2019-06-15 3주택 — 지방 19,325,000, 국세 213,100,000 그대로", async () => {
    const r = await multi(pair("2019-06-15", 2));
    expect([r.calc, r.local]).toEqual([213_100_000, 19_325_000]);
  });
  it("E1-86c 짝 — 2018-12-31 지방 16,340,000 / 2020-01-01 지방 17,335,000", async () => {
    const before = await multi(pair("2018-12-31", 1));
    const after = await multi(pair("2020-01-01", 1));
    expect([before.local, after.local]).toEqual([16_340_000, 17_335_000]);
  });
  it("E1-86d 비사업용 토지 단기 2건(다주택 아님) — 2019-06-15 지방 16,340,000 · 2020-01-10 지방 17,335,000, 국세 173,350,000", async () => {
    const L = (id: string, acq: string, td: string, sale: string) =>
      mk(id, acq, td, sale, "300000000", [], { isRegulatedArea: false }, { assetKind: "land", isNonBusinessLand: true, acquisitionArea: "100", transferArea: "100" });
    const y2019 = await multi([L("A", "2018-03-01", "2019-06-15", "600000000"), L("B", "2018-03-01", "2019-06-15", "400000000")]);
    const y2020 = await multi([L("A", "2018-09-01", "2020-01-10", "600000000"), L("B", "2018-09-01", "2020-01-10", "400000000")]);
    expect([y2019.calc, y2019.local]).toEqual([173_350_000, 16_340_000]);
    expect([y2020.calc, y2020.local]).toEqual([173_350_000, 17_335_000]);
  });
  it("E1-86e 단건 분리취득(토지 2018-09-01 · 건물 2018-11-01, 2주택, 2019-06-15) — 173,350,000, 지방 17,335,000 그대로(단건에서 두 기준이 갈리는 시료는 찾지 못했다)", async () => {
    const SPLIT2 = {
      hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2018-09-01", landAcqMode: "actual", buildingAcqMode: "actual",
      landAcquisitionPrice: "200000000", buildingAcquisitionPrice: "100000000", landSplitMode: "actual", landTransferPrice: "500000000",
      buildingTransferPrice: "200000000", standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "200000000",
      acquisitionArea: "100", transferArea: "100",
    };
    const s = await runSingle(mk("A", "2018-11-01", "2019-06-15", "700000000", "300000000", [row("X", "2013-01-01")], {}, SPLIT2));
    expect(s.status).toBe(200);
    expect([s.r.calculatedTax, s.r.localIncomeTax]).toEqual([173_350_000, 17_335_000]);
  });
});

/** SR1225-84 — §104⑦ 시행(2018.4.1.) 전 양도는 명부가 없어도 중과 세율군으로 분류하지 않는다(법률 제15225호 부칙 제1조 1호). */
describe("SR1225-84 중과 시행일 전 양도의 세율군", () => {
  const A = (td: string) => H("A", "2010-01-01", td, "1000000000", "500000000");
  const B = (td: string) => H("B", "2013-05-01", td, "900000000", "500000000");
  it("E1-84 2018-03-31 + 2018-03-30, 4주택 — B는 progressive, 채택 none, 270,990,000", async () => {
    const r = await multi([A("2018-03-31"), B("2018-03-30")]);
    expect(r.props.map((p) => p.rateGroup)).toEqual(["progressive", "progressive"]);
    expect(r.method).toBe("none");
    expect(r.calc).toBe(270_990_000);
  });
  it("E1-84b 짝 — 2018-03-31 + 2018-04-10은 뒤 건만 중과, 340,200,000", async () => {
    const r = await multi([A("2018-03-31"), B("2018-04-10")]);
    expect(r.props.map((p) => p.rateGroup)).toEqual(["progressive", "multi_house_surcharge"]);
    expect(r.calc).toBe(340_200_000);
  });
});

/**
 * SR1225-85 — 합산에서 §104⑤1호(전체 누진)가 채택되면 «가산율별로 따로 계산해 더했다» · «이 가산율로 계산했다»가 사실과 다르다.
 * 2027년 2주택: A 예(5억 → 8억, 5/20) + B 아니오(5억 → 5.1억, 6/20) + 일반 토지(6억 → 9억, 7/20).
 * 손계산(2023년 누진표): 1호 535,500,000 × 42% − 35,940,000 = 188,970,000 · 2호 107,985,000 + 2,600,000 + 66,700,000 = 177,285,000.
 */
describe("SR1225-85 §104⑤1호 채택 시 완화 고지 문장", () => {
  it("E1-85 188,970,000(1호) — 합산 고지와 자산별 완화 고지 모두 「비교했으나 · 비교했지만」 문장", async () => {
    const h = () => [row("X", "2013-02-01")];
    const r = await multi([
      mk("A", "2014-01-01", "2027-05-20", "800000000", "500000000", h(), {}, yes),
      mk("B", "2014-01-01", "2027-06-20", "510000000", "500000000", h(), {}, no),
      land("L", "2027-07-20", "900000000", "600000000"),
    ]);
    expect([r.calc, r.method]).toEqual([188_970_000, "general"]);
    const split = r.warnings.filter((w) => w.startsWith("소득세법 §104 ⑧ — 같은 과세기간에 양도한 중과 주택 중 일부만"));
    expect(split).toHaveLength(1);
    expect(split[0]).toContain("가산율별로 따로 계산해 더한 세액(소득세법 §104⑤ 2호)과 비교했으나 과세표준을 모두 합산한 누진세액(같은 항 1호)이 더 커서 그 금액을 적용했습니다.");
    expect(split[0]).not.toContain("이 계산은 과세표준을 합산하지 않고");
    const applied = r.notices.filter((n) => n.id === "surcharge_relief_applied");
    expect(applied).toHaveLength(1);
    expect(applied[0].text).toContain("이 가산율로 계산한 세액과 비교했지만 합산 누진세액이 더 커서 그 금액을 적용했습니다.");
    expect(applied[0].text).not.toContain("이 가산율로 계산했습니다.");
  });
  /**
   * 2021년 4주택 A(5/20, 차익 2천만) · 3주택 B(7/20, 차익 2천만) + 일반 토지(2015 취득, 9/10, 차익 10억).
   * 손계산(2021년 누진표): 토지 장기보유 6년 12% → 880,000,000 · 과세표준 20,000,000 + 20,000,000 + 880,000,000 − 2,500,000 = 917,500,000
   *   → 1호 917,500,000 × 42% − 35,400,000 = 349,950,000.
   */
  it("E1-85b 가산율 연혁 고지(2021년) — 1호가 채택되면(349,950,000) 「비교했으나 … 1호가 더 커서」 문장으로 바꾼다", async () => {
    const r = await multi([
      mk("A", "2014-01-01", "2021-05-20", "520000000", "500000000", [row("B", "2013-01-01"), row("C", "2015-01-01"), row("D", "2016-01-01")]),
      mk("B", "2013-01-01", "2021-07-20", "520000000", "500000000", [row("C", "2015-01-01"), row("D", "2016-01-01")]),
      land("L", "2021-09-10", "1600000000", "600000000"),
    ]);
    expect([r.calc, r.method]).toEqual([349_950_000, "general"]);
    const era = r.warnings.filter((w) => w.startsWith("소득세법 §104 ⑦ — 같은 과세기간에 양도한 중과 주택의 가산율이 양도일에 따라 다릅니다"));
    expect(era).toHaveLength(1);
    expect(era[0]).toContain("가산율별로 따로 계산해 더한 세액(소득세법 §104⑤ 2호)과 비교했으나 과세표준을 모두 합산한 누진세액(같은 항 1호)이 더 커서 그 금액을 적용했습니다.");
    expect(era[0]).not.toContain("이 계산은 과세표준을 합산하지 않고");
    expect(r.warnings).not.toContain(SURCHARGE_ERA_RATE_SPLIT_NOTICE);
  });
  it("E1-85 짝 — 2호가 채택된 시료(2021년)의 가산율 연혁 고지는 종전 문장 그대로", async () => {
    const r = await multi([
      mk("A", "2014-01-01", "2021-05-20", "1000000000", "500000000", [row("B", "2013-01-01"), row("C", "2015-01-01"), row("D", "2016-01-01")]),
      mk("B", "2013-01-01", "2021-07-20", "900000000", "500000000", [row("C", "2015-01-01"), row("D", "2016-01-01")]),
    ]);
    expect(r.method).toBe("groups");
    expect(r.warnings.filter((w) => w === SURCHARGE_ERA_RATE_SPLIT_NOTICE)).toHaveLength(1);
  });
});

/** SR1225-83 — 호별 감면 표(§90① 호별 산정)에 내부 코드(`104-7-3`)가 그대로 나왔다. */
describe("SR1225-83 호별 감면 표의 §104⑦ 라벨", () => {
  it("E1-83 권리 없는 3주택 세대(2020년) — 수용 감면 주택의 호 라벨은 「§104⑦3호」, 라벨에 `104-`가 없다", () => {
    const rates = makeMockRates();
    const D = (s: string) => toDate(s, "transferDate");
    const house = (td: string, reductions: unknown[] = []) =>
      baseTransferInput({
        propertyType: "housing", transferDate: D(td), acquisitionDate: D("2008-01-01"), transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000,
        expenses: 0, isOneHousehold: false, householdHousingCount: 3, isRegulatedArea: true, residencePeriodMonths: 0, annualBasicDeductionUsed: 0, reductions,
      } as Partial<TransferTaxInput>);
    const plainLand = baseTransferInput({
      propertyType: "land", transferDate: D("2020-08-20"), acquisitionDate: D("2010-01-01"), transferPrice: 600_000_000, acquisitionPrice: 300_000_000,
      expenses: 0, isOneHousehold: false, householdHousingCount: 0, isNonBusinessLand: false, annualBasicDeductionUsed: 0,
    } as Partial<TransferTaxInput>);
    const E77 = { type: "public_expropriation", cashCompensation: 1_000_000_000, bondCompensation: 0, businessApprovalDate: D("2013-01-01") };
    const items = [house("2020-03-20", [E77]), house("2020-06-20"), plainLand].map(
      (x, i) => ({ ...x, propertyId: `A${i}`, propertyLabel: `A${i}` }) as unknown as TransferTaxItemInput,
    );
    const r = calculateTransferTaxAggregate({ taxYear: 2020, properties: items, annualBasicDeductionUsed: 0 }, rates);
    const rows = (r.reductionBreakdown ?? []).flatMap((b) => b.clauseRows ?? []);
    expect(rows.map((x) => x.clauseLabel)).toEqual(["§104⑦3호"]);
    expect(rows[0].calculatedTax).toBe(582_510_000);
  });
  it("라벨 규칙 — 권리를 센 세대는 2호 · 4호, 가산율로 갈린 버킷은 구분을 붙이고, 모르는 코드는 「호 미상」", () => {
    const e = (key: string) => ({ key, tax: 0, taxBase: 0 });
    expect(clauseLabelOf(e("104-7-1"), "104-7-1")).toBe("§104⑦1호");
    expect(clauseLabelOf(e("104-7-1"), "right:104-7-1")).toBe("§104⑦2호");
    expect(clauseLabelOf(e("104-7-3"), "right:104-7-3")).toBe("§104⑦4호");
    expect(clauseLabelOf(e("104-1-2+104-7-3|0.6"), "104-1-2+104-7-3|0.6")).toBe("§104①2호·§104⑦3호 (60%)");
    expect(clauseLabelOf(e("104-7-3"), "relief:104-7-3")).toBe("§104⑦3호 · 완화 가산율");
    expect(clauseLabelOf(e("104-7-3"), "era:right:104-7-3")).toBe("§104⑦4호 · 2021.5.31. 이전 가산율");
    expect(clauseLabelOf(e("104-9-9"), "104-9-9")).toBe("호 미상");
  });
});
