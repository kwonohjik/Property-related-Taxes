/**
 * anchor — 일괄양도 §166⑥ 단서 안분 · 「건물(토지 제외)」 · 매수 · 양쪽 소유 · 같은 날: 안분 키(양도시 기준시가) = 토지분 + 건물분.
 *
 * 계획서 docs/00-pm/building-std-land-only-other-paths.plan.md PR-1 (P1·P2 · Q-2 a · Q-4 a).
 * 수정 전 실측: 판매 블록의 조회가 총액 칸에 토지분만 썼다 — P1(두 칸 경로) 합계 340M → 300M로 덮어씀 · P2(실지취득) 이 자산 안분 양도가 500,000,000(정상 531,250,000).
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

function typed(base: Partial<AssetForm>, steps: Partial<AssetForm>[]): AssetForm {
  let a = { ...makeDefaultAsset(1), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p) } as AssetForm;
  return a;
}

const BUILDING: Partial<AssetForm> = {
  assetId: "b", addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2005-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "200000000",
};
const AREA = { acquisitionArea: "100", transferArea: "100" };
const LAND = {
  ...makeDefaultAsset(2), assetId: "l", addressJibun: "서울 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2010-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
} as AssetForm;

const form = (b: AssetForm) =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "1000000000", bundledSaleMode: "apportioned", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: [b, LAND],
  })) as TransferFormData;

const firstIssue = (f: TransferFormData) => [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;

async function allocated(f: TransferFormData): Promise<number> {
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
  }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as B;
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data.apportionment.apportioned[0].allocatedSalePrice as number;
}

describe("일괄양도 안분 키 — 건물(토지 제외) = 토지분 + 건물분", () => {
  it("K1 P2 실지취득 · 두 부분 → 안분 키 340M · 이 자산 안분 양도가 531,250,000 (수정 전 토지분만 500,000,000)", async () => {
    const b = typed(BUILDING, [AREA, { standardPricePerSqmAtTransfer: "3000000" }, { buildingStandardPriceAtTransfer: "40000000" }]);
    expect(b.standardPriceAtTransfer).toBe("340000000");
    const f = form(b);
    expect(firstIssue(f)).toBeNull();
    expect(await allocated(f)).toBe(531_250_000);
  });

  it("K2 P1 두 칸 경로(환산) — 합계를 만든 뒤 다른 칸의 조회가 총액을 토지분으로 덮으면 ⑧이 막는다", () => {
    const parts = typed({ ...BUILDING, useEstimatedAcquisition: true, fixedAcquisitionPrice: "" }, [
      AREA, { standardPricePerSqmAtAcq: "1000000" }, { buildingStandardPriceAtAcq: "50000000" },
      { standardPricePerSqmAtTransfer: "3000000" }, { buildingStandardPriceAtTransfer: "40000000" },
    ]);
    expect(parts.standardPriceAtTransfer).toBe("340000000");
    // 종전 판매 블록 `StandardPriceInput` 조회: ㎡당 패치 → 총액(토지분) 패치 순서(`StandardPriceInput.tsx:187,198-199`)
    const overwritten = typed(parts, [{ standardPricePerSqmAtTransfer: "3000000" }, { standardPriceAtTransfer: "300000000" }]);
    expect(overwritten.standardPriceAtTransfer).toBe("300000000");
    expect(firstIssue(form(overwritten))?.field).toBe("buildingStandardPriceAtTransfer");
    // 부분 칸을 다시 입력하면 합계가 돌아오고 통과한다
    const fixed = typed(overwritten, [{ buildingStandardPriceAtTransfer: "40000000" }]);
    expect(fixed.standardPriceAtTransfer).toBe("340000000");
    expect(firstIssue(form(fixed))).toBeNull();
  });

  it("K3 옛 저장값(총액 300M만 · 건물분 빈칸) — ⑧이 건물분 칸으로 막는다 (Q-4 a · 수정 전 통과 → 500,000,000)", () => {
    const b = { ...makeDefaultAsset(1), ...BUILDING, ...AREA, standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(firstIssue(form(b))?.field).toBe("buildingStandardPriceAtTransfer");
  });

  it("K4 토지 공시지가가 비면 그 칸으로", () => {
    const b = typed(BUILDING, [AREA, { buildingStandardPriceAtTransfer: "40000000" }]);
    expect(firstIssue(form(b))?.field).toBe("standardPricePerSqmAtTransfer");
  });

  it("K5 대조 — 구분 기재(actual) 모드는 안분 키를 요구하지 않는다", () => {
    const b = { ...makeDefaultAsset(1), ...BUILDING, ...AREA, actualSalePrice: "500000000" } as AssetForm;
    const f = { ...form(b), bundledSaleMode: "actual" } as TransferFormData;
    f.assets = [b, { ...LAND, actualSalePrice: "500000000" }];
    const issue = firstIssue(f);
    expect(issue?.field === "buildingStandardPriceAtTransfer" || issue?.field === "standardPricePerSqmAtTransfer").toBe(false);
  });
});
