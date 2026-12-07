/**
 * anchor — P-01-a 잔금 전 멸실 범위 밖 · ⑤ 시뮬레이션 메뉴 전용 사실 차단 (MHS2612-MS-01 · MHS2612-MS-17).
 *
 * 폼 → ④ 본문 → route → 응답. 공통 시료 S0: 강남 양도 주택(2015-01-01 취득) 양도일 2026-11-02 · 양도가액 15억,
 * 보유 주택 sc(서초 2014 · 공시 8억) · sc2(서초 2013 · 공시 7억). 시뮬레이션 취득가액 5억 · 경비 0.
 * 비거주자 고지(10b)·3호 닫기(15~)는 P-01-b 몫이라 여기서 단언하지 않는다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import {
  SIMULATION_NON_RESIDENT_TEXT,
  SIMULATION_NOT_PURCHASE_HOUSING_TEXT,
  surchargeSimulationUnsupportedReason,
} from "@/lib/calc/surcharge-simulation-input";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { swapSellingHouse } from "@/lib/calc/swap-selling-house";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const SIM = { acquisitionPrice: 500_000_000, expenses: 0 };

type S0Over = {
  top?: Record<string, unknown>;
  asset?: Record<string, unknown>;
  extraHouses?: number;
  /** 명부 행 전체 덮어쓰기(MHS2612-MS-25 — 명부 3호 행 시료) */
  houses?: Record<string, unknown>[];
  price?: string;
  transferDate?: string;
};

/** 공통 시료 S0 — `extraHouses` 0(1주택) · 1(2주택, sc) · 2(3주택, sc·sc2) */
function s0(over: S0Over = {}): OneHouseJudgmentFormData {
  const houses = [
    { id: "sc", regionCode: SEOCHO, officialPrice: "800000000", acquisitionDate: "2014-01-01" },
    { id: "sc2", regionCode: SEOCHO, officialPrice: "700000000", acquisitionDate: "2013-01-01" },
  ].slice(0, over.extraHouses ?? 1);
  return buildCaseForm({
    id: "p01", docNo: "", docDate: "", basis: "current", today: "2026-10-23", summary: "", bucket: "match",
    form: {
      transferDate: over.transferDate ?? "2026-11-02",
      contractTotalPrice: over.price ?? "1500000000",
      isOneHousehold: true,
      ...(over.top ?? {}),
      asset: {
        assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "900000000",
        residencePeriodMonthsAsset: "60", ...(over.asset ?? {}),
      },
      houses: over.houses ?? houses,
    },
  } as unknown as RulingCase);
}
/** D6 전환 뒤 비운 ⑤ 입력(예상 양도가액·거주)을 다시 채운다 — 전환 결과를 판정하려는 시료용 */
function refillSell(f: OneHouseJudgmentFormData): OneHouseJudgmentFormData {
  const a = f.assets[0];
  return {
    ...f, contractTotalPrice: "1500000000", residencePeriodMonths: "60",
    assets: [{ ...a, residenceInputMode: "direct", residencePeriodMonthsAsset: "60", standardPriceAtTransfer: a.standardPriceAtTransfer || "800000000" } as typeof a, ...f.assets.slice(1)],
  };
}
const demolished = (contract: string) => ({ demolishedBeforeBalance: true, demolishedBeforeBalanceContractDate: contract });

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}
async function judge(f: OneHouseJudgmentFormData, sim: unknown = SIM): Promise<MultiHouseSurchargeJudgmentResponse> {
  const r = await post({ ...buildMultiHouseSurchargeApiBody(f), simulation: sim });
  expect(r.status, JSON.stringify(r.json?.error)).toBe(200);
  return r.json.data;
}
const warningCount = (f: OneHouseJudgmentFormData) =>
  validateAllSurchargeSteps(f).filter((i) => i.field === "demolishedBeforeBalance").length;

