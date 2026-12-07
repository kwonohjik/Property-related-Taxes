/**
 * anchor — MHS2612-MS-04: 양도세 계산기 route에서 주택 1 + 조합원입주권·분양권 세대(그리고 토지 먼저 함께 양도 묶음)의
 * 한시 유예 나·다목이 엔진에 닿는다 (P-06 §5.2 C1·C2·C4~C7).
 *
 * 폼 → ④ `callTransferTaxAPI`(본문 가로채기) → route(⑫⑭) → 엔진. 판정은 route를 통과시켜 본다(`feedback_leaf_anchor_skips_zod_layer`).
 * C1·C2·C4는 프로덕션 fallback 세율, C5~C7은 `makeMockRates()`(G1 토지 먼저 시료와 같은 세율)다 — 세액 축이 다르다(P-06-V8).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectGracePeriodIssues } from "@/lib/calc/transfer-tax-validate-surcharge-axis";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { HOUSE, LAND, form as g1Form, aggOf } from "../calc/_helpers/g1-reverse-appurtenant-fixtures";
import { runCalc } from "../calc/_helpers/redev-one-house-route";

type Form = ReturnType<typeof createDefaultTransferFormData>;
type Obj = Record<string, unknown>;

const TRANSFER_DATE = "2026-07-01";
const GANGNAM = "1168010100";
const DA = { contractDate: "2026-04-01", isLandPermitTarget: false, depositReceiptConfirmed: true };

const ROW: HouseEntry = {
  id: "h2",
  region: "capital",
  regionCode: GANGNAM,
  acquisitionDate: "2012-01-01",
  officialPrice: "300000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
};
const PRESALE: PresaleRightEntry = { id: "r1", type: "presale_right", acquisitionDate: "2022-01-01", region: "capital" };
const SUCCESSOR: PresaleRightEntry = { id: "r1", type: "redevelopment_right", acquisitionDate: "2022-01-01", region: "capital", memberOrigin: "successor" };

/** 강남 양도 주택(2015 취득) · 8억 양도 · 3억 취득 — `others`는 명부 주택, `rights`는 세대 권리. */
function form(others: number, rights: PresaleRightEntry[], gracePeriod: Form["gracePeriod"] | undefined = DA): Form {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "300,000,000", regionCode: GANGNAM, addressJibun: "서울특별시 강남구 역삼동 1" };
  return Object.assign(f, {
    transferDate: TRANSFER_DATE,
    contractTotalPrice: "800,000,000",
    residencePeriodMonths: "0",
    householdHousingCount: String(others + 1),
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: true,
    houses: Array.from({ length: others }, (_, i) => ({ ...ROW, id: `h${i + 2}` })),
    presaleRights: rights,
    ...(gracePeriod ? { gracePeriod } : {}),
  });
}

