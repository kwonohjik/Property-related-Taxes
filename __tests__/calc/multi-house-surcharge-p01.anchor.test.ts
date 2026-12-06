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

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const SIM = { acquisitionPrice: 500_000_000, expenses: 0 };

type S0Over = {
  top?: Record<string, unknown>;
  asset?: Record<string, unknown>;
  extraHouses?: number;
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
      houses,
    },
  } as unknown as RulingCase);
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
