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
import { runMulti } from "../../calc/_helpers/single-multi-route-parity";
import { SURCHARGE_ERA_RATE_SPLIT_NOTICE } from "@/lib/tax-engine/transfer-surcharge-relief";
import { SURCHARGE_RELIEF_RATE_SPLIT_NOTICE } from "@/lib/tax-engine/transfer-surcharge-relief";
import { lossOffsetRateKey } from "@/lib/tax-engine/loss-offset-rate-key";
import { toDate } from "@/lib/api/date-coerce";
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
