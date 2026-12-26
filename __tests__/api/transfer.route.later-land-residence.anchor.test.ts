/**
 * 나중에 취득한 부수토지의 거주요건 · 함께 양도 겸용의 부수토지 비과세 — 화면 경로(④ → ⑫⑭ → 엔진).
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md`(§4-2 케이스 매트릭스 · §6 anchor 목록).
 *
 * 성공 기준: **같은 사실이면 함께 양도의 자산 결과 = 단건 결과**이고 자산을 넣는 순서가 세액을 바꾸지 않는다.
 * 짝 토지는 양도차익 0원이라 산출세액이 그대로 겸용주택의 세액이다.
 *
 * `landWasRegulatedAtAcquisition`(토지 취득일 기준 조정대상지역)은 법정동코드가 없는 요청(함께 양도 둘째 자산 · 주소만 입력한 자산)에서 판정에 쓰인다 —
 * ④(`transfer-later-land-regulated.ts`)가 그 자산의 소재지와 토지(카드) 취득일로 싣는다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { HOUSE, LAND, MIX, blockedFields, count, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

/** 마포 아현 — 2016.11.3.부터 조정대상지역, 2023.1.5. 해제 */
const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
/** 춘천 봉의 — 지정 이력 없음 */
const CHUNCHEON = { regionCode: "5111010100", addressJibun: "강원특별자치도 춘천시 봉의동 1-1" };

/** 건물 취득일 `b` · 토지 취득일 `l`(별개 취득) · 양도 9억 · 거주 0 */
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

/** 단건 · 함께 양도 겸용 첫째 · 둘째. `patch`는 화면 경로가 아닌 값(단서 사유 등)을 API 본문에 넣는다. */
async function threeWays(mix: J, opts: { landAddress?: J; patch?: (body: J) => void } = {}) {
  const land = LAND(opts.landAddress ?? {});
  const forms = {
    single: mkForm({ assets: [MIX(mix)], n: 0 }),
    first: mkForm({ assets: [MIX(mix), land], n: 0 }),
    second: mkForm({ assets: [land, MIX(mix)], n: 0 }),
  };
  const out = {} as Record<Orders, Awaited<ReturnType<typeof run>>>;
  for (const k of ["single", "first", "second"] as const) {
    expect(blockedFields(forms[k]), k).toEqual([]);
    out[k] = await run(forms[k], opts.patch);
  }
  return out;
}

const taxes = (r: Record<Orders, { tax: number }>) => ({ single: r.single.tax, first: r.first.tax, second: r.second.tax });
const all = (v: number) => ({ single: v, first: v, second: v });

const LATER_LAND_RESIDENCE_NOTICE = "국유지 불하 회신";
const DIRECT_MONTHS_NOTICE = "거주 시점을 알 수 없";

describe("함께 양도 겸용 — 토지 카드는 주택의 판정을 따른다(②)", () => {
  it("T1 B: 토지 먼저(2005)·건물 2019 조정 · 거주 0 → 세 경로 87,266,722", async () => {
    expect(taxes(await threeWays(SEP("2019-03-01", "2005-01-04")))).toEqual(all(87_266_722));
  }, 60_000);

  it("T2 A: 토지 2019(조정)·건물 2023(해제) · 거주 0 → 세 경로 0(종전 첫째 64,292,295)", async () => {
    expect(taxes(await threeWays({ ...MAPO, ...SEP("2023-06-01", "2019-03-15") }, { landAddress: MAPO }))).toEqual(all(0));
  }, 60_000);

  it("T3 E: 건물 2019(조정)·토지 2023(해제) · 거주 0 → 세 경로 111,932,131", async () => {
    expect(taxes(await threeWays({ ...MAPO, ...SEP("2019-03-15", "2023-06-01") }, { landAddress: MAPO }))).toEqual(all(111_932_131));
  }, 60_000);
});

describe("함께 양도 둘째 겸용 — 지역은 그 자산의 것(①)", () => {
  it("T4 M: 춘천 겸용(같은 날 2019) · 첫 자산 마포 나대지 → 세 경로 0(종전 둘째 23,542,430)", async () => {
    const r = await threeWays({ ...CHUNCHEON, acquisitionDate: "2019-03-15", actualSalePrice: "900000000" }, { landAddress: MAPO });
    expect(taxes(r)).toEqual(all(0));
  }, 60_000);
});

