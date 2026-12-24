/**
 * anchor — 이월과세 «증여자 신축» 「건물(토지 제외)」 × 소득세법 §114조의2 가산세 base = 건물분 (PR-2)
 *
 * 계획서: docs/00-pm/donor-built-114-2-penalty-land-base.plan.md §7.1 (DB-0~DB-6) · 사용자 결정 2026-12-24 모두 권장안
 *   (Q-1 a 건물분만 · Q-2 a 일체 주택 산식 재사용 · Q-4 a 이월과세 칸 3개 + ⑧ 취득 당시 합계 일치 · Q-5 b 양도 당시는 비례 안분 · Q-6 a 증축 유지 ·
 *    Q-7 a 직접 API에서 건물분 입력이 없으면 종전 기준).
 * 경로: 화면 패치(`withBuildingStdTotals`) → ⑧ → ④ `callTransferTaxAPI`(fetch 본문 가로챔) → route `POST /api/calc/transfer`. 세율은 mock.
 *
 * 시료(계획서 §1.3 D2 · V-10 시료와 같다): 증여 등기 2024-05-01 · 증여자 취득·신축 2022-01-10 · 일반 환산(증여자 취득 당시 기준시가 2억 ·
 *   환산 분모 3억 4천만) · 100㎡ · 양도 당시 ㎡당 300만(토지분 3억) + 건물 4천만 · 양도 2026-02-16.
 *   증여자 취득 당시 구분(Q-4 a): ㎡당 170만 × 100㎡ = 토지분 1억 7천만 + 건물분 3천만 = 2억.
 *   종전 기준 = 자산 전체 환산취득가액(토지 포함) 312,500,000 / 가산세 15,625,000.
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
import { donorBuiltPenaltyView, donorBuiltPenaltyFilingNote } from "@/lib/tax-engine/transfer-tax-carryover-donor-display";
import type { DonorBuiltPenaltyEcho } from "@/lib/tax-engine/types/transfer-carryover.types";
import { assertDonorBuiltInput } from "@/lib/tax-engine/transfer-tax-carryover-donor-penalty";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

/** 증여자 취득 당시 토지·건물 구분(Q-4 a) — 토지분 1억 7천만 + 건물분 3천만 = 증여자 취득 당시 기준시가 2억 */
const ACQ_SPLIT = { donorBuiltLandPricePerSqm: "1700000", donorBuiltLandArea: "100", donorBuiltBuildingStdAtAcq: "30000000" };
const CARRYOVER = {
  ...CARRYOVER_DEFAULTS, giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2022-01-10",
  useEstimatedAcquisition: true, estimationMode: "general", donorStandardPriceAtAcquisition: "200000000", donorStandardPriceAtTransfer: "340000000",
  giftDateValuation: "800000000", giftTaxAmount: "0", donorRelation: "lineal", donorSameHousehold: "no",
  donorBuilt: true, donorBuiltType: "new", donorBuiltDate: "2022-01-10",
} as AssetForm["carryover"];
const BUILT = (co: Partial<NonNullable<AssetForm["carryover"]>> = ACQ_SPLIT): Partial<AssetForm> =>
  ({
    addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "carryover_gift", transferType: "regular",
    useEstimatedAcquisition: false, acquisitionDate: "2024-05-01", carryover: { ...CARRYOVER!, ...co },
  }) as Partial<AssetForm>;
const AREA = { acquisitionArea: "100", transferArea: "100" };
const PARTS = (building = "40000000") => [AREA, { standardPricePerSqmAtTransfer: "3000000" }, { buildingStandardPriceAtTransfer: building }];
const LAND = {
  addressJibun: "서울 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2020-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
} as Partial<AssetForm>;

