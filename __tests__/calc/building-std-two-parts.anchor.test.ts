/**
 * anchor — 「건물(토지 제외)」 · 매매 · 양쪽 본인 소유 · 같은 날 취득 · 환산: 기준시가 총액 = 토지분(가목) + 건물분(나목).
 *
 * 종전 화면은 토지용 「단가 × 면적」 위젯으로 총액에 가목만 채웠다 — 같은 입력에서 결정세액 158,886,666(토지분만) vs
 * 128,270,588(토지분 + 건물분). 계획서 docs/00-pm/building-std-total-land-only.plan.md (Q-1 a · Q-2 a).
 * 경로: 화면 패치(`withBuildingStdTotals`) → ⑧ → ④ → route(세율 mock).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { POST } from "@/app/api/calc/transfer/route";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { validateStepDetailed } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { withBuildingStdTotals } from "@/lib/calc/building-std-two-parts";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

const form = (a: AssetForm) =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "1000000000", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [a],
  })) as TransferFormData;

const firstIssue = (f: TransferFormData) => [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;

async function run(f: TransferFormData) {
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
  }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as B;
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return { body, result: (json.data?.result ?? json.data) as B };
}

/** 화면 입력 순서대로 패치를 적용한다(각 칸의 onChange = 한 패치). */
function typed(base: Partial<AssetForm>, steps: Partial<AssetForm>[]): AssetForm {
  let a = { ...makeDefaultAsset(1), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p) } as AssetForm;
  return a;
}

const BASE: Partial<AssetForm> = {
  addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2005-06-01", actualSalePrice: "1,000,000,000",
  useEstimatedAcquisition: true, fixedAcquisitionPrice: "",
};
const LAND_STEPS: Partial<AssetForm>[] = [
  { acquisitionArea: "100", transferArea: "100" }, // ① 기본정보 「same」 면적 칸
  { standardPricePerSqmAtAcq: "1000000" },
  { standardPricePerSqmAtTransfer: "3000000" },
];
const BUILDING_STEPS: Partial<AssetForm>[] = [{ buildingStandardPriceAtAcq: "50000000" }, { buildingStandardPriceAtTransfer: "40000000" }];

describe("건물(토지 제외) 기준시가 총액 = 토지분 + 건물분", () => {
  it("T1 두 부분을 넣으면 총액 = 합 · 결정세액 128,270,588(종전 토지분만 158,886,666)", async () => {
    const a = typed(BASE, [...LAND_STEPS, ...BUILDING_STEPS]);
    expect(a.standardPriceAtAcq).toBe("150000000");
    expect(a.standardPriceAtTransfer).toBe("340000000");
    const f = form(a);
    expect(firstIssue(f)).toBeNull();
    const { body, result } = await run(f);
    expect(body.standardPriceAtAcquisition).toBe(150_000_000);
    expect(body.standardPriceAtTransfer).toBe(340_000_000);
    expect(result.transferGain).toBe(554_323_530);
    expect(result.determinedTax).toBe(128_270_588);
  });

  it("T2 ① 기본정보에서 면적을 고치면 두 총액이 따라간다", () => {
    const a = typed(BASE, [...LAND_STEPS, ...BUILDING_STEPS, { acquisitionArea: "50", transferArea: "50" }]);
    expect(a.standardPriceAtAcq).toBe(String(50_000_000 + 50_000_000));
    expect(a.standardPriceAtTransfer).toBe(String(150_000_000 + 40_000_000));
  });

  it("T3 건물분이 비면 ⑧이 막는다 — 조회로 채운 토지분만으로는 계산하지 않는다(Q-2 a)", () => {
    const a = typed(BASE, LAND_STEPS);
    expect(a.standardPriceAtAcq).toBe("");
    const issue = firstIssue(form(a));
    expect(issue?.field).toBe("buildingStandardPriceAtAcq");
  });

  it("T4 옛 저장값(총액만 · 건물분 빈칸)도 ⑧이 막는다", () => {
    const a = { ...makeDefaultAsset(1), ...BASE, acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtAcq: "1000000",
      standardPricePerSqmAtTransfer: "3000000", standardPriceAtAcq: "100000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(firstIssue(form(a))?.field).toBe("buildingStandardPriceAtAcq");
  });

  it("T5 대조 — 토지 자산은 그대로(총액을 덧붙이지 않는다)", () => {
    const a = typed({ ...BASE, assetKind: "land" }, [...LAND_STEPS, { standardPriceAtAcq: "100000000" }]);
    expect(a.standardPriceAtAcq).toBe("100000000");
  });

  it("T6 대조 — 종류를 건물로 바꾸기만 하면 총액을 지우지 않는다(되돌리면 복원)", () => {
    const land = { ...makeDefaultAsset(1), ...BASE, assetKind: "land", standardPriceAtAcq: "100000000" } as AssetForm;
    const b = { ...land, ...withBuildingStdTotals(land, { assetKind: "building" }) } as AssetForm;
    expect(b.standardPriceAtAcq).toBe("100000000");
  });
});
