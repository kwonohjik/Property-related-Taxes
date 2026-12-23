/**
 * anchor — 「건물(토지 제외)」 두 칸 경로 · 1990.8.30. 전 취득: 토지 칸 옆 「§164④ 환산 계산」이 넣는 ㎡당 값.
 *
 * 계획서 docs/00-pm/building-land-sec164-button.plan.md (Q-1 a — 등급 입력값 저장 안 함).
 * A1: 헬퍼 ㎡당 값 = 엔진 `pricePerSqmAtAcquisition`, 그 값으로 칸이 만드는 토지분 = 엔진 `standardPriceAtAcquisition`(계획서 §3.1 격자).
 * A4: 적용값 + 건물분 → ⑧ 통과 → ④ → route 취득시 기준시가 = 토지분 + 건물분.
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
import { buildingLandSec164ButtonShown, sec164PerSqmFromSlice, type Sec164Slice } from "@/lib/calc/building-land-sec164";
import { calculatePre1990LandValuation } from "@/lib/tax-engine/pre-1990-land-valuation";
import { calcLandStdPriceAtAcq } from "@/lib/calc/transfer-tax-split-acq-mode";
import { round2 } from "@/lib/tax-engine/area-utils";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

const slice = (p1990: number, g: number[], mode: Sec164Slice["pre1990GradeMode"] = "number"): Sec164Slice => ({
  pre1990PricePerSqm_1990: String(p1990), pre1990Grade_current: String(g[0]), pre1990Grade_prev: String(g[1]),
  pre1990Grade_atAcq: String(g[2]), pre1990GradeMode: mode,
});

describe("A1 ㎡당 값 = 엔진 · 칸 토지분 = 엔진 토지 기준시가 (180건)", () => {
  it("격자 전건 일치", () => {
    let n = 0;
    for (const p1990 of [12345, 98760, 345678, 1234567, 2999999]) {
      for (const g of [[150, 160, 140], [200, 200, 180], [90, 95, 93], [301, 290, 250]]) {
        for (const raw of [1, 33.06, 99.17, 123.45, 165.29, 330.58, 661.16, 1234.56, 9876.54]) {
          const area = round2(raw);
          const engine = calculatePre1990LandValuation({
            acquisitionDate: new Date("1987-03-02"), transferDate: new Date("2026-02-16"), areaSqm: area, pricePerSqm_1990: p1990,
            grade_1990_0830: g[0], gradePrev_1990_0830: g[1], gradeAtAcquisition: g[2],
          });
          const per = sec164PerSqmFromSlice(slice(p1990, g), "1987-03-02", "2026-02-16", area);
          expect(per).toBe(engine.pricePerSqmAtAcquisition);
          expect(calcLandStdPriceAtAcq(per!, area)).toBe(engine.standardPriceAtAcquisition);
          n++;
        }
      }
    }
    expect(n).toBe(180);
  });

  it("입력이 모자라거나 등급이 범위 밖이면 null", () => {
    expect(sec164PerSqmFromSlice({ ...slice(100000, [150, 160, 140]), pre1990Grade_prev: "" }, "1987-03-02", "2026-02-16", 100)).toBeNull();
    expect(sec164PerSqmFromSlice(slice(0, [150, 160, 140]), "1987-03-02", "2026-02-16", 100)).toBeNull();
    expect(sec164PerSqmFromSlice(slice(100000, [150, 160, 0.5]), "1987-03-02", "2026-02-16", 100)).toBeNull();
  });

  it("등급가액 직접 입력 모드도 엔진과 같다", () => {
    const engine = calculatePre1990LandValuation({
      acquisitionDate: new Date("1987-03-02"), transferDate: new Date("2026-02-16"), areaSqm: 100, pricePerSqm_1990: 500000,
      grade_1990_0830: { gradeValue: 60000 }, gradePrev_1990_0830: { gradeValue: 50000 }, gradeAtAcquisition: { gradeValue: 30000 },
    });
    expect(sec164PerSqmFromSlice(slice(500000, [60000, 50000, 30000], "value"), "1987-03-02", "2026-02-16", 100)).toBe(engine.pricePerSqmAtAcquisition);
  });
});

const BASE: Partial<AssetForm> = {
  addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "1987-03-02", actualSalePrice: "1,000,000,000", useEstimatedAcquisition: true, fixedAcquisitionPrice: "",
};

describe("A2 버튼 노출 술어", () => {
  const a = (over: Partial<AssetForm>) => ({ ...makeDefaultAsset(1), ...BASE, ...over }) as AssetForm;
  it("1990-08-29 보임 · 1990-08-30 안 보임", () => {
    expect(buildingLandSec164ButtonShown(a({ acquisitionDate: "1990-08-29" }))).toBe(true);
    expect(buildingLandSec164ButtonShown(a({ acquisitionDate: "1990-08-30" }))).toBe(false);
  });
  it("두 칸 경로 밖(토지 자산·별개 취득·건물만 소유)이면 안 보임", () => {
    expect(buildingLandSec164ButtonShown(a({ assetKind: "land" }))).toBe(false);
    expect(buildingLandSec164ButtonShown(a({ hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "1987-03-02" }))).toBe(false);
    expect(buildingLandSec164ButtonShown(a({ selfOwns: "building_only" }))).toBe(false);
  });
});

describe("A4 적용값 → ⑧ → ④ → route", () => {
  it("취득시 기준시가 = §164④ 토지분 + 건물분", async () => {
    const per = sec164PerSqmFromSlice(slice(345678, [150, 160, 140]), "1987-03-02", "2026-02-16", 100)!;
    let a = { ...makeDefaultAsset(1), ...BASE } as AssetForm;
    for (const p of [
      { acquisitionArea: "100", transferArea: "100" },
      { standardPricePerSqmAtAcq: String(per) }, // 「적용」
      { buildingStandardPriceAtAcq: "30000000" },
      { standardPricePerSqmAtTransfer: "3000000" },
      { buildingStandardPriceAtTransfer: "40000000" },
    ] as Partial<AssetForm>[]) a = { ...a, ...withBuildingStdTotals(a, p) } as AssetForm;
    const land = calcLandStdPriceAtAcq(per, 100)!;
    expect(a.standardPriceAtAcq).toBe(String(land + 30_000_000));

    const f = rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
      transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
      contractTotalPrice: "1000000000", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [a],
    })) as TransferFormData;
    expect([0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null).toBeNull();

    let body: B = {};
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
    }));
    try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
    const json = (await res.json()) as B;
    expect(res.status, JSON.stringify(json.error)).toBe(200);
    expect(body.standardPriceAtAcquisition).toBe(land + 30_000_000);
    expect(body.standardPriceAtTransfer).toBe(340_000_000);
  });
});