/** 화면 순서대로 자산 패치를 적용한다(`CompanionAssetsSection.updateAsset`과 같은 기록). */
function typed(id: number, base: Partial<AssetForm>, steps: Partial<AssetForm>[], isNonPrimary = false): AssetForm {
  let a = { ...makeDefaultAsset(id), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p, { isNonPrimary }) } as AssetForm;
  return a;
}
const COMMON_FORM = {
  transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
  householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
};
/** 단건 — 양도가 531,250,000 (계획서 D2) */
function single(a: AssetForm, price = "531250000"): TransferFormData {
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    ...COMMON_FORM, contractTotalPrice: price, assets: [{ ...a, actualSalePrice: price }],
  })) as TransferFormData;
}
/** 토지와 함께 양도 · 안분 · 계약 총액 10억 (계획서 D1) — `second`면 토지가 주 자산 */
function bundle(b: AssetForm, second = false): TransferFormData {
  const land = { ...makeDefaultAsset(second ? 1 : 2), ...LAND } as AssetForm;
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    ...COMMON_FORM, contractTotalPrice: "1000000000", bundledSaleMode: "apportioned", assets: second ? [land, b] : [b, land],
  })) as TransferFormData;
}
const firstIssue = (f: TransferFormData) => [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;

async function body(f: TransferFormData): Promise<B> {
  let b: B = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    b = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
  }));
  try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
  return b;
}
async function route(b: B): Promise<{ status: number; json: B }> {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }));
  return { status: res.status, json: (await res.json()) as B };
}
const echoOf = (r: B): DonorBuiltPenaltyEcho | undefined => r?.carryoverTaxationDetail?.donorBuiltPenalty;
const pick = (r: B) => [r.penaltyBase, r.penaltyTax, r.determinedTax, r.totalTax];

/** 화면 경로가 싣는 건물분 입력(계획서 D2h와 같은 값) */
const HOUSING_WIRE = { landPricePerSqmAtAcquisition: 1_700_000, landArea: 100, buildingStdPriceAtAcquisition: 30_000_000, landStdPriceAtTransfer: 300_000_000, buildingStdPriceAtTransfer: 40_000_000 };

describe("DB-1 단건 — 폼 → ⑧ → ④ → route", () => {
  it("DB-1 기준 46,875,000 · 가산세 2,343,750 · 결정세액 53,487,400 그대로 (종전 312,500,000 / 15,625,000 / totalTax 76,023,640)", async () => {
    const a = typed(1, BUILT(), PARTS());
    const f = single(a);
    expect(firstIssue(f)).toBeNull();
    const b = await body(f);
    expect(b.carryoverTaxation.donorBuilt.housing).toEqual(HOUSING_WIRE);
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    const r = json.data.result as B;
    expect(pick(r)).toEqual([46_875_000, 2_343_750, 53_487_400, 61_414_265]);
    expect(echoOf(r)).toMatchObject({
      applied: true, base: 46_875_000, penalty: 2_343_750, propertyKind: "building",
      housingSplit: { acquisitionBuilding: 30_000_000, transferBuilding: 40_000_000, saleBuilding: 62_500_000 },
      formula: { multiplicand: 62_500_000, numerator: 30_000_000, denominator: 40_000_000 },
    });
    // ⑦ 표시 — 「주택공시가격」·「일체 주택」이 아니라 기준시가(토지분 + 건물분) · 「확인 필요」 1회
    const view = donorBuiltPenaltyView(echoOf(r))!;
    const text = [view.title, view.windowLine, ...view.formulaLines, view.notice].join("\n");
    expect(view.formulaLines[0]).toBe("건물분 환산취득가액 46,875,000 = 건물분 양도가액 62,500,000 × (취득 당시 건물분 기준시가 30,000,000) ÷ (양도 당시 건물분 기준시가 40,000,000)");
    expect(view.formulaLines.at(-1)).toBe("가산세 2,343,750 = 46,875,000 × 5%");
    expect(text).not.toContain("주택공시가격");
    expect(text).not.toContain("일체 주택");
    expect(view.notice).toContain("토지와 함께 양도");
    expect(text.split("확인 필요").length - 1).toBe(1);
    expect(donorBuiltPenaltyFilingNote(echoOf(r))).toContain("건물분 환산취득가액 46,875,000 × 5%");
  });

  it("DB-4 양도 당시 토지분 + 건물분(3억 + 6천만) ≠ 환산 분모 3억 4천만 — ⑧ 통과(Q-5 b) · 환산 분모를 3억 : 6천만으로 비례 안분", async () => {
    const f = single(typed(1, BUILT(), PARTS("60000000")));
    expect(firstIssue(f)).toBeNull();
    const { status, json } = await route(await body(f));
    expect(status, JSON.stringify(json.error)).toBe(200);
    const r = json.data.result as B;
    // 양도 당시 건물분 = 3.4억 − floor(3.4억 × 3억 ÷ 3.6억) = 56,666,667 · 건물분 양도가액 = 531,250,000 × 6천만 ÷ 3.6억
    expect(echoOf(r)?.housingSplit).toMatchObject({ acquisitionBuilding: 30_000_000, transferBuilding: 56_666_667 });
    expect(echoOf(r)?.formula?.denominator).toBe(56_666_667);
    expect(r.penaltyBase).toBe(Math.floor((echoOf(r)!.formula!.multiplicand * 30_000_000) / 56_666_667));
  });

  it("DB-5 증여자 증축 — 건물분 입력 없음 · 종전 값 그대로 (Q-6 a)", async () => {
    const a = typed(1, BUILT({ ...ACQ_SPLIT, donorBuiltType: "extension", donorBuiltExtensionArea: "100", donorBuiltExtensionStdPrice: "15000000" }), PARTS());
    const f = single(a);
    expect(firstIssue(f)).toBeNull();
    const b = await body(f);
    expect(b.carryoverTaxation.donorBuilt).not.toHaveProperty("housing");
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    expect(pick(json.data.result).slice(0, 3)).toEqual([23_437_500, 1_171_875, 53_487_400]);
  });
});

