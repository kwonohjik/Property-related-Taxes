/**
 * anchor (PR-A2 · 계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4-6) — 겸용 상가 부수토지 비사업용 판정: 화면 → ⑧ → ④ → ⑫ Zod → ⑭ → 엔진 → 응답.
 *
 * 체인(화면 경로): 폼 → `collectStepIssues`(⑧) → `callTransferTaxAPI` 본문(④) → 라우트 Zod(⑫) → 엔진. 바닥면적은 «판정 무영향» 시드 shim이 채우므로, 이 파일은 shim 뒤에 **입력 전 상태로 되돌려** 필수 입력을 검증한다.
 * 시료: 주거 100 / 상가 150 · 정착 100 · 토지 400 · 일반주거 · 수도권 · 1동 해석(주거 < 50% — 구분 칸이 서지 않는다) — 상가 토지 240㎡.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { createDefaultTransferFormData, makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { migrateMixedUseFields } from "@/lib/stores/calc-wizard-asset-mixed-use";

type Form = ReturnType<typeof createDefaultTransferFormData>;
beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const issues = (f: Form): string[] => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => i.message));
async function run(f: Form) {
  let body: unknown;
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => { body = JSON.parse(init.body); return new Response(JSON.stringify({ data: {} }), { status: 200 }); }));
  try { await callTransferTaxAPI(f).catch(() => undefined); } finally { vi.unstubAllGlobals(); }
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json(), body: body as { mixedUse?: Record<string, unknown> } };
}

const MIXED = {
  assetKind: "housing", isMixedUseHouse: true, acquisitionCause: "purchase", acquisitionDate: "2021-06-01", useEstimatedAcquisition: true, addressRoad: "전북 전주시 완산구 1",
  residentialFloorArea: "100", nonResidentialFloorArea: "150", buildingFootprintArea: "100", mixedUseTotalLandArea: "400",
  mixedZoneType: "general_residential", mixedIsMetropolitanArea: true,
  mixedTransferHousingPrice: "500000000", mixedTransferCommercialBuildingPrice: "100000000", mixedTransferLandPricePerSqm: "1000000",
  mixedAcqHousingPrice: "350000000", mixedAcqCommercialBuildingPrice: "80000000", mixedAcqLandPricePerSqm: "750000",
};
function mixedForm(over: Record<string, unknown> = {}): Form {
  const f = createDefaultTransferFormData();
  f.assets[0] = { ...f.assets[0], residenceInputMode: "direct", residencePeriods: [], ...MIXED, ...over } as Form["assets"][number];
  Object.assign(f, {
    transferDate: "2024-06-01", filingDate: "2024-08-31", contractTotalPrice: "1,000,000,000", isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, residencePeriodMonths: "36",
  });
  const filled = rosterForDeclaredCount(withIdentityHousingBuildingStdOnForm(f));
  // shim이 채운 «판정 무영향» 바닥면적을 호출자가 지정한 값(기본 미입력)으로 되돌린다.
  filled.assets[0] = { ...filled.assets[0], mixedCommercialBaseArea: (over.mixedCommercialBaseArea as string | undefined) ?? "" } as Form["assets"][number];
  return filled;
}
const nb = (json: { data: { result: { nonBusinessLandPart?: { commercialSite?: Record<string, unknown>; excessArea: number } } } }) => json.data.result.nonBusinessLandPart;

describe("store 기본값 · ⑧", () => {
  it("🔴 store 기본값은 «미입력»(빈 문자열) · 허가 미이행 false — 기본값으로 계산에 들어가지 않는다", () => {
    const a = makeDefaultAsset(1);
    expect(a.mixedCommercialBaseArea).toBe("");
    expect(a.mixedCommercialUnapproved).toBe(false);
  });
  it("③ 구 이력(키 없음)은 미입력·미이행 아님으로 복원 — 재계산 시 ⑧이 바닥면적을 묻는다", () => {
    const old: Record<string, unknown> = { isMixedUseHouse: true };
    migrateMixedUseFields(old);
    expect(old.mixedCommercialBaseArea).toBe("");
    expect(old.mixedCommercialUnapproved).toBe(false);
  });
  it("⑧: 판정 경로 + 바닥면적 미입력 → 차단", () => {
    expect(issues(mixedForm()).join("|")).toMatch(/건물 전체의 바닥면적\(㎡\)을 입력하세요/);
  });
  it("⑧: 바닥면적을 넣으면 통과 · 허가 미이행이면 바닥면적 없이 통과", () => {
    expect(issues(mixedForm({ mixedCommercialBaseArea: "60" }))).toEqual([]);
    expect(issues(mixedForm({ mixedCommercialUnapproved: true }))).toEqual([]);
  });
});

describe("④ · ⑫ · 엔진 — 화면 경로 전체", () => {
  it("🔑 바닥면적 입력(60) → body 전송 · 200 · 비사업용 파트에 상가 판정 echo(상가 몫 36㎡ · 기준 144㎡ · 초과 96㎡)", async () => {
    const r = await run(mixedForm({ mixedCommercialBaseArea: "60" }));
    expect(r.body.mixedUse?.commercialBuildingBaseArea).toBe(60);
    expect(r.status).toBe(200);
    expect(nb(r.json)?.commercialSite).toMatchObject({ buildingBaseArea: 60, allocatedBaseArea: 36, landArea: 240, multiplier: 4, allowedLandArea: 144, excessArea: 96, unapprovedBuilding: false });
  });
  it("⑫: 바닥면적을 못 싣는 body(미입력)는 Zod가 400으로 막는다 — ⑧을 우회한 직접 호출 방어", async () => {
    const r = await run(mixedForm());
    expect(r.body.mixedUse?.commercialBuildingBaseArea).toBeUndefined();
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("mixedUse.commercialBuildingBaseArea");
  });
  it("허가·사용승인 미이행 → body는 그것만 · 200 · 상가 부수토지 전부(240㎡) 비사업용", async () => {
    const r = await run(mixedForm({ mixedCommercialUnapproved: true, mixedCommercialBaseArea: "60" }));
    expect(r.body.mixedUse?.commercialUnapprovedBuilding).toBe(true);
    expect(r.body.mixedUse?.commercialBuildingBaseArea).toBeUndefined();
    expect(r.status).toBe(200);
    expect(nb(r.json)?.commercialSite).toMatchObject({ unapprovedBuilding: true, excessArea: 240, nonBusinessRatio: 1 });
  });
  it("용도지역 미선택 + 최소 배율로도 초과(토지 250㎡ · F=20 → 상가 몫 12㎡ × 3 = 36㎡ < 상가 토지 150㎡) → ⑧ 차단 · ⑫ 400(zoneType) — 주택 쪽 용도지역 질문이 서지 않는 크기", async () => {
    const f = mixedForm({ mixedUseTotalLandArea: "250", mixedCommercialBaseArea: "20", mixedZoneType: "" });
    expect(issues(f).join("|")).toMatch(/상가 부수토지가 건물 바닥면적의 최소 배율\(3배\)/);
    const r = await run(f);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("mixedUse.zoneType");
  });
});