describe("P-01-a MS-01 잔금 전 멸실 — 주택 양도 판정 범위 밖", () => {
  it("[1] 멸실 OFF(대조) — 2주택 중과 · 시뮬 A/B 값 고정", async () => {
    const d = await judge(s0());
    expect(d.scope.supported).toBe(true);
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.rateImpact).toMatchObject({ addonRate: 0.2, lthdExcluded: true });
    const s = d.simulation;
    if (s?.status !== "computed") throw new Error(JSON.stringify(s));
    expect([s.withSurcharge.totalTax, s.withoutSurcharge.totalTax]).toEqual([640_761_000, 319_671_000]);
    expect(d.notices).toEqual([]);
  }, 60_000);

  it("[2] 계약 2022-12-19(종전 기준) — 1과 같음 · ⑧ 경고 0건", async () => {
    const f = s0({ top: demolished("2022-12-19") });
    const d = await judge(f);
    expect(d.scope.supported).toBe(true);
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(warningCount(f)).toBe(0);
  }, 60_000);

  it("[3] 계약 2022-12-20(경계 당일) — 범위 밖 · 두 축 반사실 고지 · 비과세 요약 불변", async () => {
    const f = s0({ top: demolished("2022-12-20") });
    const d = await judge(f);
    expect(d.scope).toEqual({ supported: false, reason: "demolished_before_balance" });
    expect([d.headline, d.rows, d.rateImpact, d.simulation]).toEqual([undefined, undefined, undefined, undefined]);
    expect(d.notices).toHaveLength(1);
    expect(d.notices[0]).toContain("2주택 중과 대상");
    expect(d.notices[0]).toContain("중과세율 가산 · 장기보유특별공제 배제");
    expect(d.notices[0]).not.toContain("세율 가산은 없습니다");
    expect(d.exemption.judgment.isExempt).toBe(false);
    expect(d.exemption.judgment.unmetExceptions).toEqual([]);
    expect(warningCount(f)).toBe(1);
  }, 60_000);

  it("[4] 계약 2026-06-01 — 3과 같음", async () => {
    const d = await judge(s0({ top: demolished("2026-06-01") }));
    expect(d.scope).toEqual({ supported: false, reason: "demolished_before_balance" });
    expect(d.headline).toBeUndefined();
    expect(d.simulation).toBeUndefined();
    expect(d.notices).toHaveLength(1);
  }, 60_000);

  it("[5] 3주택 — 범위 밖 · 「3주택 이상 중과 대상」 고지", async () => {
    const d = await judge(s0({ extraHouses: 2, top: demolished("2026-06-01") }));
    expect(d.scope).toEqual({ supported: false, reason: "demolished_before_balance" });
    expect(d.notices).toHaveLength(1);
    expect(d.notices[0]).toContain("3주택 이상 중과 대상");
  }, 60_000);

  it("[6] 1주택 — 주택으로 봐도 중과 아님 → 범위 밖 · 고지 없음 · 비과세 요약 불변", async () => {
    const d = await judge(s0({ extraHouses: 0, top: demolished("2026-06-01") }));
    expect(d.scope).toEqual({ supported: false, reason: "demolished_before_balance" });
    expect(d.notices).toEqual([]);
    expect(d.exemption.judgment.unmetExceptions.map((u) => u.id)).toContain("154-1-demolished-before-balance");
    expect(d.simulation).toBeUndefined();
  }, 60_000);

  it("[7] 한시 유예 창(양도 2025-01-15 · 계약 2024-06-01) — 두 축 모두 거짓이라 고지 없음", async () => {
    const d = await judge(s0({ transferDate: "2025-01-15", top: demolished("2024-06-01") }));
    expect(d.scope).toEqual({ supported: false, reason: "demolished_before_balance" });
    expect(d.notices).toEqual([]);
  }, 60_000);

  it("[7b] 위기 취득(2010-06-01 취득) — 세율 가산 없이 장특 배제만 고지", async () => {
    const d = await judge(s0({ asset: { acquisitionDate: "2010-06-01" }, top: demolished("2026-06-01") }));
    expect(d.scope).toEqual({ supported: false, reason: "demolished_before_balance" });
    expect(d.notices).toHaveLength(1);
    expect(d.notices[0]).toContain("장기보유특별공제 배제");
    expect(d.notices[0]).toContain("취득일이 2009.3.16.~2012.12.31.이라 세율 가산은 없습니다");
    expect(d.notices[0]).toContain("결론이 갈린 결정이 있습니다");
    expect(d.notices[0]).not.toContain("중과세율 가산");
  }, 60_000);
});

