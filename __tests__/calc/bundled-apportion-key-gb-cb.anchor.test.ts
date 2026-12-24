/**
 * anchor — 일괄양도 안분 · 일반건물·상가의 안분 키(양도시 기준시가)를 자산 카드 칸에서 파생한다 (V-2).
 *
 * 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §5 (Q-1~Q-4 a — 사용자 결정 2026-12-23).
 * - 일반건물 = 가목(양도시 ㎡당 공시지가 × 토지 면적) + 나목(건물기준시가) (+ 증축 건물2) — 「소득세법」 §99①1호 가목·나목.
 * - 상가 = 다목 일괄 고시 가액(양도시 ㎡당 호별고시가 × round2(전용 + 공유)) — 엔진 `commercial-building-valuation.ts`와 같은 leaf.
 * 수정 전: 판매 블록이 토지용 「단가 × 면적」 위젯이라 조회하면 키가 토지분(300M)만이었고, gb·cb 칸과 맞는지 보지 않았다.
 * 경로: 화면 패치(`withBuildingStdTotals`) → ⑧ → ④ → route(세율 mock). 시료: 토지(동반) 2020-06-01 매수 1억 · 키 300M ·
 * 계약 총액 10억 · 양도 2026-02-16. 일반건물 2005-06-01 매수 2억 · 토지 100㎡ · 양도시 ㎡당 3,000,000 · 건물기준시가 2억.
 * 상가 전용 100 + 공유 50 · 양도시 ㎡당 호별 3,000,000.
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
import { derivedSaleStdKeyError } from "@/lib/calc/building-std-two-parts";
import { calculateCommercialBuildingValuation } from "@/lib/tax-engine/commercial-building-valuation";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

function typed(base: Partial<AssetForm>, steps: Partial<AssetForm>[], isNonPrimary = false): AssetForm {
  let a = { ...makeDefaultAsset(1), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p, { isNonPrimary }) } as AssetForm;
  return a;
}

const LAND = {
  ...makeDefaultAsset(2), assetId: "l", addressJibun: "서울 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2020-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
} as AssetForm;
const GB: Partial<AssetForm> = {
  assetId: "g", addressJibun: "서울 강남구 테스트동 5-1", assetKind: "general_building", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2005-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "200000000", standardPriceAtTransfer: "",
  gbBuildingFootprintArea: "100", gbBuildingArea: "100", gbZoneType: "general_residential", gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "100000000",
};
/** 일반건물 카드(③)·① 면적 칸의 사용자 입력 순서 */
const GB_PARTS: Partial<AssetForm>[] = [{ gbLandArea: "100" }, { gbTransferLandPricePerSqm: "3000000" }, { gbTransferBuildingValue: "200000000" }];
const CB: Partial<AssetForm> = {
  assetId: "c", addressJibun: "서울 강남구 테스트동 5-1", assetKind: "commercial_building", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2005-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "200000000", standardPriceAtTransfer: "",
  cbLandArea: "30", cbZoneType: "commercial",
};
const CB_EST: Partial<AssetForm> = {
  ...CB, useEstimatedAcquisition: true, fixedAcquisitionPrice: "", cbUnitPriceAtFirstOrAcq: "1500000", cbLandPricePerSqmAtTransfer: "5000000", cbLandPricePerSqmAtAcq: "2000000",
};
const CB_PARTS: Partial<AssetForm>[] = [{ cbExclusiveArea: "100" }, { cbSharedArea: "50" }, { cbUnitPriceAtTransfer: "3000000" }];

const form = (assets: AssetForm[], mode = "apportioned") =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "1000000000", bundledSaleMode: mode, householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets,
  })) as TransferFormData;

const firstIssue = (f: TransferFormData) => [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;

async function run(f: TransferFormData): Promise<{ allocated: number[]; determined: number; body: B }> {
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
    allocated: ((json.data.apportionment?.apportioned ?? []) as B[]).map((x) => x.allocatedSalePrice as number),
    determined: (json.data.aggregated?.determinedTax ?? json.data.result?.determinedTax) as number,
    body,
  };
}

describe("[K1·K2] 일반건물 — gb 칸 패치만으로 키 500,000,000 (가목 3억 + 나목 2억) · 결정세액 191,910,000 (수정 전 키 빈칸 → ⑧)", () => {
  it("K1 주 자산", async () => {
    const g = typed(GB, GB_PARTS);
    expect(g.standardPriceAtTransfer).toBe("500000000");
    const f = form([g, LAND]);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f);
    expect(r.body.standardPriceAtTransferForApportion).toBe(500_000_000);
    expect([r.allocated, r.determined]).toEqual([[625_000_000, 375_000_000], 191_910_000]);
  });
  it("K2 함께 양도하는 두 번째 자산", async () => {
    const g = typed(GB, GB_PARTS, true);
    expect(g.standardPriceAtTransfer).toBe("500000000");
    const f = form([LAND, g]);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f);
    expect([r.allocated, r.determined]).toEqual([[375_000_000, 625_000_000], 191_910_000]);
  });
});