describe("DB-3 ⑧ 정합 — 증여자 취득 당시 토지분 + 건물분 = 증여자 취득 당시 기준시가 (Q-4 a)", () => {
  it("DB-3 건물분 4천만(합계 2억 1천만 ≠ 2억) → 건물 기준시가 칸 지목", () => {
    const issue = firstIssue(single(typed(1, BUILT({ ...ACQ_SPLIT, donorBuiltBuildingStdAtAcq: "40000000" }), PARTS())));
    expect(issue?.field).toBe("carryover.donorBuiltBuildingStdAtAcq");
    expect(issue?.message).toContain("210,000,000");
    expect(issue?.message).toContain("200,000,000");
  });
  it("DB-3b 옛 저장값(구분 칸 3개 빈칸) → 토지 공시지가 칸 지목 · 건물용 문구", () => {
    const issue = firstIssue(single(typed(1, BUILT({ donorBuiltLandPricePerSqm: "", donorBuiltLandArea: "", donorBuiltBuildingStdAtAcq: "" }), PARTS())));
    expect(issue?.field).toBe("carryover.donorBuiltLandPricePerSqm");
    expect(issue?.message).not.toContain("개별주택가격");
  });
  it("DB-3c 양도 당시 건물분 빈칸 → 그 칸 지목", () => {
    const issue = firstIssue(single(typed(1, BUILT(), [AREA, { standardPricePerSqmAtTransfer: "3000000" }])));
    expect(issue?.field).toBe("buildingStandardPriceAtTransfer");
  });
  it("대조 — 일체 주택은 토지분 + 건물분이 주택공시가격과 달라도 막지 않는다(결합 공시)", () => {
    const h = typed(1, { ...BUILT({ ...ACQ_SPLIT, donorBuiltBuildingStdAtAcq: "40000000" }), assetKind: "housing" }, [{ standardPricePerSqmAtTransfer: "3000000", transferArea: "100", buildingStandardPriceAtTransfer: "40000000" }]);
    const issue = firstIssue(single(h));
    expect(issue?.field).not.toBe("carryover.donorBuiltBuildingStdAtAcq");
  });
});

