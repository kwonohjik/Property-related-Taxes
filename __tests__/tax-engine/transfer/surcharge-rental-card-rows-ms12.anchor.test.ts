/**
 * MHS2612-MS-18 — ⑳ 시나리오 A 거주주택이 다주택 중과 대상이면 장기보유특별공제를 배제한다(소득세법 §95② 괄호).
 *
 * 종전 게이트가 `scenario === "B"`였다 — 2021.2.17. 전 양도(A도 13호 배제 전이라 중과)에서 A만 장특을 받아 세액이 과소였다.
 * 일반 경로 L-1 · 재개발 경로 · 메뉴 세율 영향 카드는 시나리오 구분 없이 같은 판정을 한다.
 * 시료: 강남 거주주택(취득 5억 · 양도 15억 · 거주 48개월) + 카드 918 임대 2호(2019-03-01) + 명부에도 같은 두 호를 「장기임대」로 표시.
 * 판정 보류 갈래(U1~U4 — 명부 없음 · 세대 주택 수 < 1 + 카드 호수)는 P05-O1 (a) — D-2가 남긴 「종전 값(장특 적용) 유지」.
 *
 * MHS2612-MS-12 · MS-19 (P-05-b) — 중과 주택 집합에 §155⑳ 카드 임대 호를 더한다(R2 · R3 · R4 · R5). 엔진 직접(`calculateTransferTax`) 시료는
 * 강남 거주주택(취득 2015-01-01 · 양도 15억 · 취득 5억 · 거주 60개월) + 카드 임대 호(2호 가목 · 2018-01-15 등록 · 100개월). 「수정 전」 값은 P-05-b 착수 전
 * HEAD(5646d862f)에서 같은 시료로 잰 값이다(Pre-Do anchor).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { toDate } from "@/lib/api/date-coerce";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE } from "@/lib/tax-engine/transfer-tax-rental-housing-step";
import { RENTAL_SURCHARGE_LTHD_EXCLUDED_CRISIS_ACQ_NOTICE } from "@/lib/tax-engine/transfer-tax-rental-housing-step-notices";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { withMergeRentalCarveout } from "@/lib/tax-engine/one-house/merge-rental-carveout";
import { baseTransferInput } from "../_helpers/mock-rates";
import { rentalAForm } from "../../_helpers/rental-a-lthd-forms";
import { rentalRoster } from "../../_helpers/rental-a-lthd-forms";
import type { RentalAForm } from "../../_helpers/rental-a-lthd-forms";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const LTHD_STEP_LABEL = "장기보유특별공제 배제 — 다주택 중과";
let transferDate = "2020-08-03";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(toDate(transferDate, "transferDate")) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(() => vi.unstubAllGlobals());

interface Out {
  totalTax: number;
  lthd: number;
  surchargeType?: string;
  appliedRate: number;
  rateStatutoryExcluded?: boolean;
  lthdStep?: string;
  warnings: string[];
  exempt?: boolean;
  taxableGain?: number;
  evCount?: number;
  evType?: string;
  evReasons?: string[];
  cardIds?: string[];
  detailCardIds?: string[];
}
async function run(f: RentalAForm): Promise<Out> {
  transferDate = f.transferDate;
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
  const res = await SINGLE(
    new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const json = (await res.json()) as { data: { result: Record<string, unknown> } };
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  const r = json.data.result;
  const steps = (r.steps ?? []) as { label: string; formula: string }[];
  const ev = r.multiHouseSurchargeEvaluation as
    | { effectiveHouseCount: number; surchargeType: string; exclusionReasons: { type: string }[]; cardRentalHouseIds?: string[] }
    | undefined;
  const detail = r.multiHouseSurchargeDetail as { cardRentalHouseIds?: string[] } | undefined;
  return {
    exempt: r.isExempt as boolean,
    taxableGain: r.taxableGain as number,
    evCount: ev?.effectiveHouseCount,
    evType: ev?.surchargeType,
    evReasons: ev?.exclusionReasons.map((e) => e.type),
    cardIds: ev?.cardRentalHouseIds,
    detailCardIds: detail?.cardRentalHouseIds,
    totalTax: r.totalTax as number,
    lthd: r.longTermHoldingDeduction as number,
    surchargeType: r.surchargeType as string | undefined,
    appliedRate: r.appliedRate as number,
    rateStatutoryExcluded: r.rateSurchargeStatutoryExcluded as boolean | undefined,
    lthdStep: steps.find((s) => s.label === LTHD_STEP_LABEL)?.formula,
    warnings: (r.warnings ?? []) as string[],
  };
}

const rows = () => [rentalRoster("h1"), rentalRoster("h2")];
const withRoster = (transferDate: string, acquisitionDate = "2015-01-01") =>
  rentalAForm({ transferDate, acquisitionDate, count: 3, units: 2, houses: rows() });

// MHS2612-MS-18
// 주의: A1·A3의 3주택 중과는 명부 두 행에 2호 등록 사실이 없어 「모름 = 불성립」으로 3주택 중과가 된 시료다 — 같은 입력에 등록 사실(등록·사업자등록일 등)을 더하면 영 §167의3①10호로 중과 배제(77,935,000 · 장특 400,000,000, 실측)로 갈린다. 카드 사실의 중과 주택 집합 반영은 MS-12·MS-19 축(P-05-b)에서 다시 잰다 — 그때 값이 뒤집혀도 이 게이트(장특 = isSurchargeCase)의 회귀가 아니다.
describe("MHS2612-MS-18 ⑳ A 장특 게이트 — 시나리오 무관(§95② 괄호)", () => {
  it("A1 2020-08-03 · 3주택 중과(+20%p) → 장특 0 · 총 234,410,000 (수정 전 장특 400,000,000 · 130,185,000) + 고지 = 기존 상수", async () => {
    const o = await run(withRoster("2020-08-03"));
    expect(o).toMatchObject({ surchargeType: "multi_house_3plus", lthd: 0, totalTax: 234_410_000 });
    expect(o.lthdStep).toBe(RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE);
    expect(o.warnings).toContain(RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE);
  });

  it("A3 2020-08-03 · 취득 2010-06-01(§14① 위기 취득 — 세율만 기본세율) → 장특 0 · 총 146,960,000 (수정 전 장특 800,000,000 · 14,718,000) + 고지 = 위기 취득 상수", async () => {
    const o = await run(withRoster("2020-08-03", "2010-06-01"));
    expect(o).toMatchObject({ rateStatutoryExcluded: true, lthd: 0, totalTax: 146_960_000 });
    expect(o.lthdStep).toBe(RENTAL_SURCHARGE_LTHD_EXCLUDED_CRISIS_ACQ_NOTICE);
    expect(o.lthdStep).not.toContain("중과세율을 적용하는 주택이라");
    expect(o.lthdStep).toContain("2009-03-16");
    expect(o.lthdStep).toContain("2012-12-31");
    expect(o.warnings).toContain(RENTAL_SURCHARGE_LTHD_EXCLUDED_CRISIS_ACQ_NOTICE);
  });

  it.each([
    ["A2 2021-06-01(13호 배제)", "2021-06-01"],
    ["A4 2022-06-01(한시 유예)", "2022-06-01"],
    ["A5 2026-07-01", "2026-07-01"],
  ])("%s → 중과가 붙지 않아 장특 유지 · 고지 단계 없음(불변)", async (_n, date) => {
    const o = await run(withRoster(date));
    expect(o.lthd).toBeGreaterThan(0);
    expect(o.lthdStep).toBeUndefined();
  });

  // 판정 보류 갈래 — 명부 없음 · 세대 주택 수 < 1 + 카드 호수. P05-O1 (a): 종전 값(장특 적용) 유지.
  it.each([
    ["U1 세대 2 · 카드 2 · 2021-06-01", "2021-06-01", 2, 2, 297_110_000, "multi_house_2"],
    ["U2 세대 2 · 카드 2 · 2026-09-18", "2026-09-18", 2, 2, 144_903_000, "multi_house_2"],
    ["U3 세대 3 · 카드 3 · 2021-06-01", "2021-06-01", 3, 3, 351_285_000, "multi_house_3plus"],
    ["U4 세대 3 · 카드 3 · 2026-09-18", "2026-09-18", 3, 3, 173_668_000, "multi_house_3plus"],
  ])("%s → (a) 판정 보류는 종전대로 장특 적용", async (_n, date, count, units, total, type) => {
    const o = await run(rentalAForm({ transferDate: date, acquisitionDate: "2015-01-01", count, units, sale: "2,000,000,000" }));
    expect(o).toMatchObject({ totalTax: total, surchargeType: type });
    expect(o.lthd).toBeGreaterThan(0);
    expect(o.lthdStep).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// MHS2612-MS-12 · MS-19 — 카드 임대 호를 중과 주택 집합에 더한다(엔진 직접)
// ─────────────────────────────────────────────────────────────────────────────
const D = (x: string) => toDate(x, "date");
type House = NonNullable<TransferTaxInput["houses"]>[number];
const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const NC = "4682025021";
const house = (id: string, acq: string, o: object = {}): House =>
  ({ id, acquisitionDate: D(acq), officialPrice: 100_000_000, region: "non_capital", regionCode: NC, isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false, ...o }) as House;
/** 카드 임대 호 — 2호 가목(2018.3.31. 이전 등록 · 매입 · 100개월) */
const unit = (o: object = {}) => ({
  businessRegistrationDate: D("2018-01-15"), rentalRegistrationDate: D("2018-01-15"), rentalCategory: "long_general", rentalAcquisitionType: "purchase",
  isApartment: false, region: "seoul-metro", regionCode: GANGNAM, standardPriceAtRentalStart: 250_000_000, acquisitionOfficialPrice: 250_000_000,
  isNationalSizeHousing: true, hasMinimum2Units: true, rentalMonths: 100, requirementsConfirmed: true, rentalAutoTermination: false, ...o,
});
const rhe = (n: number, o: object = {}, scenario = "A") => ({
  applyException: true, scenario, rentalUnits: Array.from({ length: n }, () => unit(o)), priorRentalExemptionHistory: "none",
});
const SELLING = house("selling", "2015-01-01", { regionCode: GANGNAM, region: "capital", officialPrice: 2_000_000_000 });
const OTHER = (acq: string, o: object = {}) =>
  house("d", acq, { regionCode: SEOCHO, region: "capital", officialPrice: 900_000_000, isApartment: true, ...o });
