/**
 * anchor — 이월과세(증여)·신축(자가건축) 자산에 남은 「자산 단위 취득가액 산정 방식」 플래그(환산·감정·매매사례)를 읽지 않는다.
 *
 * 계획서 `docs/00-pm/carryover-actual-stale-estimated-flag.plan.md` (Q-1 a · Q-2 a · Q-3 a · Q-4 a · Q-6 b — 사용자 결정 2026-12-24).
 * 매매 화면에서 환산·감정·매매사례를 고른 뒤 원인을 이월과세·신축으로 바꾸면 플래그가 남는다(그 화면에는 라디오가 없어 끌 수 없다).
 * ⑧은 두 원인에서 플래그를 읽지 않는데 ④·⑥이 읽어 ⑫ 400(「환산취득가 사용 시 취득시 기준시가 필수」 등) 또는 조용한 세액 차이가 났다.
 * 수정: 단일 leaf 술어(`lib/calc/asset-acq-mode-hidden.ts`)를 ④ 단건·다건 · ⑥ 네 곳 · ⑧ 컴패니언 매매사례 제한 · 안분 키 두 칸 술어가 본다.
 *
 * 경로: 화면 폼 → ⑧ `validateStepDetailed` → ④ fetch 가로챔 → route(세율 `makeMockRates` — 결정세액은 비교용).
 * 시료(§1.2): 토지 · 양도 2026-02-16 · 양도가 8억 · 증여 등기 2023-06-01 · 증여자 취득 2005-06-01 · 증여자 실가 1억 · 증여일 평가액 4억 · 배우자.
 * 「숨은 기준시가」 = 취득시 1억 · 양도시 3억(매매 화면에서 넣고 남은 값).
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
import { runSingle, runMulti } from "./_helpers/single-multi-route-parity";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { withBuildingStdTotals, buildingStdTransferTwoPartsApplies } from "@/lib/calc/building-std-two-parts";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = Record<string, any>;

const CO: Partial<AssetForm> = {
  assetKind: "land", acquisitionCause: "carryover_gift", acquisitionDate: "2023-06-01", actualSalePrice: "800000000", acquisitionArea: "100", transferArea: "100",
  addressJibun: "서울 강남구 테스트동 1-1", transferType: "regular",
  carryover: {
    ...CARRYOVER_DEFAULTS, giftRegistryDate: "2023-06-01", donorAcquisitionDate: "2005-06-01", donorAcquisitionPrice: "100000000", useEstimatedAcquisition: false,
    giftDateValuation: "400000000", giftTaxAmount: "0", donorRelation: "spouse", donorSameHousehold: "no",
  },
} as Partial<AssetForm>;
const NEWC: Partial<AssetForm> = {
  assetKind: "land", acquisitionCause: "newConstruction", acquisitionDate: "2015-06-01", occupancyApprovalDate: "2015-06-01", fixedAcquisitionPrice: "200000000",
  actualSalePrice: "800000000", acquisitionArea: "100", transferArea: "100", addressJibun: "서울 강남구 테스트동 1-1", transferType: "regular",
} as Partial<AssetForm>;
const HID = { standardPriceAtAcq: "100000000", standardPriceAtTransfer: "300000000" };

const RESIDUES: [string, Partial<AssetForm>][] = [
  ["환산(숨은 값 없음)", { useEstimatedAcquisition: true }],
  ["환산 + 숨은 기준시가", { useEstimatedAcquisition: true, ...HID }],
  ["감정 + 숨은 1.5억", { isAppraisalAcquisition: true, fixedAcquisitionPrice: "150000000" }],
  ["감정(값 없음)", { isAppraisalAcquisition: true }],
  ["매매사례 + 숨은 1.5억", { isSalesCaseAcquisition: true, similarSalesValue: "150000000" }],
];

const form = (a: Partial<AssetForm>) =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "800000000", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: [{ ...makeDefaultAsset(1), ...a } as AssetForm],
  })) as TransferFormData;

const firstIssue = (f: TransferFormData) => [0, 1, 2, 3].map((st) => validateStepDetailed(st, f)).find(Boolean) ?? null;

async function determined(f: TransferFormData) {
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 300)).toBe(200);
  return { tax: (s.r as B).determinedTax as number, body: s.body as B };
}

describe("[R1~R5] 단건 이월과세 토지·주택 — 잔재가 있어도 잔재 없음과 같다 (169,060,000)", () => {
  for (const kind of ["land", "housing"] as const) {
    it(`${kind} — 잔재 없음 기준값`, async () => {
      const f = form({ ...CO, assetKind: kind });
      expect(firstIssue(f)).toBeNull();
      expect((await determined(f)).tax).toBe(169_060_000);
    });
    for (const [name, r] of RESIDUES) {
      // 수정 전: 환산 400 · 환산+숨은 133,060,000 · 감정·매매사례 + 1.5억 236,010,000 · 감정(값 없음) 400 appraisalValue
      it(`${kind} — ${name}`, async () => {
        const f = form({ ...CO, assetKind: kind, ...r });
        expect(firstIssue(f)).toBeNull();
        const { tax, body } = await determined(f);
        expect(tax).toBe(169_060_000);
        expect([body.useEstimatedAcquisition, body.acquisitionMethod, body.standardPriceAtAcquisition]).toEqual([false, "actual", undefined]);
      });
    }
  }
});

describe("[R6] 단건 신축(자가건축) 토지 — 잔재가 있어도 신축비용 그대로 (165,060,000)", () => {
  it("잔재 없음 기준값", async () => {
    expect((await determined(form(NEWC))).tax).toBe(165_060_000);
  });
  // 수정 전: 환산 400 · 환산+숨은 142,766,667 · 매매사례 + 1.5억 181,410,000 (감정 행은 신축비용 칸 자체를 덮으므로 뺀다)
  for (const [name, r] of RESIDUES.filter(([n]) => !n.startsWith("감정 +"))) {
    it(name, async () => {
      const f = form({ ...NEWC, ...r });
      expect(firstIssue(f)).toBeNull();
      const { tax, body } = await determined(f);
      expect(tax).toBe(165_060_000);
      expect(body.acquisitionMethod).toBe("actual");
    });
  }
});

describe("[R7] 다건(연간 합산) 이월과세 토지 — totalTax 185,966,000 (지방소득세 포함)", () => {
  it("잔재 없음 기준값", async () => {
    const m = await runMulti([form(CO)]);
    expect(m.totalTax).toBe(185_966_000);
  });
  // 수정 전: 환산 400 · 환산+숨은 146,366,000 · 감정·매매사례 + 1.5억 259,611,000
  for (const [name, r] of RESIDUES.filter(([n]) => n !== "감정(값 없음)")) {
    it(name, async () => {
      const m = await runMulti([form({ ...CO, ...r })]);
      expect(m.status, JSON.stringify(m.json).slice(0, 300)).toBe(200);
      expect(m.totalTax).toBe(185_966_000);
    });
  }
});

const LAND2 = {
  ...makeDefaultAsset(2), assetId: "l2", addressJibun: "서울 강남구 테스트동 1-2", assetKind: "land", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2020-06-01", fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100", standardPriceAtTransfer: "300000000",
} as AssetForm;
const bundle = (a: AssetForm, b: AssetForm) =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "1600000000", bundledSaleMode: "apportioned", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [a, b],
  })) as TransferFormData;
const bundledTax = async (f: TransferFormData) => {
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 300)).toBe(200);
  return (s.json.data as B).aggregated.determinedTax as number;
};

describe("[R8·R9] 함께 양도(안분 · 계약 16억 · 키 3억/3억) — 436,935,000", () => {
  // 수정 전 주 자산: 환산 400 · 환산+숨은 396,435,000 · 감정·매매사례 + 1.5억 508,935,000
  for (const [name, r] of RESIDUES) {
    it(`R8 주 자산 이월과세 — ${name}`, async () => {
      const f = bundle({ ...makeDefaultAsset(1), ...CO, assetId: "c", standardPriceAtTransfer: "300000000", ...r } as AssetForm, LAND2);
      expect(firstIssue(f)).toBeNull();
      expect(await bundledTax(f)).toBe(436_935_000);
    });
  }
  it("R9 두 번째 자산 이월과세 · 매매사례 잔재 — ⑧이 「첫 번째 자산에서만」으로 막지 않는다 (수정 전 막다른 길)", async () => {
    const b = { ...makeDefaultAsset(2), ...CO, assetId: "c2", addressJibun: "서울 강남구 테스트동 1-3", standardPriceAtTransfer: "300000000", isSalesCaseAcquisition: true, similarSalesValue: "150000000" } as AssetForm;
    const f = bundle({ ...LAND2, assetId: "l1" } as AssetForm, b);
    expect(firstIssue(f)).toBeNull();
    expect(await bundledTax(f)).toBe(436_935_000);
  });
});

describe("[R10] ⑥ 사이드바 — 잔재가 있어도 잔재 없음 행과 같다", () => {
  const sb = (a: Partial<AssetForm>) => {
    const row = computeTransferPerAssetSummary(form(a), null).rows[0];
    return [row.acqPrice, row.acqPending, row.expensePending];
  };
  // 수정 전(이월과세): 환산 (0·true·true) · 환산+숨은 (266,666,666·false·true) · 감정+1.5억 (150,000,000·false·true) · 감정 (0·false·true) · 매매사례 (150,000,000·false·true)
  it("이월과세 토지", () => {
    const none = sb(CO);
    expect(none).toEqual([0, false, false]);
    for (const [name, r] of RESIDUES.filter(([n]) => n !== "감정 + 숨은 1.5억")) expect(sb({ ...CO, ...r }), name).toEqual(none);
  });
  // 수정 전(신축): 환산 (200,000,000·false·true) · 감정 (200,000,000·false·true) · 매매사례 (150,000,000·false·true)
  it("신축 토지", () => {
    const none = sb(NEWC);
    expect(none).toEqual([200_000_000, false, false]);
    for (const [name, r] of RESIDUES.filter(([n]) => n !== "감정 + 숨은 1.5억")) expect(sb({ ...NEWC, ...r }), name).toEqual(none);
  });
  it("감정 + 자산 단위 실가 칸 1.5억 — 필요경비 pending은 풀린다(취득가액 1.5억은 칸 값이라 남는다 · V-15)", () => {
    expect(sb({ ...CO, isAppraisalAcquisition: true, fixedAcquisitionPrice: "150000000" })).toEqual([150_000_000, false, false]);
  });
});

describe("[R11 · C5] 상가 이월과세 — 감정·매매사례 잔재만 무시, 환산 토글(화면에 보인다)은 지금대로 (Q-3 a)", () => {
  const CB = { ...CO, assetKind: "commercial_building" } as Partial<AssetForm>;
  it("R11 잔재 없음 · 감정 + 1.5억 · 매매사례 + 1.5억 → 169,060,000 (수정 전 236,010,000)", async () => {
    for (const r of [{}, RESIDUES[2][1], RESIDUES[4][1]]) {
      const f = form({ ...CB, ...r });
      expect(firstIssue(f)).toBeNull();
      expect((await determined(f)).tax).toBe(169_060_000);
    }
  });
  it("C5 환산 토글 ON + 기준시가 — ④ 본문은 환산 그대로(수정 전후 같음 · V-5 확인 전이라 값만 고정)", async () => {
    const { tax, body } = await determined(form({ ...CB, useEstimatedAcquisition: true, ...HID }));
    expect([body.useEstimatedAcquisition, body.acquisitionMethod]).toEqual([true, "estimated"]);
    expect(tax).toBe(133_060_000);
  });
});

describe("[C1] 이월과세 「증여자 취득가액 모름 · 일반 기준시가 환산」 — 환산 잔재는 지금도 세액 무관 · 감정 잔재는 무시", () => {
  const G = {
    ...CO,
    carryover: { ...CO.carryover!, useEstimatedAcquisition: true, estimationMode: "general", donorAcquisitionPrice: "", donorStandardPriceAtAcquisition: "100000000", donorStandardPriceAtTransfer: "300000000" },
  } as Partial<AssetForm>;
  it("잔재 없음 · 환산 · 환산 + 숨은 기준시가 → 133,060,000 (수정 전후 같음)", async () => {
    for (const r of [{}, RESIDUES[0][1], RESIDUES[1][1]]) expect((await determined(form({ ...G, ...r }))).tax).toBe(133_060_000);
  });
  it("감정 + 1.5억 · 매매사례 + 1.5억 → 133,060,000 (수정 전 234,750,000)", async () => {
    for (const r of [RESIDUES[2][1], RESIDUES[4][1]]) expect((await determined(form({ ...G, ...r }))).tax).toBe(133_060_000);
  });
});

describe("[C2] 매매 — 자산 단위 산정 방식은 지금대로 읽는다", () => {
  const P = { ...CO, acquisitionCause: "purchase", acquisitionDate: "2005-06-01", carryover: { ...CARRYOVER_DEFAULTS } } as Partial<AssetForm>;
  it("환산 + 기준시가 → estimated · 감정 → appraisal · 매매사례 → salesCase", async () => {
    expect((await determined(form({ ...P, ...RESIDUES[1][1] }))).body.acquisitionMethod).toBe("estimated");
    expect((await determined(form({ ...P, ...RESIDUES[2][1], ...HID }))).body.acquisitionMethod).toBe("appraisal");
    expect((await determined(form({ ...P, ...RESIDUES[4][1], ...HID }))).body.acquisitionMethod).toBe("salesCase");
  });
});

// 신축 건물 + 매매 토지 · 계약 10억 · 안분 (`building-std-nonpurchase-apportioned-two-parts.anchor.test.ts`와 같은 시료)
describe("[R12] 신축 건물 × 일괄양도 안분 · 환산 잔재 — 두 칸 경로에 들어간다 (Q-6 b)", () => {
  const NEWB = {
    assetId: "b", addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", transferType: "regular", useEstimatedAcquisition: true,
    acquisitionCause: "newConstruction", acquisitionDate: "2005-06-01", occupancyApprovalDate: "2005-06-01", fixedAcquisitionPrice: "200000000",
  } as Partial<AssetForm>;
  const AREA = { acquisitionArea: "100", transferArea: "100" };
  const LANDB = {
    ...makeDefaultAsset(2), assetId: "l", addressJibun: "서울 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase", transferType: "regular",
    acquisitionDate: "2020-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
    standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
  } as AssetForm;
  const f10 = (b: AssetForm) =>
    rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
      transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
      contractTotalPrice: "1000000000", bundledSaleMode: "apportioned", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets: [b, LANDB],
    })) as TransferFormData;
  it("옛 키 3억(토지분만) — ⑧이 건물분 칸을 지목한다 (수정 전 ⑧ 통과 · ⑫ 400)", () => {
    const b = { ...makeDefaultAsset(1), ...NEWB, ...AREA, standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000" } as AssetForm;
    expect(buildingStdTransferTwoPartsApplies(b)).toBe(true);
    expect(firstIssue(f10(b))?.field).toBe("buildingStandardPriceAtTransfer");
  });
  it("두 칸 입력 → 키 340M · 결정세액 199,785,000 · 신축비용(실가)으로 계산", async () => {
    let b = { ...makeDefaultAsset(1), ...NEWB } as AssetForm;
    for (const p of [AREA, { standardPricePerSqmAtTransfer: "3000000" }, { buildingStandardPriceAtTransfer: "40000000" }]) b = { ...b, ...withBuildingStdTotals(b, p) } as AssetForm;
    expect(b.standardPriceAtTransfer).toBe("340000000");
    const f = f10(b);
    expect(firstIssue(f)).toBeNull();
    let body: B = {};
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
    }));
    try { await callTransferTaxAPI(f); } finally { vi.unstubAllGlobals(); }
    expect(body.acquisitionMethod).toBe("actual");
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
    const json = (await res.json()) as B;
    expect(res.status, JSON.stringify(json.error)).toBe(200);
    expect(json.data.aggregated.determinedTax).toBe(199_785_000);
  });
});

// 리뷰 후속(§13.4) — §164⑨ 1호(공익수용)·2호(공매·경락) 게이트도 같은 leaf를 본다. ④가 환산을 보내지 않으므로(엔진 특례 미발동)
// ⑤가 칸을 열고 ⑧이 보상가액·공매가액을 요구하면 「값을 넣어도 쓰이지 않는 필수 칸」이 된다.
describe("[R13] 이월과세·신축 토지 × 공익수용·공매 — 환산 잔재가 있어도 보상가액·공매가액을 요구하지 않는다", () => {
  const EXPR = { transferCause: "public_expropriation" } as Partial<AssetForm>;
  const AUC = { isAuctionTransfer: true } as Partial<AssetForm>;
  const cases: [string, Partial<AssetForm>, number][] = [["이월과세", CO, 169_060_000], ["신축", NEWC, 165_060_000]];
  for (const [cause, base, tax] of cases) {
    for (const [track, t] of [["공익수용", EXPR], ["공매·경락", AUC]] as const) {
      it(`${cause} × ${track} — 잔재 없음 · 환산 · 환산 + 숨은 기준시가 모두 ⑧ 통과 · ${tax.toLocaleString()}`, async () => {
        // 수정 전: 잔재 두 행에서 ⑧ compensationPerSqm(공익수용) · auctionPrice(공매) 차단
        for (const r of [{}, RESIDUES[0][1], RESIDUES[1][1]]) {
          const f = form({ ...base, ...t, ...r });
          expect(firstIssue(f), JSON.stringify(r)).toBeNull();
          const { tax: got, body } = await determined(f);
          expect(got).toBe(tax);
          expect(body.compensationPerSqm).toBeUndefined();
        }
      });
    }
  }
  it("이월과세 주택 × 공익수용 — 주택 총액 트랙도 요구하지 않는다 · 169,060,000 (수정 전: 잔재 두 행에서 ⑧ housingCompensationTotal 차단)", async () => {
    for (const r of [{}, RESIDUES[0][1], RESIDUES[1][1]]) {
      const f = form({ ...CO, assetKind: "housing", ...EXPR, ...r });
      expect(firstIssue(f), JSON.stringify(r)).toBeNull();
      expect((await determined(f)).tax).toBe(169_060_000);
    }
  });
  it("대조 — 이월과세 일반 기준시가 환산(④가 환산을 보낸다) + 자산 플래그는 지금대로 보상가액을 요구한다", () => {
    const G = { ...CO, carryover: { ...CO.carryover!, useEstimatedAcquisition: true, estimationMode: "general", donorAcquisitionPrice: "", donorStandardPriceAtAcquisition: "100000000", donorStandardPriceAtTransfer: "300000000" } } as Partial<AssetForm>;
    expect(firstIssue(form({ ...G, ...EXPR, ...RESIDUES[1][1] }))?.field).toBe("compensationPerSqm");
    expect(firstIssue(form({ ...G, ...AUC, ...RESIDUES[1][1] }))?.field).toBe("auctionPrice");
    // 자산 플래그 없이는 지금도 닫혀 있다 — 이 갈래를 플래그 없이 여는지는 확인 필요(계획서 §13.4 · 바꾸지 않았다)
    expect(firstIssue(form({ ...G, ...EXPR }))).toBeNull();
  });
  it("대조 — 매매 토지 환산 × 공익수용은 지금대로 보상가액을 요구한다 · 상가 이월과세 환산 토글(보인다)도 지금대로", () => {
    const P = { ...CO, acquisitionCause: "purchase", acquisitionDate: "2005-06-01", carryover: { ...CARRYOVER_DEFAULTS } } as Partial<AssetForm>;
    expect(firstIssue(form({ ...P, ...EXPR, ...RESIDUES[1][1] }))?.field).toBe("compensationPerSqm");
    expect(firstIssue(form({ ...CO, assetKind: "commercial_building", ...EXPR, ...RESIDUES[1][1] }))?.field).toBe("compensationPerSqm");
  });
});
