/**
 * anchor — 종부령 §4① 사원용주택등 화면 파이프라인(⑧④⑫⑭ → 엔진).
 * 술어 `otherExclusionKind`·`validateOtherExclusionInputs`·`otherExclusionApiFields`(lib/calc/comprehensive-other-exclusion.ts) ·
 * 엔진 판정은 __tests__/tax-engine/comprehensive-exclusion-section4.anchor.test.ts.
 * 종전엔 건설사업자 미분양·문화유산·종교·노인복지 4유형의 otherInfo를 보내지 않아, 요건을 갖췄다고 답해도 늘 「합산배제 미신청」이었다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn().mockRejectedValue(new Error("offline")) };
});

import { POST } from "@/app/api/calc/comprehensive/route";
import { callComprehensiveApi } from "@/lib/calc/comprehensive-api";
import { validateRequiredExclusionAndLandInputs } from "@/lib/calc/comprehensive-api";
import { defaultFormData, makeProperty, normalizeComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";
import type { ComprehensiveFormData, PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";
import { COMPREHENSIVE_EXCL as E } from "@/lib/tax-engine/legal-codes";

type Result = { isExcluded: boolean; reason: string; failReasons?: string[] };
type Excl = { excludedCount: number; propertyResults: Result[] };
type Body = { properties: { otherInfo?: Record<string, unknown> }[] };

async function bodyOf(form: ComprehensiveFormData): Promise<Body> {
  let body: Body = { properties: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: { body: string }) => {
      body = JSON.parse(init.body);
      return new Response(JSON.stringify({ data: {} }), { status: 200 });
    }),
  );
  try {
    await callComprehensiveApi(form).catch(() => undefined);
  } finally {
    vi.unstubAllGlobals();
  }
  return body;
}

async function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/calc/comprehensive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

/** 화면 경로 끝까지 — ⑧ 통과를 먼저 확인하고 ④ 본문을 route에 보낸다 */
async function run(form: ComprehensiveFormData): Promise<{ excl: Excl; body: Body }> {
  expect(validateRequiredExclusionAndLandInputs(form)).toBeNull();
  const body = await bodyOf(form);
  const res = await post(body);
  expect(res.status).toBe(200);
  const excl = ((await res.json()) as { data: { aggregationExclusion: Excl } }).data.aggregationExclusion;
  return { excl, body };
}

const form = (over: Partial<PropertyEntry>, year = "2025"): ComprehensiveFormData =>
  ({
    ...defaultFormData,
    assessmentYear: year,
    properties: [
      { ...makeProperty(), assessedValue: "500,000,000", area: "100", ...over },
      { ...makeProperty(), assessedValue: "1,500,000,000" },
    ],
  }) as ComprehensiveFormData;

describe("⑧ — 비운 칸은 화면에서 먼저 막는다", () => {
  it("유형별 필수 칸 (미분양·사원용·문화유산·노인복지)", () => {
    expect(validateRequiredExclusionAndLandInputs(form({ exclusionType: "unsold_housing" }))).toMatch(/사업계획승인/);
    expect(validateRequiredExclusionAndLandInputs(form({ exclusionType: "employee_housing" }))).toMatch(/전세금/);
    expect(validateRequiredExclusionAndLandInputs(form({ exclusionType: "cultural_heritage" }))).toMatch(/등록문화유산/);
    expect(validateRequiredExclusionAndLandInputs(form({ exclusionType: "senior_welfare" }))).toMatch(/노인복지주택/);
  });
  it("2021~2022 건축허가자는 단서 칸까지 필수, 2023년분부터는 묻지 않는다", () => {
    const permit: Partial<PropertyEntry> = {
      exclusionType: "unsold_housing",
      unsoldApprovalKind: "building_act_11",
      unsoldBusinessRegistered: "yes",
      unsoldBuiltAndOwned: "yes",
      unsoldFirstPropertyTaxDate: "2021-06-01",
    };
    expect(validateRequiredExclusionAndLandInputs(form(permit, "2022"))).toMatch(/주택법 §54/);
    expect(validateRequiredExclusionAndLandInputs(form(permit, "2023"))).toBeNull();
  });
});