describe("DB-2 함께 양도(토지와 · 안분 · 키 340M)", () => {
  for (const second of [false, true]) {
    it(`DB-2 ${second ? "두 번째" : "주"} 자산 — 가산세 2,343,750 · 결정세액 184,604,100 그대로 (종전 15,625,000 / totalTax 220,252,010)`, async () => {
      const b = typed(second ? 2 : 1, BUILT(), PARTS(), second);
      expect(b.standardPriceAtTransfer).toBe("340000000");
      const f = bundle(b, second);
      expect(firstIssue(f)).toBeNull();
      const wire = await body(f);
      const donorBuilt = second ? wire.companionAssets[0].carryoverTaxation.donorBuilt : wire.carryoverTaxation.donorBuilt;
      expect(donorBuilt.housing).toEqual(HOUSING_WIRE);
      const { status, json } = await route(wire);
      expect(status, JSON.stringify(json.error)).toBe(200);
      const agg = json.data.aggregated as B;
      expect([agg.determinedTax, agg.penaltyTax, agg.totalTax]).toEqual([184_604_100, 2_343_750, 205_642_635]);
    });
  }
});

describe("DB-0 · DB-6 직접 API (D2 본문)", () => {
  async function d2Body(): Promise<B> {
    const b = await body(single(typed(1, BUILT(), PARTS())));
    return b;
  }
  it("DB-0 건물 + donorBuilt.housing → 200 · 건물분 기준 46,875,000 / 2,343,750 · echo housingSplit 있음 (종전 받고 무시 — 312,500,000 / 15,625,000)", async () => {
    const b = await d2Body();
    b.carryoverTaxation.donorBuilt = { ...b.carryoverTaxation.donorBuilt, housing: HOUSING_WIRE };
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    expect(pick(json.data.result).slice(0, 2)).toEqual([46_875_000, 2_343_750]);
    expect(echoOf(json.data.result)?.housingSplit).toBeDefined();
  });
  it("DB-6 건물 · housing 없음 → 200 · 종전 기준 312,500,000 / 15,625,000 · totalTax 76,023,640 (Q-7 a)", async () => {
    const b = await d2Body();
    const { housing: _h, ...rest } = b.carryoverTaxation.donorBuilt;
    void _h;
    b.carryoverTaxation.donorBuilt = rest;
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    expect(pick(json.data.result)).toEqual([312_500_000, 15_625_000, 53_487_400, 76_023_640]);
    expect(echoOf(json.data.result)?.housingSplit).toBeUndefined();
    expect(echoOf(json.data.result)).not.toHaveProperty("propertyKind");
  });
  it("DB-6b 건물 증축 + housing → 400 (증축은 증축 부분 기준 — 조용히 무시하지 않는다)", async () => {
    const b = await d2Body();
    b.carryoverTaxation.donorBuilt = { buildingType: "extension", constructionDate: "2022-01-10", extensionFloorArea: 100, extensionStdPriceAtAcquisition: 15_000_000, housing: HOUSING_WIRE };
    const { status, json } = await route(b);
    expect(status).toBe(400);
    expect(JSON.stringify(json.error)).toContain("증축");
  });
  it("DB-6c 건물 + housing + 영 §164⑨1호 공익수용 → 200 · 건물분 그대로 46,875,000 (V-16 Q-2 a · 종전 400)", async () => {
    const b = await d2Body();
    b.carryoverTaxation.donorBuilt = { ...b.carryoverTaxation.donorBuilt, housing: HOUSING_WIRE };
    Object.assign(b, { transferCause: "public_expropriation", compensationPerSqm: 2_000_000, compensationBasisStdPrice: 3_000_000 });
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    expect(pick(json.data.result).slice(0, 2)).toEqual([46_875_000, 2_343_750]);
  });
  it("DB-6d 건물 + housing + 영 §164⑨2호 공매·경락(경락가 2억) → 환산 분모 min(3.4억, 2억)을 토지분 : 건물분으로 나눈다 · echo sec164_9", async () => {
    const b = await d2Body();
    b.carryoverTaxation.donorBuilt = { ...b.carryoverTaxation.donorBuilt, housing: HOUSING_WIRE };
    Object.assign(b, { isAuctionTransfer: true, auctionPrice: 200_000_000 });
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    const e = echoOf(json.data.result)!;
    // 양도 당시 건물분 = 2억 − floor(2억 × 3억 ÷ 3.4억) = 23,529,412 · base = 62,500,000 × 3천만 ÷ 23,529,412
    expect(e.housingSplit).toMatchObject({ transferBuilding: 23_529_412, transferHousing: 200_000_000, sec164_9: { kind: "auction" } });
    expect(e.base).toBe(Math.floor((62_500_000 * 30_000_000) / 23_529_412));
    const view = donorBuiltPenaltyView(e)!;
    const text = [...view.formulaLines, view.notice].join("\n");
    expect(text).not.toContain("주택공시가격");
    expect(text).toContain("공매·경락 특례");
    expect(text.split("확인 필요").length - 1).toBe(1);
  });
});