const common = (t: string): Partial<TransferTaxInput> => ({
  propertyType: "housing", transferPrice: 1_500_000_000, acquisitionPrice: 500_000_000, acquisitionDate: D("2015-01-01"), transferDate: D(t),
  regionCode: GANGNAM, isRegulatedArea: true, residencePeriodMonths: 60, isOneHousehold: true, sellingHouseId: "selling",
});
function calc(o: Partial<TransferTaxInput>) {
  const input = baseTransferInput(o);
  const r = calculateTransferTax(input, loadFallbackTransferRates(input.transferDate));
  const ev = r.multiHouseSurchargeEvaluation;
  return {
    total: r.totalTax,
    exempt: r.isExempt,
    lthd: r.longTermHoldingDeduction,
    n: ev?.effectiveHouseCount,
    type: ev?.surchargeType,
    reasons: (ev?.exclusionReasons ?? []).map((e) => e.type),
    cardIds: ev?.cardRentalHouseIds,
    detailCardIds: r.multiHouseSurchargeDetail?.cardRentalHouseIds,
    hasDetail: r.multiHouseSurchargeDetail !== undefined,
    marriage: ev?.marriageSubtractionStatus,
    r,
  };
}
const ID1 = ["임대주택 1호"];

// MHS2612-MS-12
describe("MHS2612-MS-12 R4 — 명부 없음 · 세대 주택 수 1 · 카드 호: ① 열기 + 카드 2호 사실 행", () => {
  it.each([
    ["c-1 2020-08-03", "2020-08-03", 77_935_000, "only_general_two_house", 2],
    ["c-2 2021-06-01", "2021-06-01", 71_247_000, "long_term_rental_residence", 2],
    ["c-3 2026-07-01", "2026-07-01", 14_124_000, "long_term_rental_residence", 2],
  ])("%s — 카드 1호 → 주택 수 2 · 중과 배제 · 세액 불변(수정 전: STEP 0.5 미실행 · 같은 세액)", (_n, t, total, reason, n) => {
    const o = calc({ ...common(t), householdHousingCount: 1, houses: [], rentalHousingException: rhe(1) } as never);
    expect(o).toMatchObject({ total, n, type: "none", reasons: [reason], cardIds: ID1 });
    // ⑳ 특례 결과에도 계산기 중과 카드(상세) echo가 실린다 — 수정 전에는 특례 조기 반환에 `multiHouseSurchargeDetail`이 없었다(p05sync-01).
    expect(o.hasDetail).toBe(true);
    expect(o.detailCardIds).toEqual(ID1);
    // 비과세 경로 불변(P-05-V15) — ⑳ 적용으로 장특(표2)을 받고 비과세는 아니다.
    expect(o.exempt).toBe(false);
    expect(o.lthd).toBeGreaterThan(0);
  });

  it("a-1형 — 카드 2호 · 명부 없음 · 2020-08-03 → 주택 수 3(거주주택 + 임대 2) · 임대 제외 남은 주택 1(only_one_remaining) · 세액 불변", () => {
    const o = calc({ ...common("2020-08-03"), householdHousingCount: 1, houses: [], rentalHousingException: rhe(2) } as never);
    expect(o).toMatchObject({ total: 77_935_000, n: 3, type: "none", reasons: ["only_one_remaining"], cardIds: ["임대주택 1호", "임대주택 2호"] });
  });

  it("e (G2-03 직접 엔진) — 명부 없음 · 세대 2 · 카드 1호 · 2020-08-03 → 2주택 +20%p(190,685,000)가 10호 배제 77,935,000으로", () => {
    const o = calc({ ...common("2020-08-03"), householdHousingCount: 2, houses: [], rentalHousingException: rhe(1) } as never);
    expect(o).toMatchObject({ total: 77_935_000, n: 2, type: "none", reasons: ["only_general_two_house"], cardIds: ID1 });
  });

  it("역단언 — ⑳ 미선언 · 명부 없음 · 세대 1 → 집합 불변(STEP 0.5 미실행 · 카드 echo 없음)", () => {
    const o = calc({ ...common("2020-08-03"), householdHousingCount: 1, houses: [], rentalHousingException: undefined } as never);
    expect(o.cardIds).toBeUndefined();
    expect(o.hasDetail).toBe(false);
  });
});

