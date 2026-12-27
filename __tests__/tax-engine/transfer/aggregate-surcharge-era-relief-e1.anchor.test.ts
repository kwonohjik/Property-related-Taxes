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
