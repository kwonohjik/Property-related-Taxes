/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 차단 격자 전수 (계획서 §7.2 A-10 · A-12)
 *
 * 같은 입력을 **세 층**에 넣어 결론이 같은지 본다 — 평가 단일 소스(`evaluateRelatedPartyPrice`, ⑧도 이것을 쓴다) · ⑫ Zod(`propertySchema`) · route(POST).
 * 「⑧은 통과, ⑫는 차단」 모순이 없다는 증거(메모리 `feedback_fe8_vs_12_parity_grid`). 차단 대상은 계획서 §2.3 #3·#12·#13·#17·#20.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { propertySchema, propertyItemSchema } from "@/lib/api/transfer-tax-schema";
import { buildJudgmentEngineInput } from "@/app/api/calc/one-house-exemption/judgment-request";
import { substituteRelatedPartyPrice } from "@/app/api/calc/transfer/related-party-price-substitution";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import {
  evaluateRelatedPartyPrice,
  isRelatedPartyPriceRequested,
  RELATED_PARTY_PRICE_BODY_KEYS,
  RELATED_PARTY_STRUCTURE_MESSAGES,
  type RelatedPartyBodyKey,
  type RelatedPartyStructureCode,
} from "@/lib/calc/related-party-price-scope";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const post = async (handler: (r: NextRequest) => Promise<Response>, url: string, body: object) => {
  const res = await handler(new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as J };
};
const single = (b: object) => post(POST, "http://l/api/calc/transfer", b);