describe("DB-7 엔진 입력 검사(직접 호출 방어선 — ⑫ 뒤)", () => {
  const ct = {
    giftRegistryDate: new Date("2024-05-01"), donorAcquisitionDate: new Date("2022-01-10"), useEstimatedAcquisition: true,
    donorBuilt: { buildingType: "new" as const, constructionDate: new Date("2022-01-10"), housing: { ...HOUSING_WIRE } },
  };
  const input = (h: Partial<typeof HOUSING_WIRE>) =>
    ({ propertyType: "building", transferType: "regular", standardPriceAtAcquisition: 200_000_000, standardPriceAtTransfer: 340_000_000,
       carryoverTaxation: { ...ct, donorBuilt: { ...ct.donorBuilt, housing: { ...HOUSING_WIRE, ...h } } } }) as unknown as TransferTaxInput;
  it("건물 + housing · 취득 당시 건물 기준시가 0 → 던진다(조용히 무시하지 않는다)", () => {
    const i = input({ buildingStdPriceAtAcquisition: 0 });
    expect(() => assertDonorBuiltInput(i, i.carryoverTaxation!)).toThrow(/건물 기준시가/);
  });
  it("건물 + housing · 정상 값 → 통과", () => {
    const i = input({});
    expect(() => assertDonorBuiltInput(i, i.carryoverTaxation!)).not.toThrow();
  });
});

/**
 * 영 §164⑨1호 공익수용 — 1호가 엔진에 닿든(DB-8b) 닿지 않든(DB-8a) 가산세 기준은 건물분이다(V-16 Q-2 a). 종전(계획서 §15.7)에는 닿을 때만 자산 전체 기준이었다.
 * 이월과세 화면 경로는 환산 표시가 `carryover.useEstimatedAcquisition`에 있어 자산 수준 환산 플래그가 꺼져 있다 — 수용 블록(⑤)의 보상 칸이
 * 뜨지 않고 ④가 보상액을 싣지 않아 1호가 발동하지 않는다(환산 분모 = 일반 기준시가 3억 4천만). 그런데도 양도 원인만 보고 자산 전체 기준을 썼다.
 */
