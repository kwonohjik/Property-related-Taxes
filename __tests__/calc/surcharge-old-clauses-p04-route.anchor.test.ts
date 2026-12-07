/**
 * anchor — P-04-a 구 §167의10①5호 요양급여 게이트(MHS2612-MS-10) · §155④3호 2019.2.12. 시행일 게이트(MHS2612-MS-11).
 * 계산기 단건 route(폼 → ④ → ⑫ → ⑭ → 엔진). 시료: 강남 2주택(양도 주택 2015-01-01 · 부모 서초 2012-01-01 counterpart_side) · 동거봉양.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import {
  preloadTaxRates,
  loadFallbackTransferRates,
} from "@/lib/db/tax-rates";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { callMultiTransferTaxAPI } from "@/lib/calc/multi-transfer-tax-api";
import type { MultiTransferFormData } from "@/lib/stores/multi-transfer-tax-store";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import { toDate } from "@/lib/api/date-coerce";
import {
  PARENTAL_CARE_AGE_CARE_BENEFIT_BEFORE_3HO_REASON,
} from "@/lib/tax-engine/one-house/parental-care-age";
import { observeCase, buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { POST as MENU } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

type Form = ReturnType<typeof createDefaultTransferFormData>;
type Obj = Record<string, unknown>;
type Age = "over_60" | "care_benefit" | "none";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";

const PARENT: HouseEntry = {
  id: "parent",
  region: "capital",
  regionCode: SEOCHO,
  acquisitionDate: "2012-01-01",
  officialPrice: "300000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
  mergeOrigin: "counterpart_side",
} as unknown as HouseEntry;

function form(o: { age: Age; transferDate: string; merge: string; price: string; acqPrice: string; acq?: string }): Form {
  const f = createDefaultTransferFormData();
  f.assets[0] = {
    ...f.assets[0],
    assetKind: "housing",
    acquisitionDate: o.acq ?? "2015-01-01",
    fixedAcquisitionPrice: o.acqPrice,
    regionCode: GANGNAM,
    addressJibun: "서울특별시 강남구 역삼동 1",
    residenceInputMode: "direct",
  } as typeof f.assets[0];
  return Object.assign(f, {
    isOneHousehold: true,
    transferDate: o.transferDate,
    contractTotalPrice: o.price,
    residencePeriodMonths: "0",
    householdHousingCount: "2",
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: false,
    houses: [PARENT],
    householdNoPresaleRightsConfirmed: true,
    parentalCareMergeDate: o.merge,
    parentalCareParentAge: o.age,
    isFirstTransferredInMerge: true,
  });
}

async function bodyOf(send: () => Promise<unknown>): Promise<Obj> {
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as Response;
    }),
  );
  await send().catch(() => undefined);
  vi.unstubAllGlobals();
  return body as Obj;
}

type Out = { isExempt: boolean; totalTax: number; type: string; exclusion: string[]; warnings: string[]; suspended: boolean };
async function single(f: Form): Promise<Out> {
  const res = await SINGLE(
    new NextRequest("http://l/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(await bodyOf(() => callTransferTaxAPI(f))),
    }),
  );
  const json = (await res.json()) as { data: { result: Obj } };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  const r = json.data.result;
  const det = r.multiHouseSurchargeDetail as { surchargeType?: string; warnings?: string[]; exclusionReasons?: { type: string }[] } | undefined;
  const ev = r.multiHouseSurchargeEvaluation as { surchargeType?: string; exclusionReasons?: { type: string }[] } | undefined;
  return {
    isExempt: r.isExempt as boolean,
    totalTax: r.totalTax as number,
    type: String(det?.surchargeType ?? ev?.surchargeType),
    exclusion: (ev?.exclusionReasons ?? det?.exclusionReasons ?? []).map((x) => x.type),
    warnings: [...((r.warnings as string[] | undefined) ?? []), ...(det?.warnings ?? [])],
    suspended: Boolean(r.isSurchargeSuspended),
  };
}
async function multiTotal(f: Form): Promise<number> {
  const mf = {
    taxYear: Number(f.transferDate.slice(0, 4)),
    annualBasicDeductionUsed: "0",
    basicDeductionAllocation: "EARLIEST_TRANSFER",
  } as MultiTransferFormData;
  const body = await bodyOf(() =>
    callMultiTransferTaxAPI(mf, [{ propertyId: "p1", propertyLabel: "p1", form: f, completionPercent: 100 }]),
  );
  const res = await MULTI(
    new NextRequest("http://l/api/calc/transfer/multi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as { data: { totalTax: number } };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data.totalTax;
}

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async (_t: unknown, d: unknown) =>
      loadFallbackTransferRates(d instanceof Date ? d : toDate("2022-03-02", "transferDate")) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(() => vi.unstubAllGlobals());

/** MS-11 시료 — 양도가 5억 · 취득가 3억 · 동거봉양 2018-06-01 */
const m11 = (age: Age, t: string) => form({ age, transferDate: t, merge: "2018-06-01", price: "500000000", acqPrice: "300000000" });
/** MS-10 시료 — 양도가 15억 · 취득가 5억 · 동거봉양 2019-06-01 */
const m10 = (age: Age, t: string, over: Partial<Parameters<typeof form>[0]> = {}) =>
  form({ age, transferDate: t, merge: "2019-06-01", price: "1500000000", acqPrice: "500000000", ...over });