const BASE = {
  propertyType: "land", transferPrice: 1_000_000_000, transferDate: "2026-06-01", acquisitionPrice: 100_000_000, acquisitionDate: "2018-06-01",
  expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
  isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, residencePeriodMonths: 0, annualBasicDeductionUsed: 0,
};
const SALE = { rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 };
const ACQ = { rpAcqCounterparty: "related_person", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" };

/** 세 층의 이슈 경로 */
async function layers(body: Record<string, unknown>) {
  const ev = evaluateRelatedPartyPrice(body);
  const zod = propertySchema.safeParse(body);
  const zodPaths = zod.success ? [] : zod.error.issues.map((i) => i.path.join("."));
  const r = await single(body);
  const routePaths = r.status === 400 ? Object.keys(r.json.error?.fieldErrors ?? {}) : [];
  return { ev, zod, zodPaths, r, routePaths };
}

describe("구조 차단 격자 — 평가·⑫·route가 같은 칸에서 같은 결론 (A-10)", () => {
  const grid: Array<[RelatedPartyStructureCode, Record<string, unknown>, Record<string, unknown>]> = [
    ["asset_type", { propertyType: "presale_right" }, SALE],
    ["burdened_gift", { transferType: "burdened_gift" }, SALE],
    ["share", { ownershipRatio: 0.5 }, SALE],
    ["share", { totalPropertyTransferPrice: 2_000_000_000 }, SALE],
    ["expropriation_auction", { isAuctionTransfer: true, auctionPrice: 900_000_000 }, SALE],
    ["expropriation_auction", { transferCause: "public_expropriation" }, SALE],
    ["land_building_split", { isSeparateAcquisition: true }, SALE],
    ["land_building_split", { selfOwns: "land_only" }, SALE],
    ["acq_cause", { acquisitionCause: "inheritance", decedentAcquisitionDate: "2010-01-01" }, ACQ],
    ["acq_cause", { acquisitionCause: "gift" }, ACQ],
    ["acq_cause", { propertyType: "building", isSelfBuilt: true, buildingType: "new", acquisitionCause: "purchase" }, ACQ],
    ["acq_mode", { useEstimatedAcquisition: true, standardPriceAtAcquisition: 50_000_000, standardPriceAtTransfer: 200_000_000 }, ACQ],
    ["acq_mode", { acquisitionMethod: "appraisal", appraisalValue: 100_000_000 }, ACQ],
    ["acq_price_required", { acquisitionPrice: 0 }, ACQ],
  ];
  it.each(grid)("%s — %j", async (code, mod, rp) => {
    const body = { ...BASE, ...mod, ...rp };
    const { ev, zod, zodPaths, r, routePaths } = await layers(body);
    const path: RelatedPartyBodyKey = "rpSaleCounterparty" in rp ? "rpSaleCounterparty" : "rpAcqCounterparty";
    expect(ev.issues.map((i) => i.code)).toContain(code);
    expect(ev.issues.find((i) => i.code === code)?.message).toBe(RELATED_PARTY_STRUCTURE_MESSAGES[code]);
    expect(zod.success).toBe(false);
    expect(zodPaths).toContain(path);
    expect(r.status).toBe(400);
    expect(routePaths).toContain(path);
  });

  it("같은 구조라도 상대방이 해당 없음이면 막지 않는다 — 종전 경로 그대로(회귀 0)", () => {
    for (const mod of [{ propertyType: "presale_right" }, { transferType: "burdened_gift" }, { ownershipRatio: 0.5 }, { isSeparateAcquisition: true }]) {
      expect(evaluateRelatedPartyPrice({ ...BASE, ...mod, rpSaleCounterparty: "none", rpAcqCounterparty: "none" }).issues).toEqual([]);
      expect(isRelatedPartyPriceRequested({ ...BASE, ...mod })).toBe(false);
    }
  });

  it("취득측 전용 조건(취득원인·취득방식)은 양도측만 쓸 때 막지 않는다 — 양도가액 조정은 취득 방식과 무관", async () => {
    const body = { ...BASE, ...SALE, acquisitionCause: "gift", useEstimatedAcquisition: true, standardPriceAtAcquisition: 50_000_000, standardPriceAtTransfer: 200_000_000 };
    expect(evaluateRelatedPartyPrice(body).issues).toEqual([]);
  });

  it("컴패니언(일괄양도)·다필지·겸용 등 객체형 구조는 평가 단일 소스가 막는다", () => {
    const cases: Array<[RelatedPartyStructureCode, Record<string, unknown>]> = [
      ["companion", { companionAssets: [{ assetId: "c1" }] }],
      ["parcels", { parcels: [{}] }],
      ["land_building_split", { landAcquisitionDate: "2018-06-01" }],
      ["carryover_debt", { carryoverTaxation: { giftAssumedDebt: 1 } }],
      ["special_valuation", { mixedUse: {} }],
      ["special_valuation", { generalBuildingValuation: {} }],
      ["special_valuation", { redevelopment: {} }],
      ["special_valuation", { preDeemedPurchase: {} }],
      ["special_valuation", { familyBusinessInheritance: {} }],
    ];
    for (const [code, mod] of cases) {
      const ev = evaluateRelatedPartyPrice({ ...BASE, ...mod, ...SALE });
      expect(ev.issues.map((i) => i.code), JSON.stringify(mod)).toEqual([code]);
    }
  });

  it("같은 날 취득 주택의 배율 초과 부수토지 분리(landAcquisitionDate) 차단 문구가 그 구조를 명시한다", () => {
    const ev = evaluateRelatedPartyPrice({ ...BASE, landAcquisitionDate: "2018-06-01", ...SALE });
    expect(ev.issues.map((i) => i.code)).toEqual(["land_building_split"]);
    expect(ev.issues[0].message).toContain("배율 초과 부수토지");
  });

  it("직접 지은 건물(isSelfBuilt)은 양도측 조정은 막지 않고 취득측만 막는다", () => {
    const b = { ...BASE, propertyType: "building", isSelfBuilt: true, buildingType: "new" };
    expect(evaluateRelatedPartyPrice({ ...b, ...SALE }).issues).toEqual([]);
    expect(evaluateRelatedPartyPrice({ ...b, ...ACQ }).issues.map((i) => i.code)).toEqual(["acq_cause"]);
  });

  it("함께 양도하는 자산 객체 안의 rp* 키는 침묵 strip되지 않고 400이다(상대방 키가 최상위에 없어도)", async () => {
    const body = { ...BASE, companionAssets: [{ assetId: "c1", assetLabel: "A", assetKind: "land", transferPrice: 100_000_000, acquisitionPrice: 10_000_000, acquisitionDate: "2018-06-01", rpSaleCounterparty: "related_person", rpSaleMarketValue: 1 }] };
    const zod = propertySchema.safeParse(body);
    const paths = zod.success ? [] : zod.error.issues.map((i) => i.path.join("."));
    expect(paths).toContain("companionAssets.0.rpSaleCounterparty");
    const bad = await single(body);
    expect(bad.status).toBe(400);
  });

  it("route 안전망 — ⑫가 놓친 조합이 와도 치환 지점이 같은 판정으로 던진다(이중 방어)", () => {
    expect(() => substituteRelatedPartyPrice({ ...BASE, ...SALE, ownershipRatio: 0.5 })).toThrow(TaxCalculationError);
    try {
      substituteRelatedPartyPrice({ ...BASE, ...SALE, ownershipRatio: 0.5 });
    } catch (e) {
      expect((e as TaxCalculationError).details).toMatchObject({ path: "rpSaleCounterparty" });
    }
  });
});

describe("leaf 범위 밖 → 입력 칸 (⑧·⑫·route 같은 경로)", () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ["양도일 2016-12-31 — 연혁 하한(2017.1.1.) 전", { ...SALE, transferDate: "2016-12-31", acquisitionDate: "2010-01-01" }, "rpSaleCounterparty"],
    ["취득일 2015-12-31 — 연혁 하한(2016.1.1.) 전", { ...ACQ, acquisitionDate: "2015-12-31" }, "rpAcqCounterparty"],
    ["시가 미입력(양도)", { rpSaleCounterparty: "related_person" }, "rpSaleMarketValue"],
    ["시가 미입력(취득)", { rpAcqCounterparty: "related_person", rpAcqGiftTaxed: "yes" }, "rpAcqMarketValue"],
    ["정당한 사유 미선택(양도 · 비특수)", { rpSaleCounterparty: "unrelated", rpSaleMarketValue: 500_000_000 }, "rpSaleJustifiableReason"],
    ["소득처분 유무 미선택(양도 · 특수관계법인)", { rpSaleCounterparty: "related_corp", rpSaleMarketValue: 500_000_000 }, "rpSaleCorpDisposition"],
    ["특수관계법인에 시가 이하로 양도(R-9)", { rpSaleCounterparty: "related_corp", rpSaleMarketValue: 1_000_000_000, rpSaleCorpDisposition: "yes" }, "rpSaleCounterparty"],
    ["증여세 과세 여부 미선택(취득)", { rpAcqCounterparty: "related_person", rpAcqMarketValue: 500_000_000 }, "rpAcqGiftTaxed"],
    ["소득처분 있음인데 금액 미입력(취득 ⑩2호)", { rpAcqCounterparty: "related_corp", rpAcqMarketValue: 500_000_000, rpAcqCorpDisposition: "yes" }, "rpAcqCorpDispositionAmount"],
  ];
  it.each(cases)("%s", async (_n, mod, path) => {
    const body = { ...BASE, ...mod };
    const { ev, zod, zodPaths, r, routePaths } = await layers(body);
    expect(ev.issues.map((i) => i.path)).toContain(path);
    expect(zod.success).toBe(false);
    expect(zodPaths).toContain(path);
    expect(r.status).toBe(400);
    expect(routePaths).toContain(path);
  });

  it("연혁 경계 — 양도 2017-01-01 · 취득 2016-01-01은 통과한다", async () => {
    expect((await single({ ...BASE, ...SALE, transferDate: "2017-01-01", acquisitionDate: "2010-01-01" })).status).toBe(200);
    expect((await single({ ...BASE, ...ACQ, acquisitionDate: "2016-01-01", transferDate: "2026-06-01" })).status).toBe(200);
  });

  it("⑩2호 — 특수관계법인에서 취득 + 소득처분 금액: 취득가액에 그대로 더한다(1억 + 5천만 = 1.5억)", async () => {
    const r = await single({
      ...BASE, rpAcqCounterparty: "related_corp", rpAcqMarketValue: 500_000_000, rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: 50_000_000,
    });
    expect(r.status).toBe(200);
    const manual = await single({ ...BASE, acquisitionPrice: 150_000_000 });
    expect(r.json.data.result.transferGain).toBe(manual.json.data.result.transferGain);
    expect(r.json.data.result.relatedPartyPriceAdjustment.purchase).toMatchObject({ basis: "163_10_2", adjustedPrice: 150_000_000, disposalAdjustment: 50_000_000 });
  });
});