async function bodyOf(f: Form): Promise<Obj> {
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as Response;
    }),
  );
  await callTransferTaxAPI(f).catch(() => undefined);
  vi.unstubAllGlobals();
  return body as Obj;
}
async function single(f: Form) {
  const body = await bodyOf(f);
  const res = await SINGLE(new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
  const r = ((await res.json()) as { data: { result: { totalTax: number; determinedTax?: number; multiHouseSurchargeEvaluation?: { isSurchargeSuspended?: boolean; surchargeSuspensionClause?: string; countedRightCount?: number } } } }).data.result;
  return { body, totalTax: r.totalTax, ev: r.multiHouseSurchargeEvaluation };
}

afterEach(() => vi.unstubAllGlobals());

describe("MS-04 계산기 route — 1+권리 세대 (C1·C2·C4)", () => {
  beforeEach(() => {
    vi.mocked(preloadTaxRates).mockImplementation(
      async () => loadFallbackTransferRates(new Date(TRANSFER_DATE)) as Awaited<ReturnType<typeof preloadTaxRates>>,
    );
  });

  it("C4 [대조] 2주택 · 다목 → 유예 (gracePeriod 실림) · 다목 없는 2주택보다 낮다", async () => {
    const withGp = await single(form(1, []));
    const noGp = await single(form(1, [], null as never));
    expect(withGp.body.gracePeriod).toEqual(DA);
    expect(withGp.totalTax).toBeLessThan(noGp.totalTax);
  });

  it("C1 1+분양권 · 다목 → ④가 gracePeriod를 싣고 세액이 2주택 유예(C4)와 같다 · 다목 없으면 더 크다", async () => {
    const c4 = await single(form(1, []));
    const c1 = await single(form(0, [PRESALE]));
    const noGp = await single(form(0, [PRESALE], null as never));
    expect(c1.body.gracePeriod).toEqual(DA);
    expect(c1.totalTax).toBe(c4.totalTax);
    // MHS2612-MS-04 — 세액 동치만으론 엔진이 2주택 호를 골라도 통과한다 — 1+권리 세대의 호·유예 echo까지 고정(절대 세액은 프로덕션 fallback 세율).
    expect(c1.totalTax).toBe(141_966_000);
    expect(c1.ev?.isSurchargeSuspended).toBe(true);
    expect(c1.ev?.surchargeSuspensionClause).toContain("§167의11①12호");
    expect(c1.ev?.countedRightCount).toBe(1);
    expect(c4.ev?.surchargeSuspensionClause).toContain("§167의10①12의2");
    expect(noGp.body.gracePeriod).toBeUndefined();
    expect(noGp.totalTax).toBeGreaterThan(c1.totalTax);
  });

  it("C2 1+조합원입주권(승계) · 다목 → C1과 같다", async () => {
    const c1 = await single(form(0, [PRESALE]));
    const c2 = await single(form(0, [SUCCESSOR]));
    expect(c2.body.gracePeriod).toEqual(DA);
    expect(c2.totalTax).toBe(c1.totalTax);
    expect(c2.ev?.isSurchargeSuspended).toBe(true);
    expect(c2.ev?.surchargeSuspensionClause).toContain("§167의11①12호");
  });

  it("⑧ 계약일을 비우면 1+분양권도 gracePeriod.contractDate 1건으로 막는다 (⑤=④=⑧)", () => {
    const f = form(0, [PRESALE], { ...DA, contractDate: "" });
    expect(collectGracePeriodIssues(f).filter((i) => i.field === "gracePeriod.contractDate")).toHaveLength(1);
  });
});

describe("MS-04 계산기 route — 토지 먼저 함께 양도 묶음 (C5·C6·C7 · D-8 · N-2)", () => {
  beforeEach(() => {
    vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
  });
  const grace = (over: Obj = {}) => ({ ...DA, ...over });
  const GANGNAM_HOUSE = { ...HOUSE(200), regionCode: GANGNAM };
  // 독립 나대지 — 주택부수토지(landNature "appurtenant")를 첫 자산으로 두면 ⑧ G1 역방향이 화면 제출을 막아(실측 0:landNature 1건) 화면에 닿는 경로가 아니다.
  const STANDALONE = (id: string) => ({ ...LAND(id, 200), landNature: "standalone" });
  const bundle = (order: "land" | "house", extra: Obj) => {
    const assets = order === "land" ? [STANDALONE("l1"), GANGNAM_HOUSE] : [GANGNAM_HOUSE, STANDALONE("l1")];
    return Object.assign(g1Form(...assets), { transferDate: TRANSFER_DATE, isOneHousehold: true, isRegulatedArea: true, ...extra }) as Form;
  };
  const twoHouse = { householdHousingCount: "2", houses: [{ ...ROW, id: "h2" }] };
  const onePlusRight = { householdHousingCount: "1", houses: [], presaleRights: [PRESALE] };

  /**
   * 세액 고정 — 토지 먼저 묶음(land → house)의 총세액(aggregated `totalTax`, mock 세율). 현재(수정 전) 값은 gracePeriod가
   * ④에 실리지 않아 둘 다 269,907,000이었다(P06S-01 · P06R-01 (c) — 이 파일의 수정 전 실행은 body.gracePeriod 단언에서 실패한다).
   * 시료는 독립 나대지(standalone)라 ⑧ 0건(화면 제출 가능)이고, 토지 먼저 총세액 = 주택 먼저 총세액이다(계획 §5.2 C6).
   * (종전 시료는 주택부수토지라 ⑧ G1 역방향이 막았고, 주택 먼저 묶음은 한도 내·초과로 갈려 값이 달랐다 — 구조 차이가 아니라 시료 차이였다.)
   */
  it.each([
    ["C5 2주택", twoHouse, 154_286_000],
    ["C6 1+분양권", onePlusRight, 52_261_000],
  ])("%s — 토지 먼저: body.gracePeriod 실림 · 함께 양도 주택이 유예(104-1-1) · 총세액 고정", async (_n, household, expected) => {
    const land = await runCalc(bundle("land", { ...household, gracePeriod: grace() }));
    expect(land.issues, "⑧ 0건 — 화면 제출 가능한 시료").toEqual([]);
    expect(land.status, JSON.stringify(land.json?.error)).toBe(200);
    expect(land.body.gracePeriod, "토지 먼저 ④").toEqual(grace());
    const agg = aggOf(land);
    expect(agg.properties.find((p) => p.propertyId === "h1")?.rateClause).toBe("104-1-1");
    expect(agg.totalTax).toBe(expected);
    const house = await runCalc(bundle("house", { ...household, gracePeriod: grace() }));
    expect(house.issues, "주택 먼저도 ⑧ 0건").toEqual([]);
    expect(aggOf(house).totalTax, "토지 먼저 = 주택 먼저").toBe(expected);
    // 부정 짝 — 다목을 넣지 않으면 중과(유예 없음)라 총세액이 더 크다.
    const noGp = await runCalc(bundle("land", household));
    expect(aggOf(noGp).totalTax).toBeGreaterThan(expected);
  });

  it.each([
    ["C7 2주택", twoHouse],
    ["C7 1+분양권", onePlusRight],
  ])("%s · 계약일 비움 — ⑧ gracePeriod.contractDate 1건", (_n, household) => {
    const f = bundle("land", { ...household, gracePeriod: grace({ contractDate: "" }) });
    expect(collectGracePeriodIssues(f).filter((i) => i.field === "gracePeriod.contractDate")).toHaveLength(1);
  });

  it("C7 ⑧ 우회 — 계약일을 비운 본문은 route가 400으로 막는다 (⑧·⑫ 이중 방어)", async () => {
    const f = bundle("land", { ...twoHouse, gracePeriod: grace({ contractDate: "" }) });
    const r = await runCalc(f);
    expect(r.status).toBe(400);
  });
});
