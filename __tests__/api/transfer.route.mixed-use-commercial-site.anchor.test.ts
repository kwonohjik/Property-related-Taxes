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

/**
 * PR-A3 — OH-17(1세대1주택 비과세 · 12억 이하 · 주거 150 > 상가 100) · 1동: 화면 경로에서도 엔진이 바닥면적을 읽는다.
 * 토지 1000㎡ · 정착 100㎡ · F=100 → 상가 토지 400㎡ · 비과세 한도 초과 비율 0.7 · 기준면적 초과 비율 0.6 → 비사업용 0.6(작은 쪽 · 계획서 Q-C ⓐ).
 */
describe("PR-A3 — OH-17 · 1동 화면 경로", () => {
  // 거주 3년(취득일~양도일) — 1세대1주택 비과세 요건(영 §154①)을 채워 OH-17 경로에 들어간다.
  const OH17 = {
    residentialFloorArea: "150", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "1000", mixedBuildingUnit: "dong",
    residenceInputMode: "interval", residencePeriods: [{ id: "p1", moveInDate: "2021-06-01", moveOutDate: "2024-06-01" }],
  };
  it("⑧: 바닥면적 미입력이면 묻는다(엔진이 읽는 값) · 입력하면 통과", () => {
    expect(issues(mixedForm(OH17)).join("|")).toMatch(/건물 전체의 바닥면적\(㎡\)을 입력하세요/);
    expect(issues(mixedForm({ ...OH17, mixedCommercialBaseArea: "100" }))).toEqual([]);
  });
  it("🔑 ④ → ⑫ → 엔진: 200 · 상가 판정 echo에 겹침 비율(한도 초과 0.7 · 적용 0.6) · 상가 몫 54,600,000 비사업용", async () => {
    const r = await run(mixedForm({ ...OH17, mixedCommercialBaseArea: "100" }));
    expect(r.body.mixedUse?.commercialBuildingBaseArea).toBe(100);
    expect(r.status).toBe(200);
    const res = (r.json as { data: { result: { commercialPart: { deemedHouseBy154_3Main?: boolean; limitExcessTaxableLandGain?: number } } } }).data.result;
    expect(res.commercialPart.deemedHouseBy154_3Main).toBe(true); // OH-17 경로 확인
    expect(nb(r.json)?.commercialSite).toMatchObject({ allocatedBaseArea: 40, landArea: 400, allowedLandArea: 160, nonBusinessRatio: 0.6, oh17Dong: { limitExcessRatio: 0.7, appliedRatio: 0.6 } });
    expect(res.commercialPart.limitExcessTaxableLandGain).toBeGreaterThan(0); // 남은 몫은 일반 과세
  });
});

// ─── PR-A4a — 「지방세법 시행령」 §101①2호 나목(상가 건물 시가표준액 100분의 2 미달) · ⑫ · ⑭ ───
// 화면 칸(④)은 PR-A4b — 여기서는 화면 body에 값을 넣어 직접 보내 ⑫가 strip하지 않고 엔진까지 닿는지만 고정한다.
describe("PR-A4a — 나목 ⑫ · ⑭ 도달", () => {
  async function postWithStd(f: Form, std: number | string) {
    const r = await run(f);
    const body = { ...(r.body as Record<string, unknown>), mixedUse: { ...r.body.mixedUse, commercialBuildingLocalStdPrice: std } };
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
    return { status: res.status, json: await res.json() };
  }
  it("🔑 상가 건물 4,799,999원 < 상가 부수토지(240㎡ × 1,000,000 = 240,000,000)의 100분의 2 → 200 · 기준면적 = 상가 몫 36㎡ × 1 · 초과 204㎡", async () => {
    const r = await postWithStd(mixedForm({ mixedCommercialBaseArea: "60" }), 4_799_999);
    expect(r.status).toBe(200);
    expect(nb(r.json)?.commercialSite).toMatchObject({
      allocatedBaseArea: 36, landArea: 240, multiplier: 1, allowedLandArea: 36, excessArea: 204,
      stdPriceTest: { buildingStdPrice: 4_799_999, landStdPrice: 240_000_000, below: true },
    });
  });
  it("⑫: 정수 양수만 받는다 — 0·소수는 400", async () => {
    for (const bad of [0, 1.5]) expect((await postWithStd(mixedForm({ mixedCommercialBaseArea: "60" }), bad)).status).toBe(400);
  });
});

// ─── PR-A4b — 나목 화면 경로(폼 → ④ → ⑫ → 엔진) · ⑧ ───
describe("PR-A4b — 상가 건물 시가표준액 화면 경로", () => {
  it("⑧: 상가 부수토지(240㎡) > 상가 몫 바닥면적(36㎡)인데 시가표준액이 비면 묻는다 · 입력하면 통과", () => {
    const f = mixedForm({ mixedCommercialBaseArea: "60" });
    f.assets[0] = { ...f.assets[0], mixedCommercialLocalStdPrice: "" };
    expect(issues(f).some((m) => m.includes("상가 부분 건물의 시가표준액"))).toBe(true);
    f.assets[0] = { ...f.assets[0], mixedCommercialLocalStdPrice: "4,799,999" };
    expect(issues(f).some((m) => m.includes("상가 부분 건물의 시가표준액"))).toBe(false);
  });
  it("🔑 4,799,999원 입력 → ④ 전송 → ⑫ → 엔진 200 · 100분의 2 미달 · 기준면적 = 상가 몫 36㎡ × 1", async () => {
    const r = await run(mixedForm({ mixedCommercialBaseArea: "60", mixedCommercialLocalStdPrice: "4,799,999" }));
    expect(r.body.mixedUse?.commercialBuildingLocalStdPrice).toBe(4_799_999);
    expect(r.status).toBe(200);
    expect(nb(r.json)?.commercialSite).toMatchObject({ multiplier: 1, allowedLandArea: 36, excessArea: 204, stdPriceTest: { landStdPrice: 240_000_000, below: true } });
  });
  it("④: 바닥면적이 상가 부수토지 이상(F=400 → 상가 몫 240㎡)이면 칸이 숨고 값도 싣지 않는다", async () => {
    const r = await run(mixedForm({ mixedCommercialBaseArea: "400", mixedCommercialLocalStdPrice: "4,799,999" }));
    expect(r.body.mixedUse?.commercialBuildingLocalStdPrice).toBeUndefined();
    expect(r.status).toBe(200);
  });
  it("⑫: 시가표준액을 못 싣는 body는 400(mixedUse.commercialBuildingLocalStdPrice) — ⑧을 우회한 직접 호출 방어", async () => {
    const f = mixedForm({ mixedCommercialBaseArea: "60" });
    f.assets[0] = { ...f.assets[0], mixedCommercialLocalStdPrice: "" };
    const r = await run(f);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("mixedUse.commercialBuildingLocalStdPrice");
  });
});