const NOTICE_KEY = "요양급여를 받는 60세 미만 갈래가 없어 중과 배제를 적용하지 않았습니다";
const noticeCount = (o: Out) => new Set(o.warnings.filter((w) => w.includes(NOTICE_KEY))).size;

describe("계산기 시료 ⑧ 전제 — 화면에서 도달 가능한 폼", () => {
  it("m11·m10 시료는 0·1단계 collectStepIssues 오류가 없다", () => {
    for (const f of [m11("care_benefit", "2018-12-01"), m10("care_benefit", "2021-06-01")]) {
      for (const step of [0, 1]) {
        expect(collectStepIssues(step, f).map((i) => i.message), `step ${step}`).toEqual([]);
      }
    }
  });
});

describe("MHS2612-MS-11 §155④3호 2019.2.12. 시행일 게이트 — 계산기 단건·다건", () => {
  it("11-1 none 2018-12-01(대조) — 2주택 중과 82,940,000", async () => {
    expect(await single(m11("none", "2018-12-01"))).toMatchObject({ isExempt: false, totalTax: 82_940_000, type: "multi_house_2" });
  });
  it("11-2 over_60 2018-12-01 — 비과세 0(양성 짝)", async () => {
    expect(await single(m11("over_60", "2018-12-01"))).toMatchObject({ isExempt: true, totalTax: 0 });
  });
  it("11-3 care_benefit 2018-12-01 — 비과세 불성립 · 2주택 중과 82,940,000 (수정 전 비과세 0) · 단건 = 다건", async () => {
    expect(await single(m11("care_benefit", "2018-12-01"))).toMatchObject({ isExempt: false, totalTax: 82_940_000, type: "multi_house_2" });
    expect(await multiTotal(m11("care_benefit", "2018-12-01"))).toBe(82_940_000);
  });
  it("11-4 care_benefit 2019-02-11 — 경계 음성 82,940,000", async () => {
    expect(await single(m11("care_benefit", "2019-02-11"))).toMatchObject({ isExempt: false, totalTax: 82_940_000 });
  });
  it("11-5 care_benefit 2019-02-12 — 경계 양성 비과세 0", async () => {
    expect(await single(m11("care_benefit", "2019-02-12"))).toMatchObject({ isExempt: true, totalTax: 0 });
  });
});