// MHS2612-MS-12 P-05-b 보완 — 플랜 §5.1 a-1(918 카드)·b-1·§5.2 K1 시료. 「a-1형」은 2호를 통과하는 카드라 배제로 끝난다 — 결론이 바뀌는 시료는 918 카드다.
describe("MHS2612-MS-12 a-1(918) · b-1 — 카드가 2호를 통과하지 못하는 시료 · ① 열기 × MS-18 장특 게이트", () => {
  const card918 = { isExcluded918Rule: true, businessRegistrationDate: D("2019-03-01"), rentalRegistrationDate: D("2019-03-01"), rentalMonths: 90 };
  it.each([
    // 수정 전(P-05-b 앞 HEAD)은 STEP 0.5 미실행 — 2020-08-03 총 130,185,000 · 장특 400,000,000(중과 주택 집합에 카드 행이 없었다)
    ["a-1 2020-08-03", "2020-08-03", 234_410_000, 3, "multi_house_3plus", true],
    ["a-2 2021-06-01", "2021-06-01", 71_247_000, 3, "none", false],
    ["a-3 2026-07-01", "2026-07-01", 14_124_000, 3, "none", false],
  ])("%s — 명부 없음 · 세대 1 · 카드 918 2호 → 주택 수 3 · 중과 여부에 따라 장특도 같은 leaf로 배제", (_n, t, total, n, type, lthdExcluded) => {
    const o = calc({ ...common(t), householdHousingCount: 1, houses: [], rentalHousingException: rhe(2, card918) } as never);
    expect(o).toMatchObject({ total, n, type });
    if (lthdExcluded) expect(o.lthd).toBe(0);
    else expect(o.lthd).toBeGreaterThan(0);
  });
  it("a-1 명부 입력 모양(양도 행 1개)과 같은 사실 → 같은 세액(입력 모양과 무관)", () => {
    const noRoster = calc({ ...common("2020-08-03"), householdHousingCount: 1, houses: [], rentalHousingException: rhe(2, card918) } as never);
    const withRoster = calc({ ...common("2020-08-03"), householdHousingCount: 1, houses: [SELLING], rentalHousingException: rhe(2, card918) } as never);
    expect(noRoster.total).toBe(withRoster.total);
    expect(noRoster.lthd).toBe(withRoster.lthd);
  });
  it("b-1 카드 가목 R + 명부 D(서초 2019-01-01) · 2020-08-03 → 3주택 이상 중과 · 장특 0 · 234,410,000(⑳ 미선언 대조는 77,935,000 불변이 아니다 — 아래 대조)", () => {
    const base = {
      ...common("2020-08-03"), householdHousingCount: 2, houses: [SELLING, OTHER("2019-01-01")],
      temporaryTwoHouse: { previousAcquisitionDate: D("2015-01-01"), newAcquisitionDate: D("2019-01-01") },
    };
    const o = calc({ ...base, rentalHousingException: rhe(1) } as never);
    expect(o).toMatchObject({ total: 234_410_000, n: 3, type: "multi_house_3plus", cardIds: ID1 });
    expect(o.lthd).toBe(0);
    // 수정 전(카드 행 없음 · 2주택 → 10호 배제) 값
    expect(calc({ ...base, rentalHousingException: undefined } as never).total).toBe(77_935_000);
  });
});