describe("[K3] 일반건물 증축 — 키에 건물2 포함 (토지 + 건물1 + 건물2 · 엔진 3-way 분모와 같은 합)", () => {
  const EXT: Partial<AssetForm> = {
    gbHasExtension: true, gbExtensionDate: "2015-01-01", gbExtensionArea: "50", gbExtensionAcquisitionCause: "newConstruction", gbExtensionAcquisitionMode: "estimated",
    gbAcquisitionExtensionBuildingStdPrice: "30000000",
  } as Partial<AssetForm>;
  it("건물2 5천만 → 키 550,000,000 · 건물2를 고치면 키도 다시 쓴다", async () => {
    const g = typed({ ...GB, ...EXT }, [...GB_PARTS, { gbTransferExtensionBuildingStdPrice: "50000000" }]);
    expect(g.standardPriceAtTransfer).toBe("550000000");
    const f = form([g, LAND]);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f);
    expect(r.body.standardPriceAtTransferForApportion).toBe(550_000_000);
    // 안분: 토지 10억 × 300 / 850 = 352,941,176 (floor) · 일반건물 잔액 647,058,824
    expect(r.allocated).toEqual([647_058_824, 352_941_176]);
    expect(r.determined).toBe(180_176_337);
    const g2 = { ...g, ...withBuildingStdTotals(g, { gbTransferExtensionBuildingStdPrice: "60000000" }) } as AssetForm;
    expect(g2.standardPriceAtTransfer).toBe("560000000");
    // 증축 토글을 끄면 건물2는 빠진다(④도 extensionInfo를 싣지 않는다)
    const g3 = { ...g, ...withBuildingStdTotals(g, { gbHasExtension: false }) } as AssetForm;
    expect(g3.standardPriceAtTransfer).toBe("500000000");
  });
});

describe("[K4·K7] 옛 저장값(키 ≠ gb·cb 합계) — ⑧이 gb·cb 칸을 지목한다 (Q-3 a · 수정 전 통과)", () => {
  it("K4 일반건물 옛 키 300M → gbTransferBuildingValue (수정 전 통과 → 202,410,000)", () => {
    const g = { ...makeDefaultAsset(1), ...GB, gbLandArea: "100", gbTransferLandPricePerSqm: "3000000", gbTransferBuildingValue: "200000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(firstIssue(form([g, LAND]))?.field).toBe("gbTransferBuildingValue");
  });
  it("K7 상가 옛 키 300M → cbUnitPriceAtTransfer (수정 전 통과 → 185,725,500)", () => {
    const c = { ...makeDefaultAsset(1), ...CB_EST, cbExclusiveArea: "100", cbSharedArea: "50", cbUnitPriceAtTransfer: "3000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(firstIssue(form([c, LAND]))?.field).toBe("cbUnitPriceAtTransfer");
  });
  it("빠진 칸을 지목한다 — 일반건물 건물기준시가 · 상가 호별고시가", () => {
    const g = typed(GB, GB_PARTS.slice(0, 2));
    expect(firstIssue(form([g, LAND]))?.field).toBe("gbTransferBuildingValue");
    const c = typed(CB, CB_PARTS.slice(0, 2));
    expect(firstIssue(form([c, LAND]))?.field).toBe("cbUnitPriceAtTransfer");
  });
});

describe("[K5·K6] 상가 — 키 = 호별 3,000,000 × 150 = 450,000,000", () => {
  it("K5 실지취득 → 194,010,000", async () => {
    const c = typed(CB, CB_PARTS);
    expect(c.standardPriceAtTransfer).toBe("450000000");
    const f = form([c, LAND]);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f);
    expect([r.allocated, r.determined]).toEqual([[600_000_000, 400_000_000], 194_010_000]);
  });
  it("K6 환산(호별 고시 후) → 파생 키 = 엔진 양도시 호별총액 · 163,170,000", async () => {
    const c = typed(CB_EST, CB_PARTS);
    const f = form([c, LAND]);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f);
    const engine = calculateCommercialBuildingValuation(r.body.commercialBuildingValuation, 600_000_000);
    expect(engine.unitPriceTotalAtTransfer).toBe(450_000_000);
    expect(r.body.standardPriceAtTransferForApportion).toBe(engine.unitPriceTotalAtTransfer);
    expect(r.determined).toBe(163_170_000);
  });
  it("K6′ 소수 면적(전용 10 + 공유 54.04 — float 합 64.03999…) → 파생 키 = 엔진 값 192,120,000", async () => {
    const c = typed(CB_EST, [{ cbExclusiveArea: "10" }, { cbSharedArea: "54.04" }, { cbUnitPriceAtTransfer: "3000000" }]);
    expect(c.standardPriceAtTransfer).toBe("192120000");
    const r = await run(form([c, LAND]));
    const engine = calculateCommercialBuildingValuation(r.body.commercialBuildingValuation, 600_000_000);
    expect(engine.unitPriceTotalAtTransfer).toBe(192_120_000);
  });
});