describe("나중에 취득한 부수토지의 거주요건(ㄱ)", () => {
  /** 마포 · 건물 2015(17.8.2. 전 — 거주요건 없음) · 토지 2019-03-15(조정) */
  const D = (o: J = {}) => ({ ...MAPO, ...SEP("2015-03-15", "2019-03-15", o) });

  it("T5 D0: 거주 0 → 토지분 과세, 세 경로 64,292,295", async () => {
    const r = await threeWays(D(), { landAddress: MAPO });
    expect(taxes(r)).toEqual(all(64_292_295));
    for (const k of ["single", "first", "second"] as const) {
      expect(r[k].warnings.filter((w) => w.includes(LATER_LAND_RESIDENCE_NOTICE)), k).toHaveLength(1);
    }
    expect(r.single.result.housingPart.laterLandExemptExcluded).toBe(true);
    expect(r.single.result.housingPart.laterLandExclusionCause).toBe("residence");
  }, 60_000);

  it("T9 D36: 직접 입력 36개월 → 비과세 + 「거주 시점을 알 수 없음」 확인 필요 고지", async () => {
    const r = await threeWays(D({ residencePeriodMonthsAsset: "36" }), { landAddress: MAPO });
    expect(taxes(r)).toEqual(all(0));
    for (const k of ["single", "first", "second"] as const) {
      expect(r[k].warnings.filter((w) => w.includes(DIRECT_MONTHS_NOTICE)), k).toHaveLength(1);
    }
  }, 60_000);

  it("T6: 거주 36개월이 전부 토지 취득 전(구간) → 토지분 과세", async () => {
    const interval = { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2015-04-01", moveOutDate: "2018-04-01" }] };
    const r = await threeWays(D(interval), { landAddress: MAPO });
    // D0(64,292,295)와의 차 8,028,197 = 주택 토지분 150,905,953 × (표2 보유 28% − 표1 14%) × 38% — 주택 거주 3년이라 표2 대상(R14), 거주분은 토지 보유 중 0.
    expect(taxes(r)).toEqual(all(56_264_098));
    expect(r.single.result.housingPart.laterLandExclusionCause).toBe("residence");
  }, 60_000);
});

describe("T10 유지 가드 — 나중 토지 거주요건이 걸리지 않거나 면제", () => {
  const MAPO_D = (o: J = {}) => ({ ...MAPO, ...SEP("2015-03-15", "2019-03-15", o) });
  const proviso = (reason: string, extra: J = {}) => (body: J) => {
    body.oneHouseExemptionProviso = { reason, ...extra };
  };
  const single = async (mix: J, patch?: (b: J) => void) => (await run(mkForm({ assets: [MIX(mix)], n: 0 }), patch)).tax;

  it("비조정(춘천) 나중 토지 → 세 경로 0", async () => {
    const r = await threeWays(
      { ...CHUNCHEON, ...SEP("2015-03-15", "2019-03-15") },
      { landAddress: CHUNCHEON },
    );
    expect(taxes(r)).toEqual(all(0));
  }, 60_000);

  it("토지 2017-08-02(경과규정) → 0 · 2017-08-03 → 토지분 과세", async () => {
    expect(await single({ ...MAPO, ...SEP("2015-03-15", "2017-08-02") })).toBe(0);
    expect(await single({ ...MAPO, ...SEP("2015-03-15", "2017-08-03") })).toBeGreaterThan(0);
  }, 60_000);

  it("수용: 사업인정 고시일 전 취득 토지 → 0 · 고시일 뒤 취득 토지 → 과세", async () => {
    const before = proviso("expropriation", { businessApprovalDate: "2020-01-01", expropriationDate: "2026-06-10" });
    const after = proviso("expropriation", { businessApprovalDate: "2018-01-01", expropriationDate: "2026-06-10" });
    const r = await threeWays(MAPO_D(), { landAddress: MAPO, patch: before });
    expect(taxes(r)).toEqual(all(0));
    const r2 = await threeWays(MAPO_D(), { landAddress: MAPO, patch: after });
    expect(taxes(r2)).toEqual(all(64_292_295));
  }, 60_000);

  it("상생임대 → 0", async () => {
    const winWin = (body: J) => {
      body.winWinRentalHouse = { winWinContractDate: "2022-01-10", increaseRatePct: 3, priorLeaseMonths: 24, winWinLeaseMonths: 24 };
    };
    expect(await single(MAPO_D(), winWin)).toBe(0);
  }, 60_000);

  it("부득이한 사유(3호 · 1년 거주) → 토지분도 0", async () => {
    expect(await single(MAPO_D({ residencePeriodMonthsAsset: "12" }), proviso("unavoidable"))).toBe(0);
  }, 60_000);

  it("5호(계약금 지급일 무주택) → 주택은 비과세, 나중 토지는 과세", async () => {
    // 건물 2019-03-15(조정 — 5호로 거주 면제) · 토지 2021-03-15(조정)
    const mix = { ...MAPO, ...SEP("2019-03-15", "2021-03-15") };
    const p = proviso("pre_designation_contract", { preContractNoHouse: true });
    const r = await threeWays(mix, { landAddress: MAPO, patch: p });
    expect(r.single.result.housingPart.laterLandExclusionCause).toBe("residence");
    expect(r.single.tax).toBeGreaterThan(0);
    expect(r.first.tax).toBe(r.single.tax);
    expect(r.second.tax).toBe(r.single.tax);
  }, 60_000);
});

/** 건물 2015-03-15 · 토지 2019-03-15 별개 취득 주택 — 토지분 차익 6,000만(양도 9억 · 기준시가 안분 2:3) */
const SEP_HOUSE = HOUSE({
  acquisitionDate: "2015-03-15", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2019-03-15", actualSalePrice: "900000000",
  landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", standardPricePerSqmAtTransfer: "2000000", acquisitionArea: "100",
  transferArea: "100", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000",
});

describe("T7 별개 취득 주택(단건 · 함께 양도 두 순서)", () => {
  it("토지분만 과세 — (6,000만 − 장특 14% − 기본공제 250만) × 15% − 126만 = 6,105,000, 자산 순서 무관", async () => {
    const single = await run(mkForm({ assets: [SEP_HOUSE], n: 0 }));
    const first = await run(mkForm({ assets: [SEP_HOUSE, LAND()], n: 0 }));
    // 함께 양도 둘째는 화면이 법정동코드를 보내지 않는다 — ④가 토지 취득일의 판정값을 싣는다
    const second = await run(mkForm({ assets: [LAND(), SEP_HOUSE], n: 0 }));
    expect(second.body.companionAssets[0].landWasRegulatedAtAcquisition).toBe(true);
    expect([single.tax, first.tax, second.tax]).toEqual([6_105_000, 6_105_000, 6_105_000]);
    expect(single.result.splitDetail.laterLandExemptCause).toBe("residence");
  }, 60_000);
});

/** 주택 2015-03-15(일괄 취득) + 함께 양도 부수토지 카드 — 카드 차익 2억 */
const cardRun = async (house: J = {}, landDate = "2019-03-15") => {
  const h = HOUSE({ acquisitionDate: "2015-03-15", actualSalePrice: "600000000", buildingFootprintArea: "100", ...house });
  const l = LAND({ landNature: "appurtenant", acquisitionDate: landDate, actualSalePrice: "300000000" });
  const f = mkForm({ assets: [h, l], n: 0 });
  expect(blockedFields(f)).toEqual([]);
  return run(f);
};

describe("T8 부수토지 카드(F-13)", () => {
  it("나중 토지 · 거주 0 → 카드만 과세 (2억 − 장특 14% − 250만) × 38% − 1,994만 = 44,470,000", async () => {
    const r = await cardRun();
    expect(r.tax).toBe(44_470_000);
    expect(count(r.warnings, LATER_LAND_RESIDENCE_NOTICE)).toBe(1);
  }, 60_000);

  it("거주 36개월이 전부 토지 취득 전(구간) → 과세 · 주택 거주 3년이라 표2 보유분 28% = 34,085,000", async () => {
    const r = await cardRun({ residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2015-04-01", moveOutDate: "2018-04-01" }] });
    expect(r.tax).toBe(34_085_000);
    expect(count(r.warnings, LATER_LAND_RESIDENCE_NOTICE)).toBe(1);
  }, 60_000);

  it("가드: 직접 입력 36개월 → 비과세 + 확인 필요 · 같은 날 · 2017-08-02 취득 토지 → 비과세", async () => {
    const direct = await cardRun({ residencePeriodMonthsAsset: "36" });
    expect(direct.tax).toBe(0);
    expect(count(direct.warnings, DIRECT_MONTHS_NOTICE)).toBe(1);
    for (const d of ["2015-03-15", "2017-08-02"]) expect((await cardRun({}, d)).tax, d).toBe(0);
  }, 60_000);
});