describe("MHS2612-MS-10 구 §167의10①5호 요양급여 게이트 — 계산기 단건·다건", () => {
  it("10-1 none 2021-06-01(대조) — 641,355,000", async () => {
    expect(await single(m10("none", "2021-06-01"))).toMatchObject({ totalTax: 641_355_000, type: "multi_house_2" });
  });
  it("10-2 over_60 2021-06-01 — 구 5호 배제 125,840,000 · 설명 없음(양성 짝)", async () => {
    const o = await single(m10("over_60", "2021-06-01"));
    expect(o).toMatchObject({ totalTax: 125_840_000, exclusion: ["parental_care_merge"] });
    expect(noticeCount(o)).toBe(0);
  });
  it("10-3 care_benefit 2021-06-01 — 구 5호 배제 아님 · 2주택 중과 234,410,000(+108,570,000) · 설명 1건 · 단건 = 다건", async () => {
    const o = await single(m10("care_benefit", "2021-06-01"));
    expect(o).toMatchObject({ isExempt: false, totalTax: 234_410_000, type: "multi_house_2", exclusion: [] });
    expect(noticeCount(o)).toBe(1);
    expect(o.warnings.join("\n")).toContain(MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD);
    expect(await multiTotal(m10("care_benefit", "2021-06-01"))).toBe(234_410_000);
  });
  it("10-5 care_benefit 2022-06-01(보유 2년 이상) — 한시 유예 true · 세액 49,511,000 불변 · 설명 없음(결론 같음)", async () => {
    const o = await single(m10("care_benefit", "2022-06-01"));
    expect(o).toMatchObject({ totalTax: 49_511_000, suspended: true });
    expect(noticeCount(o)).toBe(0);
  });
  it("10-6 care_benefit 2023-02-27(구 호 마지막 날) — 유예 true · 47,245,000", async () => {
    expect(await single(m10("care_benefit", "2023-02-27"))).toMatchObject({ totalTax: 47_245_000, suspended: true });
  });
  it("10-7 care_benefit 2023-03-01(경계 대조) — 15호·§155④ 배제 47,245,000 불변", async () => {
    const o = await single(m10("care_benefit", "2023-03-01"));
    expect(o).toMatchObject({ totalTax: 47_245_000, exclusion: ["parental_care_merge"] });
    expect(noticeCount(o)).toBe(0);
  });
  it("10-8 care_benefit 2019-02-12(전액 비과세) — 세액 0 불변(계산기 결과는 그대로 · 판정 메뉴 표지·설명은 P-04-V4 (나)로 화면이 처리)", async () => {
    expect(await single(m11("care_benefit", "2019-02-12"))).toMatchObject({ isExempt: true, totalTax: 0 });
  });
});

describe("MHS2612-MS-11 판정 메뉴 — 1주택 판정 사유·결론", () => {
  const judgment = (age: Age, transferDate: string): RulingCase => ({
    id: "P04a-menu",
    docNo: "",
    docDate: "",
    basis: "current",
    today: "2026-10-11",
    summary: "probe",
    bucket: "match",
    form: {
      isOneHousehold: true,
      transferDate,
      contractTotalPrice: "500000000",
      parentalCareMergeDate: "2018-06-01",
      parentalCareParentAge: age,
      isFirstTransferredInMerge: true,
      asset: { assetKind: "housing", acquisitionDate: "2012-05-15" },
      houses: [{ id: "parent", region: "capital", acquisitionDate: "2000-05-15", mergeOrigin: "counterpart_side" }],
    } as never,
  });
  it("11-6 care_benefit 2018-12-01 — 과세 · unmet 155-4 + 새 사유(끝 문장 「60세 이상」 갈래를 고르세요)", async () => {
    const o = await observeCase(judgment("care_benefit", "2018-12-01"));
    expect(o.isExempt).toBe(false);
    expect(o.appliedExceptions).not.toContain("155-4-parental-care-merge");
    expect(o.unmetReasons["155-4-parental-care-merge"]).toContain(PARENTAL_CARE_AGE_CARE_BENEFIT_BEFORE_3HO_REASON);
  });
  it("11-7 care_benefit 2019-02-11 — 과세(경계 음성)", async () => {
    expect((await observeCase(judgment("care_benefit", "2019-02-11"))).isExempt).toBe(false);
  });
  it("11-8 care_benefit 2019-02-12 — 비과세 유지(경계 양성) · over_60 2018-12-01도 비과세(양성 짝)", async () => {
    const o = await observeCase(judgment("care_benefit", "2019-02-12"));
    expect(o.isExempt).toBe(true);
    expect(o.appliedExceptions).toContain("155-4-parental-care-merge");
    expect((await observeCase(judgment("over_60", "2018-12-01"))).isExempt).toBe(true);
  });
});