describe("P-01-a MS-17 ⑤ 시뮬레이션 — 판정 메뉴 전용 사실 차단", () => {
  it("[9] 비거주자 1주택 — 서버 non_resident · 화면 술어 = SIMULATION_NON_RESIDENT_TEXT", async () => {
    const f = s0({ extraHouses: 0, price: "1000000000", top: { transferorNonResident: true } });
    const d = await judge(f);
    expect(d.simulation).toEqual({ status: "unsupported", reason: "non_resident" });
    expect(surchargeSimulationUnsupportedReason(f)).toBe(SIMULATION_NON_RESIDENT_TEXT);
  }, 60_000);

  it("[9b] 상속 취득 + 비거주 — 사유 우선순위(주택 아님 → 상속·증여 → 비거주자 → 멸실): 화면·서버 같은 사유", async () => {
    const f = s0({
      extraHouses: 0, price: "1000000000", top: { transferorNonResident: true },
      asset: { acquisitionCause: "inheritance", decedentAcquisitionDate: "2005-01-01" },
    });
    expect(surchargeSimulationUnsupportedReason(f)).toBe(SIMULATION_NOT_PURCHASE_HOUSING_TEXT);
    const d = await judge(f);
    expect(d.simulation).toEqual({ status: "unsupported", reason: "not_purchase_housing" });
  }, 60_000);

  it("[10] 비거주자 2주택 — headline은 그대로 중과 · 시뮬레이션만 막힘", async () => {
    const d = await judge(s0({ top: { transferorNonResident: true } }));
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.simulation).toEqual({ status: "unsupported", reason: "non_resident" });
  }, 60_000);

  it("[11] 비거주자 + 나·다목 단서 1주택 15억 — 서버 non_resident · 부분 비과세 응답과 어긋나지 않음", async () => {
    const f = s0({
      extraHouses: 0, price: "1500000000",
      top: { transferorNonResident: true, provisoReason: "overseas_migration", provisoDepartureDate: "2026-01-01", provisoDepartureOnlyHouse: "yes" },
    });
    const text = surchargeSimulationUnsupportedReason(f)!;
    expect(text).toBe(SIMULATION_NON_RESIDENT_TEXT);
    expect(text).toContain("해당하지 않으면");
    expect(text.indexOf("해당하지 않으면")).toBeLessThan(text.lastIndexOf("1세대1주택 비과세"));
    expect(text).toContain("장기보유특별공제 표2");
    const d = await judge(f);
    expect(d.simulation).toEqual({ status: "unsupported", reason: "non_resident" });
    expect(d.exemption.judgment.isPartialExempt).toBe(true);
    expect(d.exemption.judgment.isExempt).toBe(false);
    expect(d.exemption.judgment.unmetExceptions).toEqual([]);
  }, 60_000);

  it("[13] 거주자 1주택(대조) — 시뮬 0원 비과세", async () => {
    const f = s0({ extraHouses: 0, price: "1000000000" });
    expect(surchargeSimulationUnsupportedReason(f)).toBeNull();
    const s = (await judge(f)).simulation;
    if (s?.status !== "computed") throw new Error(JSON.stringify(s));
    expect([s.withSurcharge.isExempt, s.withSurcharge.totalTax]).toEqual([true, 0]);
  }, 60_000);
});

// ───────────────────────────────────────────────────────────────────────────────
// P-01-b — 비거주자 3호 닫기 · 확인 필요 · 고지 (MHS2612-MS-25 · MHS2612-MS-42, Q-3)
// ───────────────────────────────────────────────────────────────────────────────
const SONGPA = "1171010100";
const SC = { id: "sc", regionCode: SEOCHO, officialPrice: "800000000", acquisitionDate: "2014-01-01" };
const SC2 = { id: "sc2", regionCode: SEOCHO, officialPrice: "700000000", acquisitionDate: "2013-01-01" };
const ROW3 = { isTaxIncentiveRental: true, rentalStartDate: "1999-01-01", isNationalSizeHousing: true, isApartment: false };
const TIR = { taxIncentiveRental: ROW3 };
const NONRES = { transferorNonResident: true };
const NW = (acq: string) => ({ id: "nw", regionCode: SONGPA, officialPrice: "600000000", acquisitionDate: acq, acquisitionOrigin: "general" });
const T_OPTS = { asset: { acquisitionDate: "2014-03-01" }, price: "1000000000" } as const;
const INH = { id: "inh", regionCode: SEOCHO, officialPrice: "300000000", acquisitionDate: "2019-06-01", isInherited: true, inheritedDate: "2019-06-01", isCoInherited: false, decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true };