describe("④⑭ → 엔진 — 요건을 확인하면 합산배제가 성립한다", () => {
  it("등록문화유산: 예 → 성립 · otherInfo가 전송된다(종전 미전송)", async () => {
    const { excl, body } = await run(form({ exclusionType: "cultural_heritage", heritageRegistered: "yes" }));
    expect(body.properties[0].otherInfo).toEqual({ heritageRegistered: true });
    expect(excl.propertyResults[0].isExcluded).toBe(true);
    expect(excl.propertyResults[0].reason).toBe(E.CULTURAL_HERITAGE);
  });
  it("등록문화유산: 아니오 → 불성립 사유가 나온다", async () => {
    const { excl } = await run(form({ exclusionType: "cultural_heritage", heritageRegistered: "no" }));
    expect(excl.propertyResults[0].failReasons).toEqual([E.HERITAGE_NOT_REGISTERED]);
  });
  it("노인복지주택: 예 → 성립", async () => {
    const { excl } = await run(form({ exclusionType: "senior_welfare", seniorHousingInstaller: "yes" }));
    expect(excl.propertyResults[0].isExcluded).toBe(true);
  });
  it("사원용: 100㎡·공시가격 5억·무상 → 성립 (종전엔 85㎡ 초과로 불성립)", async () => {
    const { excl, body } = await run(
      form({ exclusionType: "employee_housing", isProvidedToEmployee: true, employeeDeposit: "0", employeeExcludedRelation: "no" }),
    );
    expect(body.properties[0].otherInfo).toMatchObject({ employeeDepositWon: 0, employeeExcludedRelation: false, isProvidedToEmployee: true });
    expect(excl.propertyResults[0].isExcluded).toBe(true);
  });
  it("사원용: 제외 대상 종업원이면 불성립", async () => {
    const { excl } = await run(
      form({ exclusionType: "employee_housing", isProvidedToEmployee: true, employeeDeposit: "0", employeeExcludedRelation: "yes" }),
    );
    expect(excl.propertyResults[0].failReasons).toEqual([E.EMPLOYEE_EXCLUDED_RELATION]);
  });
  it("미분양: 최초 성립일이 body에서 Date로 바뀌어 5년을 계산한다 — 2023.6.1. 성립이면 성립, 2016.6.1.이면 5년 만료(2025는 7년 경과조치 밖)", async () => {
    const facts: Partial<PropertyEntry> = {
      exclusionType: "unsold_housing",
      unsoldApprovalKind: "housing_act_15",
      unsoldBusinessRegistered: "yes",
      unsoldBuiltAndOwned: "yes",
    };
    const fresh = await run(form({ ...facts, unsoldFirstPropertyTaxDate: "2023-06-01" }));
    expect(fresh.body.properties[0].otherInfo).toMatchObject({ unsoldFirstPropertyTaxDate: "2023-06-01" });
    expect(fresh.excl.propertyResults[0].isExcluded).toBe(true);
    const old = await run(form({ ...facts, unsoldFirstPropertyTaxDate: "2016-06-01" }));
    expect(old.excl.propertyResults[0].failReasons).toEqual([E.UNSOLD_PERIOD_EXPIRED]);
  });
});

describe("③ normalize — 기존 저장값(레거시 유형)", () => {
  const entry = (exclusionType: string) =>
    normalizeComprehensiveFormData({
      ...defaultFormData,
      properties: [{ ...makeProperty(), exclusionType: exclusionType as PropertyEntry["exclusionType"] }],
    } as ComprehensiveFormData).properties[0];

  it("developer_unsold는 같은 §4①3호 미분양주택으로 합치고, 종교단체(§4①6호 삭제)는 합산배제 미신청으로 돌린다", () => {
    expect(entry("developer_unsold").exclusionType).toBe("unsold_housing");
    expect(entry("religious").exclusionType).toBe("none");
    expect(entry("cultural_heritage").exclusionType).toBe("cultural_heritage");
  });
  it("신규 칸이 없는 구 세션은 「아직 답하지 않음」으로 채운다", () => {
    const legacy = { ...makeProperty() } as Record<string, unknown>;
    for (const k of ["unsoldApprovalKind", "unsoldBusinessRegistered", "employeeDeposit", "heritageRegistered", "seniorHousingInstaller"]) delete legacy[k];
    const p = normalizeComprehensiveFormData({ ...defaultFormData, properties: [legacy] } as unknown as ComprehensiveFormData).properties[0];
    expect(p.unsoldApprovalKind).toBe("");
    expect(p.employeeDeposit).toBe("");
    expect(p.heritageRegistered).toBe("");
  });
});