// 판정 메뉴(다주택 중과) route — 계산기와 같은 runMultiHouseSurchargeStep, 메뉴 채널(headline·simulation·narrative.checks)
describe("MHS2612-MS-10·MS-11 다주택 중과 판정 메뉴 route", () => {
  const menuCase = (o: { age: Age; transferDate: string; price: string; acq?: string }): RulingCase =>
    ({
      id: "P04a-surcharge-menu",
      docNo: "",
      docDate: "",
      basis: "current",
      today: "2026-10-11",
      summary: "probe",
      bucket: "match",
      form: {
        isOneHousehold: true,
        transferDate: o.transferDate,
        contractTotalPrice: o.price,
        parentalCareMergeDate: o.price === "500000000" ? "2018-06-01" : "2019-06-01",
        parentalCareParentAge: o.age,
        isFirstTransferredInMerge: true,
        asset: {
          assetKind: "housing",
          acquisitionDate: o.acq ?? "2015-01-01",
          regionCode: GANGNAM,
          residencePeriodMonthsAsset: "0",
        },
        houses: [{ id: "parent", regionCode: SEOCHO, officialPrice: "300000000", acquisitionDate: "2012-01-01", mergeOrigin: "counterpart_side" }],
      } as never,
    }) as RulingCase;
  async function menu(o: Parameters<typeof menuCase>[0]) {
    const sim = { acquisitionPrice: o.price === "500000000" ? 300_000_000 : 500_000_000, expenses: 0 };
    const res = await MENU(
      new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
        method: "POST",
        headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify({ ...buildMultiHouseSurchargeApiBody(buildCaseForm(menuCase(o))), simulation: sim }),
      }),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = (await res.json()) as any;
    expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
    return json.data;
  }
  const sims = (d: { simulation?: { status: string; withSurcharge: { totalTax: number; isExempt?: boolean }; withoutSurcharge: { totalTax: number } } }) => {
    if (d.simulation?.status !== "computed") throw new Error(JSON.stringify(d.simulation));
    return d.simulation;
  };
  it("10-3m care_benefit 2021-06-01 — 메뉴 2주택 중과 234,410,000 · 비중과 125,840,000 · 설명 1건", async () => {
    const d = await menu({ age: "care_benefit", transferDate: "2021-06-01", price: "1500000000" });
    expect(d.headline.result.surchargeType).toBe("multi_house_2");
    expect([sims(d).withSurcharge.totalTax, sims(d).withoutSurcharge.totalTax]).toEqual([234_410_000, 125_840_000]);
    expect(d.headline.narrative.checks.filter((w: string) => w.includes(NOTICE_KEY))).toHaveLength(1);
  });
  it("10-4 care_benefit 2021-03-01 · 양도 주택 취득 2019-05-01(보유 2년 미만) — 531,630,000 · 비중과 421,905,000 / over_60 짝은 구 5호 배제 421,905,000", async () => {
    const d = await menu({ age: "care_benefit", transferDate: "2021-03-01", price: "1500000000", acq: "2019-05-01" });
    expect(d.headline.result.surchargeType).toBe("multi_house_2");
    expect([sims(d).withSurcharge.totalTax, sims(d).withoutSurcharge.totalTax]).toEqual([531_630_000, 421_905_000]);
    const pair = await menu({ age: "over_60", transferDate: "2021-03-01", price: "1500000000", acq: "2019-05-01" });
    expect(sims(pair).withSurcharge.totalTax).toBe(421_905_000);
  });
  it("11-3m·11-4m care_benefit 2018-12-01 · 2019-02-11 — 메뉴 82,940,000 (비중과 52,855,000 · 54,527,000 — 양도일별 세율표)", async () => {
    for (const [t, without] of [["2018-12-01", 52_855_000], ["2019-02-11", 54_527_000]] as const) {
      const d = await menu({ age: "care_benefit", transferDate: t, price: "500000000" });
      expect(d.headline.result.surchargeType, t).toBe("multi_house_2");
      expect([sims(d).withSurcharge.totalTax, sims(d).withoutSurcharge.totalTax], t).toEqual([82_940_000, without]);
    }
  });
  it("10-8m care_benefit 2019-02-12(전액 비과세) — 응답 불변: headline 2주택 중과 · 세액 0 · MS-10 설명(narrative.checks) 1건. 표지·설명은 화면이 숨긴다(P-04-V4 (나) — `surcharge-exempt-display-p04v4.ui.test.tsx`)", async () => {
    const d = await menu({ age: "care_benefit", transferDate: "2019-02-12", price: "500000000" });
    expect(d.exemption.judgment.isExempt).toBe(true);
    expect(d.headline.result.surchargeType).toBe("multi_house_2");
    expect([sims(d).withSurcharge.totalTax, sims(d).withoutSurcharge.totalTax]).toEqual([0, 0]);
    expect(d.headline.narrative.checks.filter((w: string) => w.includes(NOTICE_KEY))).toHaveLength(1);
  });
});
