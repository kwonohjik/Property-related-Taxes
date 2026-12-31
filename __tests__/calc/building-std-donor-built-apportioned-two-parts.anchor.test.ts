/**
 * anchor — 일괄양도 안분 · 이월과세 「증여자 신축」 건물(토지 제외): 안분 키(양도시 기준시가) = 토지분 + 건물분 (V-10 Q-1 a).
 *
 * 계획서 `docs/00-pm/building-std-carryover-c-donor-built-key.plan.md` §6.1 (사용자 결정 2026-12-24 모두 (a)).
 * 수정 전: V-5 술어가 증여자 신축을 뺐다(③ 카드가 같은 칸을 그린다는 전제 — 일체 주택에만 맞다). 건물(토지 제외)은 판매 블록에
 * 종전 위젯(토지 조회 → 총액 = 토지분)만 남아 키 300M(토지분만)이어도 ⑧을 통과하고 결정세액이 6,840,441원 많았다(주·두 번째 자산 같음).
 * 경로: 화면 패치(`withBuildingStdTotals`) → ⑧ → ④ → route(세율 mock).
 * 시료(§1.2): 증여 등기 2024-05-01 · 증여자 취득·신축 2022-01-10 · 일반 환산(증여자 취득시 기준시가 2억 · 환산 분모 3억 4천만) ·
 * 100㎡ · 양도시 ㎡당 3,000,000 · 건물분 4천만 · 토지(동반) 2020-06-01 매수 1억 · 계약 총액 10억 · 양도 2026-02-16 · §114조의2 가산세 걸림.
 * C1·C2는 이월과세 C(주 자산) + 함께 양도가 ⑧·⑫에서 막힌다는 Q-2 (a) 근거를 고정한다(§1.5 v1.1 시료).
 * 가산세(penaltyTax)는 계획서 `docs/00-pm/donor-built-114-2-penalty-land-base.plan.md` PR-2(사용자 결정 2026-12-24 Q-1 a · Q-4 a)로 **건물분 기준**이 됐다 —
 *   증여자 취득 당시 토지분 1억 7천만(㎡당 170만 × 100㎡) + 건물분 3천만 = 2억(ACQ_SPLIT). 옛 기대값(자산 전체 · 부수토지 포함) → 새 기대값:
 *   DB1·DB2 15,625,000 → 2,343,750 (totalTax 220,252,010 → 205,642,635) · 헤드라인 옛 키 14,705,882 → 2,205,882 · DB8b 15,625,000 → 2,343,750.
 *   이 파일이 지키는 것은 안분 키(양도가액 배분)와 결정세액 — 가산세 값이 바뀌어도 그 축은 그대로다(결정세액은 모두 같다).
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
import { withBuildingStdTotals } from "@/lib/calc/building-std-two-parts";
import { buildingStdTransferTwoPartsApplies } from "@/lib/calc/building-std-two-parts";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

const BUILT: Partial<AssetForm> = {
  addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "carryover_gift", transferType: "regular",
  useEstimatedAcquisition: false, acquisitionDate: "2024-05-01",
  carryover: {
    ...CARRYOVER_DEFAULTS, giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2022-01-10",
    useEstimatedAcquisition: true, estimationMode: "general", donorStandardPriceAtAcquisition: "200000000", donorStandardPriceAtTransfer: "340000000",
    giftDateValuation: "800000000", giftTaxAmount: "0", donorRelation: "lineal", donorSameHousehold: "no",
    donorBuilt: true, donorBuiltType: "new", donorBuiltDate: "2022-01-10",
    // PR-2 Q-4 a — 증여자 취득 당시 토지분 + 건물분 = 2억 (⑧이 요구 · 종전에는 칸이 없었다)
    donorBuiltLandPricePerSqm: "1700000", donorBuiltLandArea: "100", donorBuiltBuildingStdAtAcq: "30000000",
  },
} as Partial<AssetForm>;
const AREA = { acquisitionArea: "100", transferArea: "100" };
const PARTS = [AREA, { standardPricePerSqmAtTransfer: "3000000" }, { buildingStandardPriceAtTransfer: "40000000" }];
const LAND = {
  addressJibun: "서울 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2020-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
} as Partial<AssetForm>;

/** 화면 순서대로 자산 패치를 적용한다 — 자산 위치(`isNonPrimary`)는 기록 호출처(`CompanionAssetsSection` idx > 0)와 같다. */
function typed(id: number, base: Partial<AssetForm>, steps: Partial<AssetForm>[], isNonPrimary = false): AssetForm {
  let a = { ...makeDefaultAsset(id), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p, { isNonPrimary }) } as AssetForm;
  return a;
}
/** 증여자 신축 건물(`b`)과 토지를 함께 양도한다 — `second`면 토지가 주 자산. */
function bundle(b: AssetForm, second = false, mode = "apportioned"): TransferFormData {
  const land = { ...makeDefaultAsset(second ? 1 : 2), ...LAND } as AssetForm;
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "1000000000", bundledSaleMode: mode, householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: second ? [land, b] : [b, land],
  })) as TransferFormData;
}
const built = (second: boolean, over: Partial<AssetForm> = {}) => ({ ...makeDefaultAsset(second ? 2 : 1), ...BUILT, ...AREA, ...over }) as AssetForm;