describe("어린이집(4호) — ⑧④⑭ → 엔진", () => {
  const daycare: Partial<PropertyEntry> = {
    exclusionType: "daycare_housing",
    daycareKind: "licensed_non_public",
    daycareHouseholdOperated: "yes",
    daycareOperatingNow: "yes",
    daycareNumberDate: "2015-06-01",
  };
  it("⑧ 비운 칸은 화면에서 막는다 — 구분·세대원·운영·부여일 순", () => {
    expect(validateRequiredExclusionAndLandInputs(form({ exclusionType: "daycare_housing" }))).toMatch(/인가받은 국공립 외/);
    expect(validateRequiredExclusionAndLandInputs(form({ ...daycare, daycareHouseholdOperated: "" }))).toMatch(/세대원이 인가/);
    expect(validateRequiredExclusionAndLandInputs(form({ ...daycare, daycareOperatingNow: "" }))).toMatch(/운영 중/);
    expect(validateRequiredExclusionAndLandInputs(form({ ...daycare, daycareNumberDate: "" }))).toMatch(/고유번호 부여일/);
  });
  it("⑧ 2021년분은 어린이집 구분을 묻지 않고, 5년이 안 찼을 때만 충족 간주 사유를 묻는다", () => {
    expect(validateRequiredExclusionAndLandInputs(form({ ...daycare, daycareKind: "" }, "2021"))).toBeNull();
    expect(validateRequiredExclusionAndLandInputs(form({ ...daycare, daycareNumberDate: "2023-06-01" }))).toMatch(/충족 간주 사유/);
    expect(validateRequiredExclusionAndLandInputs(form({ ...daycare, daycareNumberDate: "2023-06-01", daycareDeemedReason: "no" }))).toBeNull();
  });
  it("요건을 갖추면 성립 · 고유번호 부여일이 Date로 바뀌어 5년을 계산한다", async () => {
    const { excl, body } = await run(form(daycare));
    expect(body.properties[0].otherInfo).toMatchObject({ daycareKind: "licensed_non_public", daycareNumberDate: "2015-06-01", daycareHouseholdOperated: true });
    expect(excl.propertyResults[0].isExcluded).toBe(true);
    const short = await run(form({ ...daycare, daycareNumberDate: "2023-06-01", daycareDeemedReason: "no" }));
    expect(short.excl.propertyResults[0].failReasons).toEqual([E.DAYCARE_PERIOD_SHORT]);
  });
});

describe("요건 확인형 호(2·5·7·13·18~27호) — ⑧④⑭ → 엔진", () => {
  it("⑧ 비운 칸은 화면에서 막는다 — 날짜 먼저, 그다음 확인 칸", () => {
    expect(validateRequiredExclusionAndLandInputs(form({ exclusionType: "dormitory" }))).toMatch(/기숙사/);
    expect(validateRequiredExclusionAndLandInputs(form({ exclusionType: "demolition_planned" }))).toMatch(/취득일/);
    const dated: Partial<PropertyEntry> = { exclusionType: "demolition_planned", section4Dates: { acquisitionDate: "2024-06-01" } };
    expect(validateRequiredExclusionAndLandInputs(form(dated))).toMatch(/멸실시킬 목적/);
  });
  it("⑧ 3년이 지난 21호만 「정당한 사유」 칸을 묻는다", () => {
    const base: Partial<PropertyEntry> = { exclusionType: "demolition_planned", section4Facts: { builder: "yes" } };
    expect(validateRequiredExclusionAndLandInputs(form({ ...base, section4Dates: { acquisitionDate: "2024-06-01" } }))).toBeNull();
    expect(validateRequiredExclusionAndLandInputs(form({ ...base, section4Dates: { acquisitionDate: "2021-06-01" } }))).toMatch(/정당한 사유/);
  });
  it("⑧ 시행 전 호는 막지 않고 엔진이 「○년분부터」 사유를 낸다", async () => {
    const { excl } = await run(form({ exclusionType: "equity_accumulation" }, "2023"));
    expect(excl.propertyResults[0].isExcluded).toBe(false);
    expect(excl.propertyResults[0].failReasons?.[0]).toContain("2024년분부터");
  });
  it("기숙사: 예 → 성립 · otherInfo에 확인 사실이 전송된다(종전엔 선택지가 없었다)", async () => {
    const { excl, body } = await run(form({ exclusionType: "dormitory", section4Facts: { dorm: "yes" } }));
    expect(body.properties[0].otherInfo).toEqual({ section4Facts: { dorm: true }, section4Dates: {} });
    expect(excl.propertyResults[0].isExcluded).toBe(true);
  });
  it("공사대금으로 받은 미분양(5호): 날짜가 body에서 Date로 바뀌어 5년을 계산한다", async () => {
    const facts = { received: "yes" as const };
    const fresh = await run(form({ exclusionType: "in_kind_unsold", section4Facts: facts, section4Dates: { firstTaxDate: "2023-06-01" } }));
    expect(fresh.body.properties[0].otherInfo).toMatchObject({ section4Dates: { firstTaxDate: "2023-06-01" } });
    expect(fresh.excl.propertyResults[0].isExcluded).toBe(true);
    const old = await run(form({ exclusionType: "in_kind_unsold", section4Facts: facts, section4Dates: { firstTaxDate: "2018-06-01" } }));
    expect(old.excl.propertyResults[0].isExcluded).toBe(false);
  });
  it("③ normalize — 기존 저장값에 없는 section4 칸은 빈 객체로 채운다", () => {
    const legacy = { ...makeProperty() } as Record<string, unknown>;
    delete legacy.section4Facts;
    delete legacy.section4Dates;
    const p = normalizeComprehensiveFormData({ ...defaultFormData, properties: [legacy] } as unknown as ComprehensiveFormData).properties[0];
    expect(p.section4Facts).toEqual({});
    expect(p.section4Dates).toEqual({});
  });
});