describe("MHS2612-MS-12 R2 — ⑳ A 성립 · 명부 있음 · 「장기임대」 표시 행 없음", () => {
  const roster = (t: string, dAcq: string) => ({
    ...common(t), householdHousingCount: 2, houses: [SELLING, OTHER(dAcq)],
    temporaryTwoHouse: { previousAcquisitionDate: D("2015-01-01"), newAcquisitionDate: D(dAcq) }, rentalHousingException: rhe(1),
  });
  it("b-3 2026-07-01 — 일시적 2주택 구성으로 ⑳ 성립 → 카드 행을 더해 주택 수 3 · 15호 배제(근거 temporary_two_house) · 세액 불변 14,124,000(수정 전 주택 수 2)", () => {
    const o = calc(roster("2026-07-01", "2025-09-01") as never);
    expect(o).toMatchObject({ total: 14_124_000, n: 3, type: "none", reasons: ["temporary_two_house"], cardIds: ID1 });
    expect(o.hasDetail).toBe(true);
  });

  it("x-1 역단언 — 명부에 임대 행을 「장기임대」로 표시하면 카드 행을 더하지 않는다(이중 계상 방지 `rosterCountsRentalUnits`)", () => {
    const o = calc({ ...common("2026-07-01"), householdHousingCount: 2, houses: [SELLING, house("r", "2016-01-01", { isLongTermRental: true, officialPrice: 400_000_000, region: "capital", regionCode: GANGNAM })], rentalHousingException: rhe(1) } as never);
    expect(o.cardIds).toBeUndefined();
    expect(o.n).toBe(2);
  });

  it("x-6 부분 겹침 — 카드 2호 + 명부 장기임대 표시 1행 → 표시한 행만 센다(`rosterCountsRentalUnits`는 「전부 아니면 전무」 — 카드 나머지 1호는 더하지 않는다)", () => {
    const o = calc({ ...common("2026-07-01"), householdHousingCount: 2, houses: [SELLING, house("r", "2016-01-01", { isLongTermRental: true, officialPrice: 400_000_000, region: "capital", regionCode: GANGNAM })], rentalHousingException: rhe(2) } as never);
    expect(o.cardIds).toBeUndefined();
    expect(o.n).toBe(2);
  });

  it("x-3 역단언 — ⑳ 미선언이면 같은 명부의 집합 불변", () => {
    const o = calc({ ...roster("2026-07-01", "2025-09-01"), rentalHousingException: undefined } as never);
    expect(o.cardIds).toBeUndefined();
  });

  it("x-5 역단언 — 미등기 + ⑳ A 카드 → 카드 행을 더하지 않는다(R2 `!isUnregistered`)", () => {
    const o = calc({ ...roster("2026-07-01", "2025-09-01"), isUnregistered: true } as never);
    expect(o.cardIds).toBeUndefined();
  });
});