const firstIssue = (f: TransferFormData) => [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;

async function post(f: TransferFormData): Promise<{ status: number; json: B; body: B }> {
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
  }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as B, body };
}
async function run(f: TransferFormData, buildingId: string) {
  const { status, json, body } = await post(f);
  expect(status, JSON.stringify(json.error)).toBe(200);
  const agg = json.data.aggregated as B;
  const buildingRow = (json.data.apportionment.apportioned as B[]).find((r) => r.propertyId === buildingId || r.assetId === buildingId) ?? json.data.apportionment.apportioned[0];
  return { allocated: buildingRow.allocatedSalePrice as number, determined: agg.determinedTax as number, penalty: agg.penaltyTax as number, total: agg.totalTax as number, body };
}

describe("[DB1·DB2] 증여자 신축 건물 — 부분 입력 → 키 340M · ⑧ 통과 · 결정세액 184,604,100 · 가산세 건물분 2,343,750 (수정 전 술어 false · 총액을 쓰지 않음)", () => {
  it("DB1 주 자산", async () => {
    const b = typed(1, BUILT, PARTS);
    expect(buildingStdTransferTwoPartsApplies(b)).toBe(true);
    expect(b.standardPriceAtTransfer).toBe("340000000");
    const f = bundle(b);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f, b.assetId);
    expect(r.body.standardPriceAtTransferForApportion).toBe(340_000_000);
    expect([r.allocated, r.determined, r.penalty, r.total]).toEqual([531_250_000, 184_604_100, 2_343_750, 205_642_635]);
  });
  it("DB2 두 번째 자산(토지가 주) — 같은 값 · companionAssets[0] 키 340M", async () => {
    const b = typed(2, BUILT, PARTS, true);
    expect(buildingStdTransferTwoPartsApplies(b, { isNonPrimary: true })).toBe(true);
    expect(b.standardPriceAtTransfer).toBe("340000000");
    const f = bundle(b, true);
    expect(firstIssue(f)).toBeNull();
    const { status, json, body } = await post(f);
    expect(status, JSON.stringify(json.error)).toBe(200);
    expect(body.companionAssets[0].standardPriceAtTransferForApportion).toBe(340_000_000);
    const agg = json.data.aggregated as B;
    expect([agg.determinedTax, agg.penaltyTax, agg.totalTax]).toEqual([184_604_100, 2_343_750, 205_642_635]);
  });
});

