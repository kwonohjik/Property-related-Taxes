/**
 * anchor — 일괄양도 안분 · 비매매(증여·상속·이월과세·신축) 「건물(토지 제외)」 · 양쪽 소유 · 같은 날: 안분 키(양도시 기준시가) = 토지분 + 건물분 (V-5).
 *
 * 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §4 (Q-1 a · Q-2 a · Q-3 a · Q-4 a — 사용자 결정 2026-12-23).
 * V-5 Q-3의 「증여자 신축 제외」는 V-10(`docs/00-pm/building-std-carryover-c-donor-built-key.plan.md` Q-1 a)에서 없앴다 — 짝 anchor:
 * `building-std-donor-built-apportioned-two-parts.anchor.test.ts`.
 * 수정 전: 판매 블록이 토지용 「단가 × 면적」 위젯이라 조회하면 키가 토지분(300M)만 — 증여 결정세액 202,410,000(정상 199,785,000) · ⑧ 통과.
 * 경로: 화면 패치(`withBuildingStdTotals`) → ⑧ → ④ → route(세율 mock). 시료: 건물 100㎡ · 양도시 ㎡당 3,000,000 · 건물분 4천만 ·
 * 토지(동반) 2020-06-01 매수 1억 · 계약 총액 10억 · 양도 2026-02-16.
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
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { withBuildingStdTotals, buildingStdTransferTwoPartsApplies } from "@/lib/calc/building-std-two-parts";
import { acqEstimatedLeaf } from "@/lib/calc/acq-estimated-leaf";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

function typed(base: Partial<AssetForm>, steps: Partial<AssetForm>[]): AssetForm {
  let a = { ...makeDefaultAsset(1), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p) } as AssetForm;
  return a;
}

const COMMON: Partial<AssetForm> = { assetId: "b", addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", transferType: "regular", useEstimatedAcquisition: false };
const GIFT: Partial<AssetForm> = { ...COMMON, acquisitionCause: "gift", acquisitionDate: "2005-06-01", fixedAcquisitionPrice: "200000000" };
const INHERIT: Partial<AssetForm> = {
  ...COMMON, acquisitionCause: "inheritance", acquisitionDate: "2005-06-01", inheritanceStartDate: "2005-06-01", decedentAcquisitionDate: "1995-01-01", publishedValueAtInheritance: "200000000",
};
const NEW: Partial<AssetForm> = { ...COMMON, acquisitionCause: "newConstruction", acquisitionDate: "2005-06-01", occupancyApprovalDate: "2005-06-01", fixedAcquisitionPrice: "200000000" } as Partial<AssetForm>;
const CARRY: Partial<AssetForm> = {
  ...COMMON, acquisitionCause: "carryover_gift", acquisitionDate: "2018-06-01",
  carryover: {
    ...CARRYOVER_DEFAULTS, giftRegistryDate: "2018-06-01", donorAcquisitionDate: "2005-06-01", donorAcquisitionPrice: "200000000", useEstimatedAcquisition: false,
    giftDateValuation: "250000000", giftTaxAmount: "0", donorRelation: "spouse", donorSameHousehold: "no",
  },
} as Partial<AssetForm>;
const PRE_DEEMED: Partial<AssetForm> = {
  ...COMMON, acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01",
};
const AREA = { acquisitionArea: "100", transferArea: "100" };
const PARTS = [AREA, { standardPricePerSqmAtTransfer: "3000000" }, { buildingStandardPriceAtTransfer: "40000000" }];
const LAND = {
  ...makeDefaultAsset(2), assetId: "l", addressJibun: "서울 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2020-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
} as AssetForm;

const form = (b: AssetForm, mode = "apportioned") =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "1000000000", bundledSaleMode: mode, householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: [b, LAND],
  })) as TransferFormData;

const firstIssue = (f: TransferFormData) => [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;

async function run(f: TransferFormData): Promise<{ allocated: number; determined: number; key: number }> {
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
  }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as B;
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return {
    allocated: json.data.apportionment.apportioned[0].allocatedSalePrice as number,
    determined: (json.data.aggregated?.determinedTax ?? json.data.result?.determinedTax) as number,
    key: body.standardPriceAtTransferForApportion ?? body.standardPriceAtTransfer,
  };
}

describe("[V1~V3] 증여·상속·신축 — 부분 입력 → 키 340M · 안분 양도가 531,250,000 · 결정세액 199,785,000 (수정 전 키 300M · 202,410,000)", () => {
  for (const [name, base] of [["증여", GIFT], ["상속(피상속인 취득일)", INHERIT], ["신축(사용승인일)", NEW]] as const) {
    it(name, async () => {
      const b = typed(base, PARTS);
      expect(buildingStdTransferTwoPartsApplies(b)).toBe(true);
      expect(b.standardPriceAtTransfer).toBe("340000000");
      const f = form(b);
      expect(firstIssue(f)).toBeNull();
      const r = await run(f);
      expect([r.allocated, r.determined]).toEqual([531_250_000, 199_785_000]);
    });
  }
});

describe("[V4] 이월과세(증여) — 부분 입력 → 키 340M (수정 전 토지분만보다 결정세액 525,000 적다)", () => {
  it("이월과세", async () => {
    const b = typed(CARRY, PARTS);
    expect(b.standardPriceAtTransfer).toBe("340000000");
    const f = form(b);
    expect(firstIssue(f)).toBeNull();
    const fixed = await run(f);
    const old = await run(form({ ...b, standardPriceAtTransfer: "300000000" } as AssetForm));
    expect([fixed.allocated, fixed.determined]).toEqual([531_250_000, 203_985_000]);
    expect(old.determined - fixed.determined).toBe(525_000);
  });
});

describe("[V5·V6] ⑧ — 빠진 칸을 지목한다", () => {
  it("V5 옛 저장값(총액 300M만 · 건물분 빈칸) → 건물분 칸 (Q-4 a · 수정 전 통과 → 202,410,000)", () => {
    const b = { ...makeDefaultAsset(1), ...GIFT, ...AREA, standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(firstIssue(form(b))?.field).toBe("buildingStandardPriceAtTransfer");
  });
  it("V6 토지 공시지가 빈칸 → 그 칸", () => {
    const b = typed(GIFT, [AREA, { buildingStandardPriceAtTransfer: "40000000" }]);
    expect(firstIssue(form(b))?.field).toBe("standardPricePerSqmAtTransfer");
  });
});

describe("[V7~V10] 빼는 경로 · 대조", () => {
  it("V7 의제취득일 전 상속 — 술어 false · 면적 패치가 ③ 분모 총액 340M을 지우지 않는다 (Q-2 a)", () => {
    const b = { ...makeDefaultAsset(1), ...PRE_DEEMED, ...AREA, standardPriceAtTransfer: "340000000" } as AssetForm;
    expect(buildingStdTransferTwoPartsApplies(b)).toBe(false);
    const after = { ...b, ...withBuildingStdTotals(b, { transferArea: "120" }) } as AssetForm;
    expect(after.standardPriceAtTransfer).toBe("340000000");
  });
  it("V8 D2(건물 증여 + 토지 매매)·P4 B(건물 이월과세 + 토지 매매) — 토지 취득일 빈칸·같은 날이어도 술어 false", () => {
    for (const landAcquisitionDate of ["", "2005-06-01"]) {
      const d2 = { ...makeDefaultAsset(1), ...GIFT, hasSeperateLandAcquisitionDate: true, landCauseHost: "gift", landAcquisitionCause: "purchase", landAcquisitionDate } as AssetForm;
      const pb = { ...makeDefaultAsset(1), ...CARRY, hasSeperateLandAcquisitionDate: true, landCauseHost: "carryover_gift", landAcquisitionCause: "purchase", landAcquisitionDate } as AssetForm;
      expect([buildingStdTransferTwoPartsApplies(d2), buildingStdTransferTwoPartsApplies(pb)]).toEqual([false, false]);
    }
  });
  it("V8a 화면에 없는 옛 「취득일 다름」 플래그만 남은 증여 건물(D2 아님) — ④가 분리 없음으로 읽으므로 범위 안 · 옛 키 300M이면 ⑧이 건물분 칸", () => {
    const stale = { ...makeDefaultAsset(1), ...GIFT, ...AREA, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2000-01-01", standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(buildingStdTransferTwoPartsApplies(stale)).toBe(true);
    expect(firstIssue(form(stale))?.field).toBe("buildingStandardPriceAtTransfer");
  });
  it("V8′ 이월과세 C(증여자 분리)는 주 자산이면 술어 false · 두 번째 이후 자산이면 C가 꺼져 범위 안 / 증여자 신축 건물은 위치와 무관하게 범위 안(V-10 Q-1 a — ③ 카드는 일체 주택에서만 칸을 그린다)", () => {
    const c = { ...makeDefaultAsset(1), ...CARRY, carryoverDonorSplit: true } as AssetForm;
    const built = { ...makeDefaultAsset(1), ...CARRY, carryover: { ...CARRY.carryover!, useEstimatedAcquisition: true, estimationMode: "general", donorBuilt: true } } as AssetForm;
    const notBuilt = { ...built, carryover: { ...built.carryover!, donorBuilt: false } } as AssetForm;
    expect([buildingStdTransferTwoPartsApplies(c), buildingStdTransferTwoPartsApplies(built), buildingStdTransferTwoPartsApplies(notBuilt)]).toEqual([false, true, true]);
    expect([buildingStdTransferTwoPartsApplies(c, { isNonPrimary: true }), buildingStdTransferTwoPartsApplies(built, { isNonPrimary: true })]).toEqual([true, true]);
  });
  it("V8″ 두 번째 자산의 C 잔재 · 옛 키 300M — ⑧이 건물분 칸 (수정 전 통과 · 결정세액 525,000 과다)", () => {
    const c = { ...makeDefaultAsset(2), ...CARRY, ...AREA, assetId: "b", carryoverDonorSplit: true, standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    const f = form(c);
    f.assets = [{ ...LAND, assetId: "l" }, c];
    expect(firstIssue(f)?.field).toBe("buildingStandardPriceAtTransfer");
  });
  it("V7′ 의제취득일 경계 — 증여 1980·상속 1984-12-31은 false(③ 분모 보존) · 상속·증여 1985-01-01은 true", () => {
    const at = (cause: "gift" | "inheritance", d: string) =>
      ({ ...makeDefaultAsset(1), ...COMMON, acquisitionCause: cause, acquisitionDate: d, ...(cause === "inheritance" ? { inheritanceStartDate: d, decedentAcquisitionDate: "1975-01-01" } : { donorAcquisitionDate: "1975-01-01" }) }) as AssetForm;
    expect([at("gift", "1980-01-01"), at("inheritance", "1984-12-31"), at("inheritance", "1985-01-01"), at("gift", "1985-01-01")].map((a) => buildingStdTransferTwoPartsApplies(a))).toEqual([false, false, true, true]);
  });
  // 2026-12-24 기대값 변경(계획서 carryover-actual-stale-estimated-flag Q-6 b): 종전 「술어 false · 면적 패치가 340M을 지우지 않는다」 →
  //   「술어 true · 면적 패치가 총액을 비워도 ④가 환산으로 보내지 않는다」. 종전 전제(④가 잔재로 환산 계산)가 Q-1 a로 사라졌다.
  it("V8‴ 신축 건물의 자산 단위 환산 플래그 잔재(그 라디오가 없는 카드) — 술어 true · ④가 잔재를 읽지 않으므로 면적 패치가 총액을 비워도 된다", () => {
    const n = { ...makeDefaultAsset(1), ...NEW, ...AREA, useEstimatedAcquisition: true, standardPriceAtTransfer: "340000000" } as AssetForm;
    expect(buildingStdTransferTwoPartsApplies(n)).toBe(true);
    const patched = { ...n, ...withBuildingStdTotals(n, { transferArea: "100" }) } as AssetForm;
    expect(patched.standardPriceAtTransfer).toBe("");
    expect(acqEstimatedLeaf(patched).isEstimated).toBe(false);
  });
  it("V9 대조 — 구분 기재(actual) 모드는 안분 키를 요구하지 않는다", () => {
    const b = { ...makeDefaultAsset(1), ...GIFT, ...AREA, actualSalePrice: "500000000" } as AssetForm;
    const f = form(b, "actual");
    f.assets = [b, { ...LAND, actualSalePrice: "500000000" }];
    const issue = firstIssue(f);
    expect(issue?.field === "buildingStandardPriceAtTransfer" || issue?.field === "standardPricePerSqmAtTransfer").toBe(false);
  });
  it("V10 단건 증여 건물 — 면적 패치로 총액이 비어도 세액이 같다(그 모드에서 이 값을 읽는 곳이 없다)", async () => {
    const one = (a: AssetForm) =>
      rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
        transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
        contractTotalPrice: "500000000", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [{ ...a, actualSalePrice: "500000000" }],
      })) as TransferFormData;
    const withTotal = { ...makeDefaultAsset(1), ...GIFT, ...AREA, standardPriceAtTransfer: "340000000" } as AssetForm;
    const patched = { ...withTotal, ...withBuildingStdTotals(withTotal, { transferArea: "100" }) } as AssetForm;
    expect(patched.standardPriceAtTransfer).toBe("");
    const tax = async (a: AssetForm) => {
      let body: B = {};
      vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
        body = JSON.parse(String(init?.body));
        return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
      }));
      try { await callTransferTaxAPI(one(a)); } finally { vi.unstubAllGlobals(); }
      const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
      const json = (await res.json()) as B;
      expect(res.status, JSON.stringify(json.error)).toBe(200);
      return json.data.result.totalTax as number;
    };
    expect(await tax(patched)).toBe(await tax(withTotal));
  });
});
