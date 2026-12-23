/**
 * anchor — 「건물(토지 제외)」 토지·건물 소유자 분리 · 매매 · 환산: 양도시 기준시가 총액 = 토지분 + 건물분 (읽기 전용 합계 · V-6).
 *
 * 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §6 (Q-1~Q-4 a — 사용자 결정 2026-12-23).
 * 수정 전: ③에 총액 칸(`StandardPriceInput`)이 남아 계산에 쓰이지 않는 총액을 요구했다 — 총액 300M/340M/900M 모두 결정세액 같음(M-1·M-2),
 * 빈칸이면 ⑧ `standardPriceAtTransfer` · ⑫ 400. 엔진의 환산 분모는 ④ 축 A 카드의 두 부분(토지분·건물분)이다.
 * 수정: 두 부분이 바뀌면 같은 패치에 총액(= 합)을 기록하고 ⑧은 부분 칸과 「합과 다름」을 본다. 일괄양도 안분 모드는 총액이 안분 키라 빼고 종전대로 둔다(Q-3 a).
 * 경로: 화면 패치(`withBuildingStdTotals`) → ⑧ → ④ → route(세율 mock). 시료: 매매 2005-06-01 · 양도 2026-02-16 · 같은 날 · 100㎡ ·
 * 취득시 ㎡당 100,000 + 건물분 5백만 · 양도시 ㎡당 3,000,000 + 건물분 4천만 · 양도가액 10억.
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
import { validateAssetAcquisition } from "@/lib/calc/transfer-tax-validate-acquisition";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { withBuildingStdTotals } from "@/lib/calc/building-std-two-parts";
import { buildingStdOwnerSplitTransferApplies } from "@/lib/calc/building-std-two-parts";
import { bundleTransferStdIsApportionKey } from "@/lib/calc/bundled-sale-mode";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;
type Opts = Parameters<typeof withBuildingStdTotals>[2];

function typed(base: Partial<AssetForm>, steps: Partial<AssetForm>[], opts?: Opts): AssetForm {
  let a = { ...makeDefaultAsset(1), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p, opts) } as AssetForm;
  return a;
}

const OWNER = {
  assetId: "b", addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", transferType: "regular", actualSalePrice: "1,000,000,000",
  acquisitionCause: "purchase", acquisitionDate: "2005-06-01", landAcquisitionDate: "2005-06-01", useEstimatedAcquisition: true, hasSeperateLandAcquisitionDate: true,
} as Partial<AssetForm>;
const BO = { ...OWNER, selfOwns: "building_only" } as Partial<AssetForm>;
const LO = { ...OWNER, selfOwns: "land_only" } as Partial<AssetForm>;
const AREA = { acquisitionArea: "100", transferArea: "100" };
const ACQ = [{ standardPricePerSqmAtAcq: "100000" }, { buildingStandardPriceAtAcq: "5000000" }];
const T_LAND = { standardPricePerSqmAtTransfer: "3000000" };
const T_BUILDING = { buildingStandardPriceAtTransfer: "40000000" };
const PARTS = [AREA, ...ACQ, T_LAND, T_BUILDING];
const LAND = {
  ...makeDefaultAsset(2), assetId: "l", addressJibun: "서울 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2020-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
} as AssetForm;

const form = (assets: AssetForm[], mode: "actual" | "apportioned" = "actual") =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "1000000000", bundledSaleMode: mode, householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets,
  })) as TransferFormData;
const firstIssue = (f: TransferFormData) => [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;

async function run(f: TransferFormData): Promise<{ body: B; determined: number }> {
  let body: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
  }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as B;
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return { body, determined: (json.data.aggregated?.determinedTax ?? json.data.result?.determinedTax) as number };
}

describe("[T1·T2] 부분 입력만으로 총액 = 합 · ⑧ 통과 · 결정세액 그대로 (수정 전 ⑧ standardPriceAtTransfer · ⑫ 400)", () => {
  it.each([
    ["T1 건물만 소유", BO, 10_908_917],
    ["T2 토지만 소유", LO, 213_686_506],
  ] as const)("%s", async (_n, base, determined) => {
    const a = typed(base, PARTS);
    expect(a.standardPriceAtTransfer).toBe("340000000");
    const f = form([a]);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f);
    expect(r.body.standardPriceAtTransfer).toBe(340_000_000);
    expect(r.determined).toBe(determined);
  });
});

describe("[T3·T4] ⑧ — 부분 칸을 지목한다", () => {
  it("T3 옛 총액 300M(부분 합 340M과 다름) → 건물분 칸 · 「합계」 문구 (Q-2 a · 수정 전 통과)", () => {
    const a = { ...makeDefaultAsset(1), ...BO, ...AREA, standardPricePerSqmAtAcq: "100000", buildingStandardPriceAtAcq: "5000000", standardPriceAtAcq: "15000000",
      ...T_LAND, ...T_BUILDING, standardPriceAtTransfer: "300000000" } as AssetForm;
    const issue = firstIssue(form([a]));
    expect(issue?.field).toBe("buildingStandardPriceAtTransfer");
    expect(issue?.message).toContain("합계가 토지분 + 건물분과 다릅니다");
  });
  it("T4 건물분 빈칸 → 건물분 칸 · 토지 공시지가 빈칸 → 그 칸 (수정 전 둘 다 총액 칸)", () => {
    for (const so of [BO, LO]) {
      expect(firstIssue(form([typed(so, [AREA, ...ACQ, T_LAND])]))?.field).toBe("buildingStandardPriceAtTransfer");
      expect(firstIssue(form([typed(so, [AREA, ...ACQ, T_BUILDING])]))?.field).toBe("standardPricePerSqmAtTransfer");
    }
  });
});

describe("[T5] 일괄양도 안분 모드 — 총액이 안분 키라 덮어쓰지 않는다 (Q-3 a)", () => {
  it.each([
    ["건물만 소유", BO, 131_429_765],
    ["토지만 소유", LO, 239_504_153],
  ] as const)("%s — 키 300M 유지 · 부분 칸을 다시 고쳐도 300M · 결정세액 수정 전과 같음", async (_n, base, determined) => {
    const probe = form([{ ...makeDefaultAsset(1), ...base } as AssetForm, LAND], "apportioned");
    const opts = { transferTotalIsApportionKey: bundleTransferStdIsApportionKey(probe) };
    expect(opts.transferTotalIsApportionKey).toBe(true);
    const a = typed(base, [...PARTS, { standardPriceAtTransfer: "300000000" }, T_LAND, T_BUILDING], opts);
    expect(a.standardPriceAtTransfer).toBe("300000000");
    const f = form([a, LAND], "apportioned");
    expect(firstIssue(f)).toBeNull();
    const r = await run(f);
    expect(r.body.standardPriceAtTransferForApportion).toBe(300_000_000);
    expect(r.determined).toBe(determined);
  });
  it("헬퍼 — 구분 기재·단건·축 B·form 없음은 false · 증환지 증가분은 안분 강제라 true", () => {
    const a = { ...makeDefaultAsset(1), ...BO } as AssetForm;
    expect(bundleTransferStdIsApportionKey(form([a, LAND], "actual"))).toBe(false);
    expect(bundleTransferStdIsApportionKey(form([a], "apportioned"))).toBe(false);
    expect(bundleTransferStdIsApportionKey(undefined)).toBe(false);
    const half = { ownershipNumerator: "1", ownershipDenominator: "2" };
    expect(bundleTransferStdIsApportionKey({ ...form([{ ...a, ...half }, { ...LAND, ...half }], "apportioned"), assetSplitMode: "fractional" })).toBe(false);
    expect(bundleTransferStdIsApportionKey(form([a, { ...LAND, isReplotIncrement: true } as AssetForm], "actual"))).toBe(true);
  });
});

describe("[T6] 양도시 감정평가가액 basis(건물만 소유) — 합계용 토지 ㎡당 공시지가를 계속 요구 (Q-4 a · 한계)", () => {
  const APPR = { ...BO, saleSplitMode: "appraisal", landAppraisalAtTransfer: "500000000", buildingAppraisalAtTransfer: "700000000" } as Partial<AssetForm>;
  it("토지 칸 비움(총액 300M 남음) → ⑧ standardPricePerSqmAtTransfer (수정 전 통과)", () => {
    const a = { ...typed(APPR, [AREA, ...ACQ, T_BUILDING]), standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(firstIssue(form([a]))?.field).toBe("standardPricePerSqmAtTransfer");
  });
  it("토지 칸 입력 → 총액 340M · ⑧ 통과 · 결정세액 115,934,667(수정 전 총액 무관 같은 값)", async () => {
    const a = typed(APPR, PARTS);
    expect(a.standardPriceAtTransfer).toBe("340000000");
    const f = form([a]);
    expect(firstIssue(f)).toBeNull();
    expect((await run(f)).determined).toBe(115_934_667);
  });
});

describe("[T7·T9·T10] 대조", () => {
  it("T7 F-2(양쪽 소유 · 같은 날 매수) — 243,907,112 그대로", async () => {
    const a = typed({ ...OWNER, selfOwns: "both", hasSeperateLandAcquisitionDate: false }, PARTS);
    expect(a.standardPriceAtTransfer).toBe("340000000");
    expect((await run(form([a]))).determined).toBe(243_907_112);
  });
  it("T9 opts 조건은 V-6 갈래에만 — 안분 모드에서도 F-2 매수 건물의 안분 키는 합으로 기록 (§1.C · PR-1 BA-1)", () => {
    const a = typed({ ...OWNER, selfOwns: "both", hasSeperateLandAcquisitionDate: false, useEstimatedAcquisition: false }, PARTS, { transferTotalIsApportionKey: true });
    expect(a.standardPriceAtTransfer).toBe("340000000");
  });
  it("T10 구분 기재(함께 양도 2건) — 총액 340M 자동 · 결정세액 98,312,118(수정 전 총액 300M·900M과 같음)", async () => {
    const f0 = form([{ ...makeDefaultAsset(1), ...BO } as AssetForm, LAND], "actual");
    const a = typed({ ...BO, actualSalePrice: "600000000" }, PARTS, { transferTotalIsApportionKey: bundleTransferStdIsApportionKey(f0) });
    expect(a.standardPriceAtTransfer).toBe("340000000");
    const f = form([a, { ...LAND, actualSalePrice: "400000000" } as AssetForm], "actual");
    expect(firstIssue(f)).toBeNull();
    expect((await run(f)).determined).toBe(98_312_118);
  });
  it("T11 범위 밖 — 실지취득 · 부담부증여 · 별개 취득(날짜 다름) · 증여 · 양쪽 소유는 새 술어 false", () => {
    const a = { ...makeDefaultAsset(1), ...BO } as AssetForm;
    expect(buildingStdOwnerSplitTransferApplies(a)).toBe(true);
    expect(buildingStdOwnerSplitTransferApplies({ ...a, selfOwns: "land_only" })).toBe(true);
    expect(buildingStdOwnerSplitTransferApplies({ ...a, useEstimatedAcquisition: false })).toBe(false);
    expect(buildingStdOwnerSplitTransferApplies({ ...a, transferType: "burdened_gift" })).toBe(false);
    expect(buildingStdOwnerSplitTransferApplies({ ...a, landAcquisitionDate: "2003-01-01" })).toBe(false);
    expect(buildingStdOwnerSplitTransferApplies({ ...a, acquisitionCause: "gift" })).toBe(false);
    expect(buildingStdOwnerSplitTransferApplies({ ...a, selfOwns: "both" })).toBe(false);
    expect(buildingStdOwnerSplitTransferApplies({ ...a, assetKind: "housing" })).toBe(false);
  });
  it("T12 안분 → 구분 기재: 토지분만 남은 총액은 ⑧ 「합과 다름」이 건물분 칸을 지목 → 건물분 다시 입력하면 합으로 풀린다 (막다른 길 없음)", () => {
    const left = typed({ ...BO, actualSalePrice: "600000000" }, [...PARTS, { standardPriceAtTransfer: "300000000" }], { transferTotalIsApportionKey: true });
    const land = { ...LAND, actualSalePrice: "400000000" } as AssetForm;
    expect(firstIssue(form([left, land], "actual"))?.field).toBe("buildingStandardPriceAtTransfer");
    const fixed = { ...left, ...withBuildingStdTotals(left, T_BUILDING, { transferTotalIsApportionKey: false }) } as AssetForm;
    expect(fixed.standardPriceAtTransfer).toBe("340000000");
    expect(firstIssue(form([fixed, land], "actual"))).toBeNull();
  });
});

describe("[T13] 판정 진입 패치 — 부분 칸을 먼저 넣고 환산·같은 날·소유 구분을 고르면 같은 패치에서 총액을 쓴다 (수정 전 총액 \"\" · ⑧ 「전에 저장한 값」)", () => {
  const ACTUAL = { useEstimatedAcquisition: false } as Partial<AssetForm>;
  it.each([
    ["건물만 소유", BO],
    ["토지만 소유", LO],
  ] as const)("%s — 실지취득에서 부분 입력 → 환산 선택 → 총액 340M · ⑧ 통과", (_n, base) => {
    const before = typed({ ...base, ...ACTUAL }, [AREA, T_LAND, T_BUILDING]);
    expect(before.standardPriceAtTransfer).toBe(""); // 실지취득 — V-6 밖이라 아직 쓰지 않는다
    const a = typed(before, [{ useEstimatedAcquisition: true }, ...ACQ]);
    expect(a.standardPriceAtTransfer).toBe("340000000");
    expect(a.standardPriceAtAcq).toBe("15000000");
    expect(firstIssue(form([a]))).toBeNull();
  });
  it("취득일 다름 → 같은 날 · 양쪽 소유 → 건물만 — 진입 패치마다 기록", () => {
    const sep = typed({ ...BO, landAcquisitionDate: "2003-01-01" }, [AREA, T_LAND, T_BUILDING]);
    expect(sep.standardPriceAtTransfer).toBe("");
    expect(typed(sep, [{ landAcquisitionDate: "2005-06-01" }]).standardPriceAtTransfer).toBe("340000000");
    const both = { ...makeDefaultAsset(1), ...OWNER, selfOwns: "both", hasSeperateLandAcquisitionDate: false, ...AREA, ...T_LAND, ...T_BUILDING, standardPriceAtTransfer: "" } as AssetForm;
    expect(typed(both, [{ selfOwns: "building_only", hasSeperateLandAcquisitionDate: true }]).standardPriceAtTransfer).toBe("340000000");
  });
  it("쓰지 않는 경우 — 부분이 덜 참(⑧이 빠진 칸 지목) · 일괄양도 안분 키 · 자산 종류 변경(되돌리면 복원)", () => {
    const half = typed({ ...BO, ...ACTUAL }, [AREA, T_LAND]);
    const h = typed(half, [{ useEstimatedAcquisition: true }, ...ACQ]);
    expect(h.standardPriceAtTransfer).toBe("");
    expect(firstIssue(form([h]))?.field).toBe("buildingStandardPriceAtTransfer");
    const key = typed({ ...BO, ...ACTUAL }, [AREA, T_LAND, T_BUILDING, { standardPriceAtTransfer: "300000000" }]);
    expect(typed(key, [{ useEstimatedAcquisition: true }], { transferTotalIsApportionKey: true }).standardPriceAtTransfer).toBe("300000000");
    const land = { ...makeDefaultAsset(1), ...BO, assetKind: "land", ...AREA, ...T_LAND, ...T_BUILDING, standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(typed(land, [{ assetKind: "building" }]).standardPriceAtTransfer).toBe("300000000");
  });
  it("총액이 비어 있는데 부분이 다 찼으면 ⑧ 문구가 「전에 저장한 값」으로 단정하지 않는다", () => {
    const a = { ...typed(BO, PARTS), standardPriceAtTransfer: "" } as AssetForm;
    const issue = firstIssue(form([a]));
    expect(issue?.field).toBe("buildingStandardPriceAtTransfer");
    expect(issue?.message).not.toContain("전에 저장한 값");
    expect(issue?.message).toContain("합계가 아직 기록되지 않았습니다");
  });
});

describe("[T8] validateAssetAcquisition을 form 없이 불러도 throw하지 않는다", () => {
  it("form 없음 — 소유자 분리 새 검사는 안분 키 아님으로 본다", () => {
    const a = typed(BO, PARTS);
    expect(() => validateAssetAcquisition(a, "자산 1", "2026-02-16")).not.toThrow();
    const stale = { ...a, standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(validateAssetAcquisition(stale, "자산 1", "2026-02-16")).toContain("합계가 토지분 + 건물분과 다릅니다");
  });
});