describe("[K8] 대조 — 단건·구분 기재는 키 값과 무관하게 결정세액이 같다 (감면 없는 시료)", () => {
  const SINGLE_KEYS = ["", "300000000", "500000000"];
  for (const [name, base, parts] of [
    ["일반건물 실지", GB, GB_PARTS], ["일반건물 환산", { ...GB, useEstimatedAcquisition: true, fixedAcquisitionPrice: "" }, GB_PARTS],
    ["상가 실지", CB, CB_PARTS], ["상가 환산", CB_EST, CB_PARTS],
  ] as const) {
    it(`단건 ${name}`, async () => {
      const a = typed(base, parts as Partial<AssetForm>[]);
      const dets = new Set<number>();
      for (const k of SINGLE_KEYS) {
        const f = form([{ ...a, standardPriceAtTransfer: k } as AssetForm], "actual");
        f.contractTotalPrice = "600000000";
        (f.assets[0] as AssetForm).actualSalePrice = "600000000";
        dets.add((await run(f)).determined);
      }
      expect(dets.size).toBe(1);
    });
  }
  it("구분 기재(actual) 함께 양도 — 일반건물 키 값과 무관 · ⑧ 요구 없음", async () => {
    const g = typed(GB, GB_PARTS);
    const dets = new Set<number>();
    for (const k of SINGLE_KEYS) {
      const f = form([{ ...g, standardPriceAtTransfer: k, actualSalePrice: "600000000" } as AssetForm, { ...LAND, actualSalePrice: "400000000" } as AssetForm], "actual");
      expect(firstIssue(f)).toBeNull();
      dets.add((await run(f)).determined);
    }
    expect(dets.size).toBe(1);
  });
});

describe("[K9] 일반건물 지분 1/2(나머지 타인) · 함께 양도 — 파생 키는 물건 전체 500,000,000 · ④가 지분율을 곱해 250,000,000", () => {
  it("주 자산 지분 → 결정세액 235,628,182", async () => {
    const g = typed({ ...GB, ownershipNumerator: "1", ownershipDenominator: "2", ownershipRemainderThirdParty: "yes" }, GB_PARTS);
    expect(g.standardPriceAtTransfer).toBe("500000000");
    const f = form([g, LAND]);
    expect(firstIssue(f)).toBeNull();
    const r = await run(f);
    expect(r.body.standardPriceAtTransferForApportion).toBe(250_000_000);
    expect(r.determined).toBe(235_628_182);
  });
});

describe("[K10] 빼는 경로 — 부담부증여: gb·cb 칸을 고쳐도 키를 다시 쓰지 않는다 (종전 위젯)", () => {
  it.each([
    ["상가 부담부증여(Q-4 a)", { ...CB, transferType: "burdened_gift" }, { cbUnitPriceAtTransfer: "3000000" }],
  ] as [string, Partial<AssetForm>, Partial<AssetForm>][])("%s", (_n, base, patch) => {
    const a = { ...makeDefaultAsset(1), ...base, standardPriceAtTransfer: "340000000" } as AssetForm;
    expect({ ...a, ...withBuildingStdTotals(a, patch) }.standardPriceAtTransfer).toBe("340000000");
  });
  it("일반건물 의제취득일 전 증여는 ③ 분모 칸이 없어 파생한다(DOM 실측)", () => {
    const g = typed({ ...GB, acquisitionCause: "gift", acquisitionDate: "1980-01-01" }, GB_PARTS);
    expect(g.standardPriceAtTransfer).toBe("500000000");
  });
});