const EXPR = { transferCause: "public_expropriation", compensationPerSqm: "2000000", compensationBasisStdPrice: "2500000" } as Partial<AssetForm>;
describe("DB-8 영 §164⑨1호 공익수용 — 건물분 기준 (§15.7 · V-16)", () => {
  it("DB-8a 화면 경로(자산 수준 환산 꺼짐 · 숨은 보상액 잔재) — 보상액 미전송 · housing 전송 · 건물분 46,875,000 / 2,343,750 (수정 전 312,500,000 / 15,625,000)", async () => {
    const f = single(typed(1, { ...BUILT(), ...EXPR }, PARTS()));
    expect(firstIssue(f)).toBeNull();
    const b = await body(f);
    expect(b.transferCause).toBe("public_expropriation");
    expect(b.compensationPerSqm).toBeUndefined();
    expect(b.compensationBasisStdPrice).toBeUndefined();
    expect(b.carryoverTaxation.donorBuilt.housing).toEqual(HOUSING_WIRE);
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    const r = json.data.result as B;
    expect(pick(r)).toEqual([46_875_000, 2_343_750, 53_487_400, 61_414_265]);
    expect(echoOf(r)?.housingSplit).toMatchObject({ transferBuilding: 40_000_000 });
    expect(echoOf(r)?.housingSplit).not.toHaveProperty("sec164_9");
  });
  it("DB-8b 1호가 실제로 닿으면(⑧이 보상액 요구 · ④ 전송) 환산 분모 240,000,000 = 토지분 2억 + 건물분 4천만 · 가산세는 건물분 46,875,000 (종전 531,250,000 / 26,562,500)", async () => {
    const empty = single(typed(1, { ...BUILT(), useEstimatedAcquisition: true, transferCause: "public_expropriation" } as Partial<AssetForm>, PARTS()));
    expect(firstIssue(empty)?.field).toBe("compensationPerSqm");
    const f = single(typed(1, { ...BUILT(), useEstimatedAcquisition: true, ...EXPR } as Partial<AssetForm>, PARTS()));
    expect(firstIssue(f)).toBeNull();
    const b = await body(f);
    expect([b.compensationPerSqm, b.compensationBasisStdPrice]).toEqual([2_000_000, 2_500_000]);
    expect(b.carryoverTaxation.donorBuilt.housing).toEqual(HOUSING_WIRE);
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    const r = json.data.result as B;
    expect(pick(r).slice(0, 2)).toEqual([46_875_000, 2_343_750]);
    expect(r.carryoverTaxationDetail.scenarioA.estimatedStdPriceAtTransfer).toBe(240_000_000);
    expect(echoOf(r)?.housingSplit).toMatchObject({ transferBuilding: 40_000_000, transferHousing: 240_000_000, sec164_9: { kind: "expropriation", landPerSqm: { chosen: 2_000_000 } } });
    const view = donorBuiltPenaltyView(echoOf(r))!;
    const text = [...view.formulaLines, view.notice].join("\n");
    expect(view.formulaLines.join("\n")).toContain("건물분은 줄이지 않습니다");
    expect(view.notice).toContain("토지분만 정하고 건물분은 줄이지 않았습니다. 증여자 신축분");
    expect(text).not.toContain("주택공시가격");
    expect(text.split("확인 필요").length - 1).toBe(1);
  });
  it("DB-8b3 증축 × 1호 — 증축 부분 기준의 분모도 특례 후 240,000,000 (V-6)", async () => {
    const f = single(typed(1, { ...BUILT({ ...ACQ_SPLIT, donorBuiltType: "extension", donorBuiltExtensionArea: "100", donorBuiltExtensionStdPrice: "15000000" }), useEstimatedAcquisition: true, ...EXPR } as Partial<AssetForm>, PARTS()));
    expect(firstIssue(f)).toBeNull();
    const { status, json } = await route(await body(f));
    expect(status, JSON.stringify(json.error)).toBe(200);
    expect(pick(json.data.result).slice(0, 2)).toEqual([33_203_125, 1_660_156]); // 531,250,000 × 15,000,000 ÷ 240,000,000
  });
  it("DB-8b2 1호가 닿는 자산도 구분 칸 3개를 ⑧이 요구한다(⑤가 그 칸을 그린다 · V-16 Q-2 a · 종전 요구 안 함)", () => {
    const f = single(typed(1, { ...BUILT({ donorBuiltLandPricePerSqm: "", donorBuiltLandArea: "", donorBuiltBuildingStdAtAcq: "" }), useEstimatedAcquisition: true, ...EXPR } as Partial<AssetForm>, PARTS()));
    expect(firstIssue(f)?.field).toBe("carryover.donorBuiltLandPricePerSqm");
  });
  it("DB-8c 직접 API — 건물 + housing + 공익수용이지만 보상액 없음(1호 미발동) → 200 · 건물분 46,875,000 / 2,343,750 (수정 전 400)", async () => {
    const b = await body(single(typed(1, BUILT(), PARTS())));
    b.carryoverTaxation.donorBuilt = { ...b.carryoverTaxation.donorBuilt, housing: HOUSING_WIRE };
    b.transferCause = "public_expropriation";
    const { status, json } = await route(b);
    expect(status, JSON.stringify(json.error)).toBe(200);
    expect(pick(json.data.result).slice(0, 2)).toEqual([46_875_000, 2_343_750]);
  });
});
