/**
 * MHS2612-MS-18 — ⑳ 시나리오 A 거주주택이 다주택 중과 대상이면 장기보유특별공제를 배제한다(소득세법 §95② 괄호).
 *
 * 종전 게이트가 `scenario === "B"`였다 — 2021.2.17. 전 양도(A도 13호 배제 전이라 중과)에서 A만 장특을 받아 세액이 과소였다.
 * 일반 경로 L-1 · 재개발 경로 · 메뉴 세율 영향 카드는 시나리오 구분 없이 같은 판정을 한다.
 * 시료: 강남 거주주택(취득 5억 · 양도 15억 · 거주 48개월) + 카드 918 임대 2호(2019-03-01) + 명부에도 같은 두 호를 「장기임대」로 표시.
 * 판정 보류 갈래(U1~U4 — 명부 없음 · 세대 주택 수 < 1 + 카드 호수)는 P05-O1 (a) — D-2가 남긴 「종전 값(장특 적용) 유지」.
 * (P-05-b가 MS-12 describe를 이 파일에 더한다.)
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
import { rentalAForm } from "../../_helpers/rental-a-lthd-forms";
import { rentalRoster } from "../../_helpers/rental-a-lthd-forms";
import type { RentalAForm } from "../../_helpers/rental-a-lthd-forms";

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
  return {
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