/**
 * V-9 PR-B(계획서 building-std-pre-deemed-key §4.4 · Q-1 a) — 의제취득일 전 상속·증여 상가와 의제취득일 전 상속 일반건물도 파생한다.
 * 안분 키와 ③ 환산 분모는 같은 「양도당시의 기준시가」라 한 칸(합계)이다. 종전 K10은 이 세 줄에서 「총액 340,000,000 보존」을 단언했다.
 */
describe("[K10′] 의제취득일 전 상속·증여 상가 · 의제취득일 전 상속 일반건물 — 칸 합계로 키(= ③ 분모)를 다시 쓴다 (종전: 340,000,000 보존)", () => {
  it.each([
    ["상가 의제취득일 전 증여", { ...CB, acquisitionCause: "gift", acquisitionDate: "1980-01-01" }, CB_PARTS, "450000000"],
    ["상가 의제취득일 전 상속", { ...CB, acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }, CB_PARTS, "450000000"],
    ["일반건물 의제취득일 전 상속", { ...GB, acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }, GB_PARTS, "500000000"],
  ] as [string, Partial<AssetForm>, Partial<AssetForm>[], string][])("%s", (_n, base, parts, want) => {
    expect(typed({ ...base, standardPriceAtTransfer: "340000000" }, parts).standardPriceAtTransfer).toBe(want);
  });
});

describe("[K11] 판정이 「제외」 → 「파생」으로 바뀌는 패치(날짜·취득원인·양도유형) — 그 패치에서 키를 다시 쓴다 (수정 전: 키 \"\" 그대로 → ⑧ 「전에 저장한 값」)", () => {
  // V-9 PR-B 뒤 「제외」는 부담부증여뿐이다 — 의제취득일 전 상속(1980)도 처음부터 파생하므로 「1980 → 2005」 줄은 패치 전 값도 합계다
  // (종전 기대값: 패치 전 "" → 뒤 합계 · 지금: 패치 전·뒤 모두 합계). 「제외 → 파생」 전환은 부담부증여 → 일반 양도 줄이 지킨다.
  it.each([
    ["일반건물 상속 1980 → 2005", { ...GB, acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }, GB_PARTS,
      [{ acquisitionDate: "2005-06-01" }, { inheritanceStartDate: "2005-06-01" }], "500000000", "500000000"],
    ["상가 부담부증여 → 일반 양도", { ...CB, transferType: "burdened_gift" }, CB_PARTS, [{ transferType: "regular" }], "", "450000000"],
    ["일반건물 부담부증여 → 일반 양도", { ...GB, transferType: "burdened_gift" }, GB_PARTS, [{ transferType: "regular" }], "", "500000000"],
    ["상가 상속 1980 → 2005", { ...CB, acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }, CB_PARTS,
      [{ acquisitionDate: "2005-06-01", inheritanceStartDate: "2005-06-01" }], "450000000", "450000000"],
  ] as [string, Partial<AssetForm>, Partial<AssetForm>[], Partial<AssetForm>[], string, string][])("%s", (_n, base, parts, flips, beforeWant, want) => {
    const before = typed(base, parts);
    expect(before.standardPriceAtTransfer).toBe(beforeWant);
    const after = typed(before, flips);
    expect(after.standardPriceAtTransfer).toBe(want);
    expect(derivedSaleStdKeyError(after, "자산")).toBeNull();
  });
  it("대조 — 판정이 바뀌어도 칸이 덜 찼으면 저장값을 그대로 둔다(빈 값으로 덮지 않음 · ⑧이 빠진 칸을 지목)", () => {
    // 종전 시료는 의제취득일 전 상속(1980 → 2005) 전환이었다 — V-9 PR-B 뒤 그 판정은 바뀌지 않아 부담부증여 → 일반 양도로 같은 성질을 본다.
    const a = typed({ ...GB, transferType: "burdened_gift", standardPriceAtTransfer: "340000000" }, [{ gbLandArea: "100" }, { transferType: "regular" }]);
    expect(a.standardPriceAtTransfer).toBe("340000000");
    expect(derivedSaleStdKeyError(a, "자산")).toContain("양도시 토지 공시지가(원/㎡)를 입력하세요");
  });
  it("대조 — 자산 종류를 바꾸는 패치는 다시 쓰지 않는다(종류를 되돌리면 값이 복원돼야 한다)", () => {
    const a = { ...makeDefaultAsset(1), ...GB, assetKind: "land", gbLandArea: "100", gbTransferLandPricePerSqm: "3000000", gbTransferBuildingValue: "200000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    expect({ ...a, ...withBuildingStdTotals(a, { assetKind: "general_building" }) }.standardPriceAtTransfer).toBe("300000000");
  });
});