describe("MHS2612-MS-12 R5 — 1세대 아님(Q-4) · ⑳ 카드 호를 R1과 같은 이중 계상 규칙으로 더한다 (O-41 기본안)", () => {
  const notHousehold = (t: string, o: object = {}) => ({
    ...common(t), isOneHousehold: false, householdHousingCount: 2, houses: [SELLING, OTHER("2020-01-01")], rentalHousingException: rhe(1), ...o,
  });
  it("x-4 2020-08-03 · 카드 1호 + 명부 D → 주택 수 3 · 3주택 이상 중과(수정 전: 카드 호가 빠져 주택 수 2 · 2주택 중과 531,630,000)", () => {
    const o = calc(notHousehold("2020-08-03") as never);
    expect(o).toMatchObject({ total: 641_355_000, n: 3, type: "multi_house_3plus", cardIds: ID1 });
  });
  it("x-4 2026-07-01 → 3주택 이상 중과 750,486,000(수정 전 2주택 640,761,000)", () => {
    const o = calc(notHousehold("2026-07-01") as never);
    expect(o).toMatchObject({ total: 750_486_000, n: 3, type: "multi_house_3plus", cardIds: ID1 });
  });
  it("x-4 이중 계상 방지 — 명부에 「장기임대」 표시 행이 있으면 카드 행을 더하지 않는다", () => {
    const o = calc(notHousehold("2026-07-01", { houses: [SELLING, house("r", "2016-01-01", { isLongTermRental: true, officialPrice: 400_000_000, region: "capital", regionCode: GANGNAM })] }) as never);
    expect(o.cardIds).toBeUndefined();
  });
  it("x-4 역단언 — 명부 없음 · 세대 주택 수 2 → 카드 행을 더하지 않는다(R5 `householdHousingCount === 1`) · 원시 플래그 2주택 중과 유지", () => {
    const o = calc(notHousehold("2020-08-03", { houses: [], householdHousingCount: 2 }) as never);
    expect(o.cardIds).toBeUndefined();
    expect(o.total).toBe(531_630_000);
  });
  it("x-4 역단언 — 미등기면 더하지 않는다", () => {
    expect(calc(notHousehold("2026-07-01", { isUnregistered: true }) as never).cardIds).toBeUndefined();
  });
});