type RowView = { houseId: string; basis: string; result: { surchargeType: string; exclusionReasons: { type: string }[] }; sensitivity: { id: string; message: string }[] };
const rowsOf = (d: MultiHouseSurchargeJudgmentResponse) =>
  Object.fromEntries(((d.rows?.houses ?? []) as unknown as RowView[]).map((r) => [r.houseId, r]));
const sensIds = (d: MultiHouseSurchargeJudgmentResponse, id: string) => (rowsOf(d)[id]?.sensitivity ?? []).map((s) => s.id);
const warnings = (d: MultiHouseSurchargeJudgmentResponse) => d.headline?.result.warnings ?? [];
const checks = (d: MultiHouseSurchargeJudgmentResponse) => d.headline?.narrative?.checks ?? [];
const excl = (d: MultiHouseSurchargeJudgmentResponse) => d.headline!.result.exclusionReasons.map((e) => e.type);
const NOTICE_HEAD = "양도일 현재 비거주자입니다 — 다주택 중과와 중과 배제는 거주자와 같은 방법으로 판정했습니다";
const SELLING3HO_NOTICE = "양도 주택의 조특법 감면임대";
const CASE_2HO_LINE = "등록 장기임대주택";

describe("P-01-b MS-42 비거주자 고지 E-4 ①", () => {
  it("[10b] 비거주자 2주택 — notices = [① 1건] · ② 없음(3호 미선언) · 거주자는 []", async () => {
    const d = await judge(s0({ top: NONRES }));
    expect(d.notices).toHaveLength(1);
    expect(d.notices[0]).toContain(NOTICE_HEAD);
    expect(d.notices[0]).toContain("사전-2021-법령해석재산-0842");
    expect(d.notices[0]).toContain("조심2013서4322");
    expect((await judge(s0())).notices).toEqual([]);
  }, 60_000);
});