describe("다건 합산(v1 미지원) — 상대방을 고르면 400, 해당 없음은 통과", () => {
  const item = (extra: object) => ({ propertyId: "p1", propertyLabel: "부동산 1", ...BASE, ...extra });
  it("propertyItemSchema: 상대방 키만 거부하고 나머지 키는 단독으로 효과가 없다", () => {
    for (const k of ["rpSaleCounterparty", "rpAcqCounterparty"] as const) {
      const bad = propertyItemSchema.safeParse(item({ [k]: "related_person" }));
      expect(bad.success).toBe(false);
      expect(bad.error?.issues.some((i) => i.path.join(".") === k)).toBe(true);
      expect(propertyItemSchema.safeParse(item({ [k]: "none" })).error?.issues.some((i) => i.path.join(".") === k) ?? false).toBe(false);
    }
  });
  it("multi route 400", async () => {
    const r = await post(MULTI, "http://l/api/calc/transfer/multi", { taxYear: 2026, properties: [item({ ...SALE })] });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json.error)).toContain("rpSaleCounterparty");
  });
  it("10키 목록이 스키마 키와 같다(⑫ 누락 시 침묵 strip 방지)", () => {
    const keys = Object.keys(propertySchema.shape);
    for (const k of RELATED_PARTY_PRICE_BODY_KEYS) expect(keys).toContain(k);
    expect(RELATED_PARTY_PRICE_BODY_KEYS.length).toBe(10);
  });
});

describe("판정 메뉴 — 받아서 무시하지 않고 거부한다", () => {
  it("buildJudgmentEngineInput(1세대1주택·다주택 중과 판정 공용)이 상대방을 고른 본문을 거부한다 · 해당 없음은 통과", () => {
    const withRp = propertySchema.parse({ ...BASE, ...SALE });
    expect(() => buildJudgmentEngineInput(withRp)).toThrow(TaxCalculationError);
    const none = propertySchema.parse({ ...BASE, rpSaleCounterparty: "none" });
    expect(() => buildJudgmentEngineInput(none)).not.toThrow();
  });
});