// MHS2612-MS-12 — 카드 행 ⑨ 처리(00-main S-1 · P-05-V2): 카드 행 취득일은 양도일 자리값이라 「혼인 뒤 새 취득」 단서가 아니라 혼인일 현재 보유로 센다.
describe("MHS2612-MS-12 m-1~m-4 — 혼인 합가 세대 × 카드 행(§167의3⑨)", () => {
  const SP = house("sp", "2012-01-01", { regionCode: SEOCHO, region: "capital", officialPrice: 900_000_000, isApartment: true, mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes" });
  const mm = (ans?: "yes" | "no" | "unknown") => ({ marriageDate: D("2020-01-01"), ...(ans ? { newAcquisitionSinceMarriage: ans } : {}) });
  const m1 = (ans?: "yes" | "no" | "unknown") => ({
    ...common("2020-08-03"), householdHousingCount: 2, houses: [SELLING, SP], marriageMerge: mm(ans), isFirstTransferredInMerge: true, rentalHousingException: rhe(1),
  });
  it("m-1 R2 혼인 합가 ⑳ 성립 · 응답 「아니오」 → 카드 행이 단서가 아니라 혼인일 현재 보유 — 창이 열려 배우자 주택 차감 · 2주택 · 10호 배제 · 세액 77,935,000(불변)", () => {
    const o = calc(m1("no") as never);
    expect(o).toMatchObject({ total: 77_935_000, n: 2, type: "none", reasons: ["only_general_two_house"], cardIds: ID1 });
    expect(o.marriage?.state).toBe("open");
  });
  it.each([["yes", "declared_new_acquisition"], ["unknown", "new_acquisition_unanswered"], [undefined, "new_acquisition_unanswered"]] as const)(
    "m-2 R2 · 응답 %s → 응답 사유(%s)로 창이 닫힌다(카드 행 날짜와 무관) — 3주택 이상 중과(+20퍼센트포인트) 234,410,000(수정 전: 카드 행 없이 2주택 15호 배제 77,935,000)",
    (ans, reason) => {
      const o = calc(m1(ans) as never);
      expect(o).toMatchObject({ total: 234_410_000, n: 3, type: "multi_house_3plus", cardIds: ID1 });
      expect(o.marriage).toMatchObject({ state: "closed", reasons: [reason] });
    },
  );
  it("m-4 R4 명부 없는 혼인 세대 · 카드 2호 · 응답 「아니오」 → 창 열림(혼인일 현재 3주택) · 세액 불변", () => {
    const o = calc({ ...common("2020-08-03"), householdHousingCount: 1, houses: [], marriageMerge: mm("no"), isFirstTransferredInMerge: true, rentalHousingException: rhe(2) } as never);
    expect(o).toMatchObject({ total: 77_935_000, n: 3, type: "none", cardIds: ["임대주택 1호", "임대주택 2호"] });
    expect(o.marriage?.state).toBe("open");
  });
  it("m-4 응답 「모름」 → 응답 사유로 닫힘 · 같은 결론(15호 이전 시기에도 2호 임대라 10호 배제)", () => {
    const o = calc({ ...common("2020-08-03"), householdHousingCount: 1, houses: [], marriageMerge: mm("unknown"), isFirstTransferredInMerge: true, rentalHousingException: rhe(2) } as never);
    expect(o.marriage).toMatchObject({ state: "closed", reasons: ["new_acquisition_unanswered"] });
  });
});

// MHS2612-MS-19 · MS-03 — 0061 합가 carveout: 임대가 명부 밖(카드만)이어도 중과 주택 수에 들어간다
describe("MHS2612-MS-19 0061 합가 × ⑳ 상대 쪽 카드만 — 명부 행과 같은 주택 수", () => {
  const P4 = { officialPrice: 400_000_000, region: "capital", regionCode: GANGNAM, isApartment: true };
  const A = house("a", "2018-09-27", { mergeOrigin: "counterpart_side", ...P4 });
  const B = house("b", "2018-09-27", { mergeOrigin: "counterpart_side", isLongTermRental: true, ...P4 });
  const card = (o: object = {}) => ({
    applyException: true, scenario: "A", priorRentalExemptionHistory: "none", counterpartHouseResidedTwoYears: true,
    rentalUnits: [unit({ businessRegistrationDate: D("2019-09-26"), rentalRegistrationDate: D("2019-09-26"), rentalMonths: 66, mergeOrigin: "counterpart_side", ...o })],
  });
  const f0061 = (t: string, mode: "card" | "roster" | "undeclared", o: { acq?: string; res?: number; merge?: string } = {}) => {
    const sell = house("selling", o.acq ?? "2019-08-08", { regionCode: GANGNAM, region: "capital", officialPrice: 2_000_000_000 });
    const houses = mode === "roster" ? [sell, A, B] : [sell, A];
    return {
      ...common(t), acquisitionDate: D(o.acq ?? "2019-08-08"), residencePeriodMonths: o.res ?? 0, householdHousingCount: houses.length, houses,
      parentalCareMerge: { mergeDate: D(o.merge ?? "2023-06-28"), parentAge: "over_60" }, isFirstTransferredInMerge: true,
      rentalHousingException: mode === "roster" ? { ...card(), rentalUnits: [unit()] } : mode === "undeclared" ? undefined : card(),
    } as Partial<TransferTaxInput>;
  };

  it("표식 — 카드만이면 `cardUnits`(rentalRowId 없음) · 명부 행이면 `rentalRowId`(cardUnits 없음)로 배타", () => {
    const cardOnly = withMergeRentalCarveout(baseTransferInput(f0061("2026-06-01", "card")));
    expect(cardOnly.mergeRentalCarveout?.rentalRowId).toBeUndefined();
    expect(cardOnly.mergeRentalCarveout?.cardUnits).toHaveLength(1);
    expect(cardOnly.rentalHousingException).toBeUndefined();
    const rosterRow = withMergeRentalCarveout(baseTransferInput({ ...f0061("2026-06-01", "roster"), rentalHousingException: card() } as never));
    expect(rosterRow.mergeRentalCarveout).toEqual({ rentalRowId: "b" });
  });

  it("S3 vs S4 — §154① 미충족 2026-06-01: 카드만 = 명부 행 = 3주택 이상 750,486,000(수정 전 카드만 2주택 640,761,000)", () => {
    const s3 = calc(f0061("2026-06-01", "card"));
    const s4 = calc(f0061("2026-06-01", "roster"));
    expect(s4).toMatchObject({ total: 750_486_000, n: 3, type: "multi_house_3plus" });
    expect(s3).toMatchObject({ total: 750_486_000, n: 3, type: "multi_house_3plus", cardIds: ID1 });
  });
  it("S5 vs S6 — 합가 2020-06-28 · 양도 2021-09-01: 카드만 = 명부 행 = 3주택 이상 751,080,000(수정 전 카드만 합가 15호로 배제 421,905,000)", () => {
    const o = { merge: "2020-06-28" };
    expect(calc(f0061("2021-09-01", "card", o))).toMatchObject({ total: 751_080_000, n: 3, type: "multi_house_3plus" });
    expect(calc(f0061("2021-09-01", "roster", o))).toMatchObject({ total: 751_080_000, n: 3, type: "multi_house_3plus" });
  });
  it("S7 — §154① 충족(거주 24개월) 2026-06-01: 주택 수 3 · 합가 15호 배제 유지 · 세액 불변 34,413,500(수정 전 주택 수 2)", () => {
    expect(calc(f0061("2026-06-01", "card", { res: 24 }))).toMatchObject({ total: 34_413_500, n: 3, type: "none", reasons: ["parental_care_merge"], cardIds: ID1 });
  });
  it("S0 역단언 — ⑳ 미선언 대조: carveout이 서지 않아 카드 행이 없다(불변)", () => {
    const o = calc(f0061("2026-06-01", "undeclared"));
    expect(o).toMatchObject({ total: 640_761_000, n: 2, type: "multi_house_2" });
    expect(o.cardIds).toBeUndefined();
  });
  it("m-3 R3 혼인 carveout · 카드만 · 응답 「아니오」 → 창이 열려도 결론 불변 · 「모름」이면 응답 사유로 닫힘", () => {
    const base = f0061("2026-06-01", "card", { res: 24 }) as Record<string, unknown>;
    const mk = (ans: string) => ({ ...base, parentalCareMerge: undefined, marriageMerge: { marriageDate: D("2023-06-28"), newAcquisitionSinceMarriage: ans } }) as never;
    const no = calc(mk("no"));
    expect(no).toMatchObject({ total: 34_413_500, n: 3, type: "none", cardIds: ID1 });
    expect(no.marriage?.state).toBe("open");
    expect(calc(mk("unknown")).marriage).toMatchObject({ state: "closed", reasons: ["new_acquisition_unanswered"] });
  });
});

// MHS2612-MS-12 K — 계산기 ④ → 단건 transfer route(⑫⑭): 핸드오프 모양(명부 0행 · 세대 주택 수 1 · 카드 호)에서 ① 열기·R4가 route까지 닿는다.
describe("MHS2612-MS-12 K1~K3 계산기 route — ① 열기(명부 0행 · 세대 1) × 양도 시기", () => {
  const card = (t: string, units: number, count = 1) => rentalAForm({ transferDate: t, acquisitionDate: "2015-01-01", count, units });
  it.each([
    ["K1 2020-08-03", "2020-08-03", 77_935_000, 240_000_000, "only_one_remaining"],
    ["K2 2021-06-01", "2021-06-01", 77_935_000, 240_000_000, "only_one_remaining"],
    ["K3 2026-07-01", "2026-07-01", 16_236_000, 88_000_000, "only_one_remaining"],
  ])("%s — 카드 2호 · 주택 수 3(거주 + 임대 2) · 중과 배제 · 세액·과세표준 불변(수정 전 STEP 0.5 미실행 — 같은 값)", async (_n, t, total, taxable, reason) => {
    const o = await run(card(t, 2));
    expect(o).toMatchObject({ totalTax: total, taxableGain: taxable, exempt: false, evCount: 3, evType: "none", evReasons: [reason] });
    // 비과세 경로 불변(P-05-V15) — ① 열기는 중과 쪽 술어에만 둔다(`resolveRentalResidenceComposition` 불변)
    expect(o.lthd).toBeGreaterThan(0);
    // route 직렬화 — echo가 응답에 실리고 ⑳ 특례 결과에도 상세(`multiHouseSurchargeDetail`)가 있다
    expect(o.cardIds).toEqual(["임대주택 1호", "임대주택 2호"]);
    expect(o.detailCardIds).toEqual(["임대주택 1호", "임대주택 2호"]);
  });
  it("K1(918) 카드 918 2호 · 명부 0행 · 2020-08-03 → 3주택 이상 중과 · 장특 0 · 234,410,000 — 메뉴 모양(양도 행 1개)과 같은 세액(수정 전 130,185,000 · 장특 400,000,000)", async () => {
    const mk = (houses?: HouseEntry[]) => {
      const f = rentalAForm({ transferDate: "2020-08-03", acquisitionDate: "2015-01-01", count: 1, units: 2, houses });
      for (const u of f.assets[0].rentalHousingException.rentalUnits) u.isExcluded918Rule = true;
      return f;
    };
    const o = await run(mk());
    expect(o).toMatchObject({ totalTax: 234_410_000, evCount: 3, evType: "multi_house_3plus", lthd: 0 });
    expect(o.lthdStep).toBe(RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE);
  });
  it("c-1 카드 1호 2020-08-03 → 주택 수 2 · 10호 배제(only_general_two_house) · 세액 불변", async () => {
    expect(await run(card("2020-08-03", 1))).toMatchObject({ totalTax: 77_935_000, evCount: 2, evType: "none", evReasons: ["only_general_two_house"], cardIds: ["임대주택 1호"] });
  });
  it("x-1 명부에 「장기임대」 표시 2행 + 카드 2호 → 카드 행을 더하지 않는다(echo 없음)", async () => {
    const o = await run(rentalAForm({ transferDate: "2026-07-01", acquisitionDate: "2015-01-01", count: 3, units: 2, houses: rows() }));
    expect(o.cardIds).toBeUndefined();
  });
  it("x-6 카드 2호 + 명부 표시 1행 → 현재 결과 고정: 카드 행을 하나도 더하지 않는다(「전부 아니면 전무」) — 주택 수는 명부 2(양도 + 표시 1) · 2주택 중과 190,685,000", async () => {
    const o = await run(rentalAForm({ transferDate: "2020-08-03", acquisitionDate: "2015-01-01", count: 2, units: 2, houses: [rentalRoster("h1")] }));
    expect(o).toMatchObject({ totalTax: 190_685_000, evCount: 2, evType: "multi_house_2" });
    expect(o.cardIds).toBeUndefined();
  });
  it("x-4 1세대 아님 + 카드 2호 + 명부 D · 2020-08-03 → R5(O-41 기본안): 카드 행을 더해 주택 수 4 · 3주택 이상 중과 641,355,000(수정 전 2주택 중과 531,630,000)", async () => {
    const f = rentalAForm({ transferDate: "2020-08-03", acquisitionDate: "2015-01-01", count: 2, units: 2, houses: [{ ...rentalRoster("d"), isLongTermRental: false, regionCode: "1165010100" }] });
    f.isOneHousehold = false;
    const o = await run(f);
    expect(o).toMatchObject({ totalTax: 641_355_000, evCount: 4, evType: "multi_house_3plus", cardIds: ["임대주택 1호", "임대주택 2호"] });
  });
});

// MHS2612-MS-12 x-2 — 2026-10-14 B 결정(재제안 금지): ⑳ B **성립**에는 카드 행을 더하지 않는다(R2 `scenario === "A"`).
// 시료는 `rental-155-20-b-surcharge-lthd.route.anchor.test.ts`의 B 성립 사실(직전거주주택 양도 · 등록 후 거주 30개월)을 엔진 입력으로 옮긴 것이다.
// B 불성립은 R1이 더한다(별개 갈래 — 이 describe는 성립 갈래만 다룬다).
describe("MHS2612-MS-12 x-2 역단언 — ⑳ 시나리오 B 성립 → 카드 행 미추가", () => {
  const bRhe = () => ({
    ...rhe(1, { rentalMonths: 80, businessRegistrationDate: D("2019-03-01"), rentalRegistrationDate: D("2019-03-01") }, "B"),
    priorResidenceTransferDate: D("2016-08-25"), standardPriceAtAcquisition: 300_000_000, standardPriceAtPriorTransfer: 450_000_000,
    standardPriceAtTransfer: 500_000_000, postRegistrationResidenceMonths: 30, wasRegisteredRentalOrChildcare: true,
  });
  const bBase = { ...common("2026-08-01"), acquisitionDate: D("2009-08-12"), acquisitionPrice: 489_000_000, residencePeriodMonths: 30, householdHousingCount: 2 };
  it.each([
    ["명부 있음(양도 행만) · 세대 2", [SELLING]],
    ["명부 없음 · 세대 2", []],
  ])("%s → 카드 echo 없음 · 주택 수 불변", (_n, houses) => {
    const o = calc({ ...bBase, houses, rentalHousingException: bRhe() } as never);
    // B 성립 시료임을 고정 — 특례 단계가 「적용 불가」가 아니다(불성립이면 R1이 더해 이 역단언이 의미를 잃는다)
     expect(o.r.steps.some((st) => st.label.includes("적용 불가"))).toBe(false);
    expect(o.cardIds).toBeUndefined();
    expect(o.n).toBe(houses.length === 0 ? undefined : 1);
  });
});
