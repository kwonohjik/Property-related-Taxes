/**
 * anchor — 「건물(토지 제외)」 토지·건물 소유자 분리(같은 날): 취득시 기준시가 = 토지분 + 건물분.
 *
 * 계획서 docs/00-pm/building-std-land-only-other-paths.plan.md PR-2 (P4·P5 · Q-3 a · Q-4 a).
 * 엔진은 비주택 소유자 분리의 건물분을 「총액 − 토지분」으로 구한다(`calcDerivedBuildingStdAtAcq`). 종전 위젯은 총액에 토지분만 써서
 * 건물분이 0이었다 — 실측(2026-12-23 probe): 건물만 소유 · 증여 결정세액 16,626,176(정상 697,058) · 매매 환산 16,626,176(정상 0).
 * 총액을 두 부분의 합으로 맞추면 엔진·④·⑫를 바꾸지 않고 건물분이 복원된다(Q-3 a).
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
import { withBuildingStdTotals, buildingStdAcqTwoPartsApplies } from "@/lib/calc/building-std-two-parts";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

function typed(base: Partial<AssetForm>, steps: Partial<AssetForm>[]): AssetForm {
  let a = { ...makeDefaultAsset(1), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p) } as AssetForm;
  return a;
}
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

const OWNER = { addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", transferType: "regular", actualSalePrice: "1,000,000,000",
  selfOwns: "building_only", hasSeperateLandAcquisitionDate: true } as Partial<AssetForm>;
const GIFT = { ...OWNER, acquisitionCause: "gift", acquisitionDate: "2015-06-01", landAcquisitionDate: "2015-06-01", fixedAcquisitionPrice: "300000000" } as Partial<AssetForm>;
const PURCHASE = { ...OWNER, acquisitionCause: "purchase", acquisitionDate: "2005-06-01", landAcquisitionDate: "2005-06-01", useEstimatedAcquisition: true } as Partial<AssetForm>;
const AREA = { acquisitionArea: "100", transferArea: "100" };
const ACQ_LAND = { standardPricePerSqmAtAcq: "1000000" };
const ACQ_BUILDING = { buildingStandardPriceAtAcq: "50000000" };
const TRANSFER = [{ standardPricePerSqmAtTransfer: "3000000" }, { buildingStandardPriceAtTransfer: "40000000" }];

describe("소유자 분리 건물 — 취득시 기준시가 = 토지분 + 건물분", () => {
  it("O1 P4 증여 · 건물만 소유 — 두 부분 → 총액 150M · 결정세액 697,058 (수정 전 토지분만 16,626,176)", async () => {
    const a = typed(GIFT, [AREA, ACQ_LAND, ACQ_BUILDING, ...TRANSFER]);
    expect(buildingStdAcqTwoPartsApplies(a)).toBe(true);
    expect(a.standardPriceAtAcq).toBe("150000000");
    const f = form(a);
    expect(firstIssue(f)).toBeNull();
    const { body, result } = await run(f);
    expect(body.standardPriceAtAcquisition).toBe(150_000_000);
    expect(result.determinedTax).toBe(697_058);
  });

  it("O2 P5 매매 환산 · 건물만 소유 — 두 부분 → 결정세액 0 (수정 전 16,626,176)", async () => {
    const a = typed(PURCHASE, [AREA, ACQ_LAND, ACQ_BUILDING, ...TRANSFER, { standardPriceAtTransfer: "340000000" }]);
    expect(a.standardPriceAtAcq).toBe("150000000");
    const f = form(a);
    expect(firstIssue(f)).toBeNull();
    const { result } = await run(f);
    expect(result.determinedTax).toBe(0);
  });

  it("O3 건물분이 비면 ⑧ V8-B가 그 칸으로 — 조회로 채운 토지분만으로는 계산하지 않는다", () => {
    const a = typed(GIFT, [AREA, ACQ_LAND, ...TRANSFER]);
    expect(a.standardPriceAtAcq).toBe("");
    expect(firstIssue(form(a))?.field).toBe("buildingStandardPriceAtAcq");
  });

  it("O4 옛 저장값(총액 = 토지분만 · 건물분 빈칸) — ⑧이 막는다 (Q-4 a · 수정 전 통과)", () => {
    const a = { ...makeDefaultAsset(1), ...GIFT, ...AREA, ...ACQ_LAND, standardPriceAtAcq: "100000000",
      standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000" } as AssetForm;
    expect(firstIssue(form(a))?.field).toBe("buildingStandardPriceAtAcq");
  });

  it("O5 덮어쓴 총액(건물분은 있는데 총액이 토지분) — ⑧이 막는다", () => {
    const a = typed(PURCHASE, [AREA, ACQ_LAND, ACQ_BUILDING, ...TRANSFER, { standardPriceAtTransfer: "340000000" }, { standardPriceAtAcq: "100000000" }]);
    expect(a.standardPriceAtAcq).toBe("100000000");
    expect(firstIssue(form(a))?.field).toBe("buildingStandardPriceAtAcq");
  });

  it("O6 대조 — 별개 취득(날짜가 다름)·주택 소유자 분리·토지 자산은 범위 밖", () => {
    expect(buildingStdAcqTwoPartsApplies({ ...makeDefaultAsset(1), ...PURCHASE, landAcquisitionDate: "2003-01-01" } as AssetForm)).toBe(false);
    expect(buildingStdAcqTwoPartsApplies({ ...makeDefaultAsset(1), ...GIFT, assetKind: "housing" } as AssetForm)).toBe(false);
    expect(buildingStdAcqTwoPartsApplies({ ...makeDefaultAsset(1), ...GIFT, assetKind: "land" } as AssetForm)).toBe(false);
    expect(buildingStdAcqTwoPartsApplies({ ...makeDefaultAsset(1), ...GIFT, transferType: "burdened_gift" } as AssetForm)).toBe(false);
  });
});