describe("P-01-b MS-25 양도 주택 3호 닫기 (Q-3)", () => {
  it("[14] 양도 주택 3호 · 거주자(대조) — 3호 배제 유지 · warnings 변화 없음", async () => {
    const d = await judge(s0({ extraHouses: 2, top: { sellingHouseExclusion: TIR } }));
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(excl(d)).toEqual(["tax_incentive_rental"]);
    expect(warnings(d)).toEqual([]);
    expect(d.notices).toEqual([]);
  }, 60_000);

  it("[15] 양도 주택 3호 · 비거주자 3주택 — 3호를 닫아 +30%p · 장특 배제 · 고지 ①② · 확인 필요 문장 없음 (P01-V4)", async () => {
    const d = await judge(s0({ extraHouses: 2, top: { ...NONRES, sellingHouseExclusion: TIR } }));
    expect(d.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(d.rateImpact).toMatchObject({ addonRate: 0.3, lthdExcluded: true });
    expect(d.simulation).toEqual({ status: "unsupported", reason: "non_resident" });
    expect(warnings(d)).toEqual([]);
    expect(checks(d)).toEqual([]);
    expect(d.notices).toHaveLength(2);
    expect(d.notices[0]).toContain(NOTICE_HEAD);
    expect(d.notices[1]).toContain(SELLING3HO_NOTICE);
    expect(d.notices[1]).toContain("중과 배제에 쓰지 않았습니다");
    expect(d.notices[1]).toContain(CASE_2HO_LINE);
    expect(d.notices[1]).toContain("상속증여세과-378");
  }, 60_000);

  it("[15b] 15 + 양도 주택 2호도 선언 — ② 끝의 「등록 장기임대주택」 안내가 없다", async () => {
    const d = await judge(s0({
      extraHouses: 2,
      top: { ...NONRES, sellingHouseExclusion: { ...TIR, longTermRental: { isLongTermRental: true, rentalType: "A", rentalStartDate: "2015-01-01", rentalStartOfficialPrice: "300000000", isApartment: false } } },
    }));
    expect(d.notices).toHaveLength(2);
    expect(d.notices[1]).toContain("중과 배제에 쓰지 않았습니다");
    expect(d.notices[1]).not.toContain(CASE_2HO_LINE);
  }, 60_000);

  it("[16] 양도 주택 3호 · 비거주자 2주택 — headline +20%p · 표 ⑤ sc 행 결론 불변 + S8", async () => {
    const d = await judge(s0({ top: { ...NONRES, sellingHouseExclusion: TIR } }));
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.rateImpact).toMatchObject({ addonRate: 0.2, lthdExcluded: true });
    expect(d.notices).toHaveLength(2);
    const sc = rowsOf(d).sc;
    expect([sc.result.surchargeType, sc.result.exclusionReasons.map((e) => e.type)]).toEqual(["none", ["only_general_two_house"]]);
    expect(sensIds(d, "sc")).toEqual(["S8"]);
    expect(rowsOf(d).sc.sensitivity[0].message).toContain("해당 여부는 거주자 요건에 달려 있어");
  }, 60_000);

  it("[16b] 16의 D6 전환 — 전환 뒤 headline none:only_general_two_house + N3 1건", async () => {
    const f0 = s0({ top: { ...NONRES, sellingHouseExclusion: TIR } });
    const f = refillSell(swapSellingHouse(f0, "sc").form);
    const d = await judge(f);
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(excl(d)).toEqual(["only_general_two_house"]);
    expect(warnings(d)).toHaveLength(1);
    expect(warnings(d)[0]).toContain("확인 필요: 양도일 현재 비거주자입니다. 다른 주택이 조특법 감면임대");
  }, 60_000);

  it("[17] 명부 3호 ×2 → 10호 · 비거주자 — 결론 불변 + N3 1건 · 표 ⑤ sc·sc2 결론 불변 + S8", async () => {
    const d = await judge(s0({ top: NONRES, houses: [{ ...SC, ...ROW3 }, { ...SC2, ...ROW3 }] }));
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(excl(d)).toEqual(["only_one_remaining"]);
    expect(warnings(d)).toHaveLength(1);
    expect(warnings(d)[0]).toContain("다른 주택이 조특법 감면임대");
    expect(warnings(d)[0]).toContain("소득세법 시행령 §167의3①10호");
    const rows = rowsOf(d);
    expect([rows.sc.result.exclusionReasons[0].type, rows.sc2.result.exclusionReasons[0].type]).toEqual(["tax_incentive_rental", "tax_incentive_rental"]);
    expect([sensIds(d, "sc"), sensIds(d, "sc2")]).toEqual([["S8"], ["S8"]]);
  }, 60_000);

  it("[17b] 17의 D6 전환 — 전환 뒤 headline 3주택 중과 +30%p (닫기 흉내 실측과 같다 · P01-V4) · 전환 전 표 ⑤ sc 행은 none + S8", async () => {
    const f0 = s0({ top: NONRES, houses: [{ ...SC, ...ROW3 }, { ...SC2, ...ROW3 }] });
    const before = await judge(f0);
    expect(rowsOf(before).sc.result.surchargeType).toBe("none");
    expect(sensIds(before, "sc")).toEqual(["S8"]);
    const d = await judge(refillSell(swapSellingHouse(f0, "sc").form));
    expect(d.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(d.rateImpact).toMatchObject({ addonRate: 0.3, lthdExcluded: true });
  }, 60_000);

  it("[18] 17의 거주자(대조) — 결론 불변 · N3 없음 · 어느 행에도 S8 없음", async () => {
    const d = await judge(s0({ houses: [{ ...SC, ...ROW3 }, { ...SC2, ...ROW3 }] }));
    expect(excl(d)).toEqual(["only_one_remaining"]);
    expect(warnings(d)).toEqual([]);
    expect([sensIds(d, "sc"), sensIds(d, "sc2"), sensIds(d, "selling")]).toEqual([[], [], []]);
  }, 60_000);

  it("[19] 양도 주택 5호 · 비거주자 3주택 — 결론 불변 + N2 1건(사용자 선언 문안)", async () => {
    const d = await judge(s0({ extraHouses: 2, top: { ...NONRES, sellingHouseExclusion: { isTaxSpecialExemption: true } } }));
    expect(excl(d)).toEqual(["tax_special_exemption"]);
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(warnings(d)).toHaveLength(1);
    expect(warnings(d)[0]).toContain("양도 주택의 조특법 감면주택");
    expect(warnings(d)[0]).toContain("조세특례제한법 §99①·§99의2①");
  }, 60_000);

  it("[19b] 5호 · 비거주자 · 위기 취득(2010) 2주택 — 세율 가산은 없어도 장특 배제가 남는 반사실이라 N2 1건 (surchargeApplicable 아닌 isSurchargedStage)", async () => {
    const d = await judge(s0({ asset: { acquisitionDate: "2010-06-01" }, top: { ...NONRES, sellingHouseExclusion: { isTaxSpecialExemption: true } } }));
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(warnings(d)).toHaveLength(1);
    expect(warnings(d)[0]).toContain("양도 주택의 조특법 감면주택");
  }, 60_000);

  it("[26b] 입주권 양도 + 비거주자 — 범위 밖 non_housing_sale · 표 ⑤ 고지 1건 · 3호에 기대는 행에 S8 (V-5 시료 관례)", async () => {
    const rightSale = (nonRes: boolean) => ({
      ...buildCaseForm({
        id: "p01b-26b", docNo: "", docDate: "", basis: "current", today: "2026-12-06", summary: "", bucket: "match",
        form: {
          transferDate: "2021-06-01", contractTotalPrice: "500000000", isOneHousehold: true, ...(nonRes ? NONRES : {}),
          asset: { assetKind: "right_to_move_in", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" },
          houses: [{ id: "gnm", acquisitionDate: "2015-01-01", regionCode: GANGNAM, officialPrice: "500000000", ...ROW3 }, { id: "sc", acquisitionDate: "2015-01-01", regionCode: SEOCHO, officialPrice: "500000000" }],
        },
      } as unknown as RulingCase),
      surchargeSellingRightValue: "",
    }) as OneHouseJudgmentFormData;
    const d = await judge(rightSale(true), undefined);
    expect(d.scope).toEqual({ supported: false, reason: "non_housing_sale" });
    expect(d.rows).toBeDefined();
    expect(d.notices.filter((n) => n.includes("보유 주택별 표는 거주자와 같은 방법으로 판정했습니다"))).toHaveLength(1);
    expect(sensIds(d, "gnm")).toContain("S8");
    const res = await judge(rightSale(false), undefined);
    expect(res.notices).toEqual([]);
    expect(sensIds(res, "gnm")).not.toContain("S8");
  }, 60_000);

  it("[26c] 입주권 양도 + 비거주자 + 보유 주택 0채 — 판정한 주택 행이 없으면 「같은 방법으로 판정했습니다」 고지를 싣지 않는다 (MHS2612-MS-42)", async () => {
    const form = (houses: object[]) => ({
      ...buildCaseForm({
        id: "p01b-26c", docNo: "", docDate: "", basis: "current", today: "2026-12-06", summary: "", bucket: "match",
        form: {
          transferDate: "2021-06-01", contractTotalPrice: "500000000", isOneHousehold: true, ...NONRES,
          asset: { assetKind: "right_to_move_in", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" },
          houses,
        },
      } as unknown as RulingCase),
      surchargeSellingRightValue: "",
    }) as OneHouseJudgmentFormData;
    const none = await judge(form([]), undefined);
    expect(none.scope).toEqual({ supported: false, reason: "non_housing_sale" });
    expect(none.rows?.houses).toHaveLength(0);
    expect(none.notices.filter((n) => n.includes("보유 주택별 표는 거주자와 같은 방법으로 판정했습니다"))).toHaveLength(0);
    const one = await judge(form([{ id: "gnm", acquisitionDate: "2015-01-01", regionCode: GANGNAM, officialPrice: "500000000" }]), undefined);
    expect(one.notices.filter((n) => n.includes("보유 주택별 표는 거주자와 같은 방법으로 판정했습니다"))).toHaveLength(1);
  }, 60_000);
});

describe("P-01-b MS-42 일시적 2주택 등 §154① 연결 호 — 비거주자 확인 필요 N4", () => {
  const T = (top: Record<string, unknown> = {}) => s0({ ...T_OPTS, top, houses: [NW("2025-12-01")] });

  it("[20] 일시적 2주택 · 비거주자 — 결론 불변(15호 배제) · warnings·checks에 N4 1건 · 고지 ① · 시뮬 unsupported", async () => {
    const d = await judge(T(NONRES));
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(excl(d)).toEqual(["temporary_two_house"]);
    expect(warnings(d)).toHaveLength(1);
    expect(warnings(d)[0]).toContain("소득세법 시행령 §167의10①15호·§155①");
    expect(warnings(d)[0]).toContain("두 규정이 만나는 경우의 해석을 찾지 못해 배제로 판정했습니다");
    expect(checks(d).join("\n")).toContain("두 규정이 만나는 경우의 해석을 찾지 못해");
    expect(d.notices).toHaveLength(1);
    expect(d.notices[0]).toContain(NOTICE_HEAD);
    expect(d.simulation).toEqual({ status: "unsupported", reason: "non_resident" });
  }, 60_000);

  it("[21] 거주자(대조) — N4·고지 없음", async () => {
    const d = await judge(T());
    expect(excl(d)).toEqual(["temporary_two_house"]);
    expect(warnings(d)).toEqual([]);
    expect(d.notices).toEqual([]);
  }, 60_000);

  it("[22] 구 8호 영역(양도 2022-03-01) · 비거주자 — N4 없음(반사실도 구 8호 배제 유지) · 고지 ① 1건", async () => {
    const d = await judge(s0({ ...T_OPTS, transferDate: "2022-03-01", top: NONRES, houses: [NW("2021-06-01")] }));
    expect(excl(d)).toEqual(["temporary_two_house"]);
    expect(d.headline!.result.exclusionReasons[0].detail).toContain("2023.2.28. 개정 전");
    expect(warnings(d)).toEqual([]);
    expect(d.notices).toHaveLength(1);
  }, 60_000);

  it("[24] 일시적 2주택 + 상속 일반주택 3주택(13호) · 비거주자 — N4 1건에 §167의3①13호 인용 (P01-V1)", async () => {
    const d = await judge(s0({ ...T_OPTS, top: NONRES, houses: [NW("2025-12-01"), INH] }));
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(d.headline!.result.effectiveHouseCount).toBe(3);
    expect(warnings(d)).toHaveLength(1);
    expect(warnings(d)[0]).toContain("소득세법 시행령 §167의3①13호");
  }, 60_000);
});

describe("P-01-b U-4 (MS-25) D6 전환의 비거주자 재답 — 값은 비우지 않고 E-3이 새 양도 주택 3호를 닫는다 (P01-V9 (나))", () => {
  it("[U-4] 배우자 보유 「예」 행 + 비거주 ON 전환 — 재답 문장 1건 · transferorNonResident 유지 · 새 양도 주택 3호 닫힘", async () => {
    const f0 = s0({
      top: { ...NONRES, marriageDate: "2020-01-01" },
      houses: [{ ...SC, ...ROW3, mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true }],
    });
    const sw = swapSellingHouse(f0, "sc");
    expect(sw.reAnswer.filter((m) => /양도하는 사람이 바뀌었습니다/.test(m))).toHaveLength(1);
    expect(sw.form.transferorNonResident).toBe(true);
    const d = await judge(refillSell(sw.form));
    expect(d.headline!.result.exclusionReasons.map((e) => e.type)).not.toContain("tax_incentive_rental");
    expect(d.headline!.result.surchargeType).not.toBe("none");
  }, 60_000);
});