describe("[DB3a·DB3b·DB4] 옛 기록 — ⑧이 빠진 칸을 지목한다 (수정 전 ⑧ 통과 → 결정세액 191,444,541 · +6,840,441)", () => {
  for (const second of [false, true]) {
    const where = second ? "두 번째 자산" : "주 자산";
    const idx = second ? 1 : 0;
    it(`DB3a ${where} — 「㎡당 3,000,000 · 건물분 빈칸 · 총액 300M」(종전 위젯으로 조회만 한 기록) → 건물분 칸 · 입력 요구 문구`, () => {
      const issue = firstIssue(bundle(built(second, { standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000" }), second));
      expect([issue?.assetIndex, issue?.field]).toEqual([idx, "buildingStandardPriceAtTransfer"]);
      expect(issue?.message).toContain("양도시 건물 기준시가를 입력하세요");
    });
    it(`DB3b ${where} — 옛 키 300M + 부분 칸 둘 다(건물분 4천만) → 건물분 칸 · STALE 문구`, () => {
      const issue = firstIssue(bundle(built(second, { standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000", standardPriceAtTransfer: "300000000" }), second));
      expect([issue?.assetIndex, issue?.field]).toEqual([idx, "buildingStandardPriceAtTransfer"]);
      expect(issue?.message).toContain("합계가 토지분 + 건물분과 다릅니다");
    });
    it(`DB4 ${where} — 토지 공시지가 빈칸 → 그 칸`, () => {
      const issue = firstIssue(bundle(typed(second ? 2 : 1, BUILT, [AREA, { buildingStandardPriceAtTransfer: "40000000" }], second), second));
      expect([issue?.assetIndex, issue?.field]).toEqual([idx, "standardPricePerSqmAtTransfer"]);
    });
  }
  it("헤드라인 — 옛 키 300M을 ⑧ 없이 route에 보내면 결정세액 191,444,541 = 바른 키보다 6,840,441 많다(⑧이 막아야 하는 이유)", async () => {
    const fixed = await run(bundle(typed(1, BUILT, PARTS)), "");
    const old = await run(bundle(built(false, { standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000", standardPriceAtTransfer: "300000000" })), "");
    // PR-2: 가산세가 건물분 기준이 되어 옛 키의 가산세 14,705,882 → 2,205,882 · totalTax 226,765,465 → 213,015,465 · totalTax 차이 6,513,455 → 7,372,830 (결정세액 차이는 그대로)
    expect([old.allocated, old.determined, old.penalty, old.total]).toEqual([500_000_000, 191_444_541, 2_205_882, 213_015_465]);
    expect([old.determined - fixed.determined, old.total - fixed.total]).toEqual([6_840_441, 7_372_830]);
  });
});

describe("[DB5~DB7] 대조 · 회귀 가드", () => {
  it("DB5 일체 주택 증여자 신축 — 술어 false (③ `TransferStdPriceCard`가 받는다)", () => {
    const h = built(false, { assetKind: "housing" });
    expect([buildingStdTransferTwoPartsApplies(h), buildingStdTransferTwoPartsApplies(h, { isNonPrimary: true })]).toEqual([false, false]);
  });
  it("DB6 단건 — 면적 패치로 총액이 비어도 결정세액 48,988,870 같다(환산 분모는 이월과세 블록 값)", async () => {
    const one = (a: AssetForm) =>
      rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
        transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
        contractTotalPrice: "500000000", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [{ ...a, actualSalePrice: "500000000" }],
      })) as TransferFormData;
    // PR-2: 증여자 신축(신축)은 이제 양도 당시 토지분·건물분을 요구한다(그 칸이 있으면 면적 패치가 총액을 다시 쓴다) — 「총액이 비는」 이 시료는 토글을 끈 이월과세 건물로 잰다
    const withTotal = built(false, { standardPriceAtTransfer: "340000000", carryover: { ...BUILT.carryover!, donorBuilt: false, donorBuiltType: "", donorBuiltDate: "" } } as Partial<AssetForm>);
    const patched = { ...withTotal, ...withBuildingStdTotals(withTotal, { transferArea: "100" }) } as AssetForm;
    expect(patched.standardPriceAtTransfer).toBe("");
    const tax = async (a: AssetForm) => {
      const { status, json } = await post(one(a));
      expect(status, JSON.stringify(json.error)).toBe(200);
      return json.data.result.determinedTax as number;
    };
    expect([await tax(patched), await tax(withTotal)]).toEqual([48_988_870, 48_988_870]);
  });
  it("DB7 함께 양도 · 구분 기재 · 총액 빈칸 → ⑧ 통과 · 결정세액 191,444,541", async () => {
    // PR-2: 증여자 신축 카드 (나)가 요구하는 양도 당시 토지분·건물분을 채운다(총액 칸은 빈칸 그대로)
    const b = built(false, { standardPriceAtTransfer: "", actualSalePrice: "500000000", standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000" });
    const f = bundle(b, false, "actual");
    f.assets = [b, { ...f.assets[1], actualSalePrice: "500000000" }];
    expect(firstIssue(f)).toBeNull();
    const r = await run(f, b.assetId);
    expect(r.determined).toBe(191_444_541);
  });
});

/**
 * 리뷰 후속 — 자산 단위 환산 플래그 잔재(`useEstimatedAcquisition: true`)가 남은 이월과세 건물. 매매·환산으로 고른 뒤 취득원인을 이월과세로 바꾸면
 * 플래그가 남고(`giftEstimationClearPatch`는 증여·상속만 지운다), 이월과세 카드에는 그 라디오가 없어 끌 수 없다.
 * 수정 전: 술어가 잔재를 보고 false → 판매 블록 종전 위젯 · 옛 키 300M이 ⑧을 통과 · 결정세액 191,444,541(+6,840,441). 증여자 신축이 아닌 V-5 이월과세 건물도 같았다.
 */
describe("[DB8] 자산 단위 환산 플래그 잔재 — 이월과세 건물은 잔재를 읽지 않는다", () => {
  const RES = { useEstimatedAcquisition: true } as Partial<AssetForm>;
  const NOT_BUILT = { carryover: { ...BUILT.carryover!, donorBuilt: false, donorBuiltType: "", donorBuiltDate: "" } } as Partial<AssetForm>;
  const ACTUAL = { carryover: { ...BUILT.carryover!, useEstimatedAcquisition: false, estimationMode: null, donorAcquisitionPrice: "200000000" } } as Partial<AssetForm>;
  for (const second of [false, true]) {
    const where = second ? "두 번째 자산" : "주 자산";
    const idx = second ? 1 : 0;
    for (const [name, extra] of [["증여자 신축", {}], ["증여자 신축 아님(V-5)", NOT_BUILT], ["증여자 실가", ACTUAL]] as const) {
      it(`DB8a ${where} · ${name} — 잔재 + 옛 키 300M → 술어 true · ⑧ 건물분 칸`, () => {
        const b = built(second, { ...extra, ...RES, standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000" });
        expect(buildingStdTransferTwoPartsApplies(b, { isNonPrimary: second })).toBe(true);
        const issue = firstIssue(bundle(b, second));
        expect([issue?.assetIndex, issue?.field]).toEqual([idx, "buildingStandardPriceAtTransfer"]);
      });
    }
  }
  it("DB8b 주 자산 · 잔재 — 부분 입력 → 키 340M · ⑧ 통과 · 결정세액 184,604,100 (수정 전 총액 빈칸 · ⑧ standardPriceAtTransfer)", async () => {
    const b = typed(1, { ...BUILT, ...RES }, PARTS);
    expect(b.standardPriceAtTransfer).toBe("340000000");
    const f = bundle(b);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f, b.assetId);
    expect(r.body.standardPriceAtTransferForApportion).toBe(340_000_000);
    expect([r.determined, r.penalty]).toEqual([184_604_100, 2_343_750]);
  });
  // 2026-12-24 기대값 변경(계획서 carryover-actual-stale-estimated-flag Q-6 b): 종전 「신축 잔재는 범위 밖(false) — ④가 환산으로 계산」 → true.
  //   신축(자가건축) 화면에도 자산 단위 산정 방식 라디오가 없고 ④가 잔재를 읽지 않게 됐다(Q-1 a) — 이월과세와 같은 쪽이다.
  it("DB8c 신축(본인 건축)의 잔재도 이월과세처럼 범위 안 — ④가 잔재를 읽지 않는다", () => {
    const n = built(false, { acquisitionCause: "newConstruction", ...RES, standardPriceAtTransfer: "340000000" });
    expect(buildingStdTransferTwoPartsApplies(n)).toBe(true);
  });
});

/** §1.5 v1.1 시료 — 건물(토지 제외) · 이월과세 C(토지·건물 파트) · 단건이면 ⑧ 통과 · 200. */
const C_ASSET: Partial<AssetForm> = {
  addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "carryover_gift", carryoverDonorSplit: true, transferType: "regular",
  useEstimatedAcquisition: false, acquisitionDate: "2018-06-01", ...AREA,
  carryover: {
    ...CARRYOVER_DEFAULTS, giftRegistryDate: "2018-06-01", donorAcquisitionDate: "2005-06-01", donorAcquisitionPrice: "200000000", useEstimatedAcquisition: false,
    giftTaxCalculated: "0", giftTaxBase: "500000000", donorRelation: "lineal", donorSameHousehold: "no",
  },
  landCarryover: { ...CARRYOVER_DEFAULTS, donorAcquisitionDate: "1995-03-01", donorAcquisitionPrice: "50000000" },
  landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000",
  standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000", standardPriceAtTransfer: "340000000", landStandardPriceAtTransfer: "300000000",
} as Partial<AssetForm>;
const cAsset = (land: string, building: string, actual: string) =>
  ({ ...makeDefaultAsset(1), ...C_ASSET, saleSplitMode: "actual", landTransferPrice: land, buildingTransferPrice: building, actualSalePrice: actual }) as AssetForm;

describe("[C1·C2] 이월과세 C(주 자산) + 함께 양도 — ⑧·⑫가 막는다 (Q-2 a 근거 · 세액 영향 0)", () => {
  it("C0 대조 — 같은 시료 단건은 ⑧ 통과 · 200", async () => {
    const f = rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
      transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
      contractTotalPrice: "1000000000", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [cAsset("800000000", "200000000", "1000000000")],
    })) as TransferFormData;
    expect(firstIssue(f)).toBeNull();
    const { status, json } = await post(f);
    expect(status, JSON.stringify(json.error)).toBe(200);
  });
  for (const mode of ["apportioned", "actual"] as const) {
    it(`C1 ${mode} — ⑧ 첫 오류 carryoverDonorSplit · route 400 fieldErrors.landCarryoverPart`, async () => {
      const c = cAsset("400000000", "100000000", mode === "actual" ? "500000000" : "");
      const f = bundle(c, false, mode);
      if (mode === "actual") f.assets = [c, { ...f.assets[1], actualSalePrice: "500000000" }];
      const issue = firstIssue(f);
      expect([issue?.assetIndex, issue?.field]).toEqual([0, "carryoverDonorSplit"]);
      const { status, json } = await post(f);
      expect(status).toBe(400);
      expect(Object.keys(json.error.fieldErrors)).toEqual(["landCarryoverPart"]);
      expect(json.error.fieldErrors.landCarryoverPart[0]).toContain("첫 자산의 토지·건물 파트 이월과세를 지원하지 않습니다");
    });
  }
  it("C2 C를 끈 직후 — 총액을 다시 쓰지 않고 V-5 두 칸이 받는다 · 남은 300M은 STALE · 빈칸은 UNRECORDED (건물분 칸)", () => {
    const c = cAsset("400000000", "100000000", "");
    expect(withBuildingStdTotals(c, { carryoverDonorSplit: false })).toEqual({ carryoverDonorSplit: false });
    const off = (total: string) => ({ ...c, carryoverDonorSplit: false, standardPriceAtTransfer: total }) as AssetForm;
    expect(buildingStdTransferTwoPartsApplies(off("300000000"))).toBe(true);
    const stale = firstIssue(bundle(off("300000000")));
    const unrec = firstIssue(bundle(off("")));
    expect([stale?.field, unrec?.field]).toEqual(["buildingStandardPriceAtTransfer", "buildingStandardPriceAtTransfer"]);
    expect(stale?.message).toContain("합계가 토지분 + 건물분과 다릅니다");
    expect(unrec?.message).toContain("합계가 아직 기록되지 않았습니다");
  });
});
