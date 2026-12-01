/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 부동산 양도세 route anchor (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §6 PR-2 · §7.2
 * 교재 문제 03(X·Y·B·C·D) 정답 — 양도가액 3억 / 6.5억 / 4억, 취득가액 3.5억 / 2억 — 이 route 입력으로 닿아 세액까지 나오는지 본다.
 *
 * 🔑 핵심 검증은 **「조정 입력 route ≡ 조정값을 손으로 넣은 route」** 다 — 단일 치환 지점이 이후 모든 단계(12억 판정·환산 분자·이월과세 A/B 재귀)에
 *    조정값을 한 번만 전달한다는 증거. 세액 기대값은 PR-0 probe 실측(계획서 「PR-0 probe 실측」)이며, 취득가·보유기간 등
 *    교재가 주지 않은 값은 그 표의 가정값이다(교재 정답이 아니라 «조정값을 받았을 때의 세액»).
 * ⚠️ 세액은 `makeMockRates()` 기반 실측이다(정본 세율표 아님).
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
import { preloadTaxRates } from "@/lib/db/tax-rates";
import {
  RELATED_PARTY_REVERSE_DIRECTION_NOTICE,
  RELATED_PARTY_SALE_GIFT_TAX_NOTICE,
} from "@/app/api/calc/transfer/related-party-price-substitution";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
async function post(body: object): Promise<{ status: number; json: J }> {
  const res = await POST(
    new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  return { status: res.status, json: await res.json() };
}
async function ok(body: object): Promise<J> {
  const r = await post(body);
  expect(r.status, JSON.stringify(r.json.error)).toBe(200);
  return r.json.data.result;
}
/** 조정 echo·그에 딸린 고지를 뗀 결과 — 손으로 조정값을 넣은 route 결과와 같아야 한다. */
function core(result: J): J {
  const { relatedPartyPriceAdjustment: echo, warnings, ...rest } = result;
  void echo;
  void warnings; // 고지 문구는 각 케이스가 따로 단언한다
  return rest;
}

/** PR-0 probe 가정 — 토지 · 양도 2026-06-01 · 취득 2018-06-01 · 취득가 1억(양도측 케이스) */
const SALE_BASE = {
  propertyType: "land", transferPrice: 500_000_000, transferDate: "2026-06-01", acquisitionPrice: 100_000_000, acquisitionDate: "2018-06-01",
  expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
  isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, residencePeriodMonths: 0, annualBasicDeductionUsed: 0,
};
/** 취득측 케이스 — 양도가 8억 · 취득 2020-01-01 · 거래대가 1억 */
const ACQ_BASE = { ...SALE_BASE, transferPrice: 800_000_000, acquisitionPrice: 100_000_000, acquisitionDate: "2020-01-01" };

const X = { ...SALE_BASE, rpSaleCounterparty: "related_corp", rpSaleMarketValue: 300_000_000, rpSaleCorpDisposition: "yes" };
const Y = { ...SALE_BASE, transferPrice: 1_000_000_000, rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 };
const B = { ...SALE_BASE, rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" };
const C = { ...ACQ_BASE, rpAcqCounterparty: "related_person", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" };
const D = { ...ACQ_BASE, rpAcqCounterparty: "unrelated", rpAcqMarketValue: 500_000_000, rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" };

describe("교재 문제 03 — route층 A-1~A-5 (세액은 PR-0 probe 실측)", () => {
  it("A-1 X 특수관계법인(소득처분 있음): 양도가액 5억 → 시가 3억 · 증여 0 — 총 납부세액 118,206,000 → 47,245,000", async () => {
    expect((await ok(SALE_BASE)).totalTax).toBe(118_206_000);
    const r = await ok(X);
    expect(r.transferGain).toBe(200_000_000);
    expect(r.totalTax).toBe(47_245_000);
    const s = r.relatedPartyPriceAdjustment.sale;
    expect(s).toMatchObject({ status: "applied", basis: "96_3_1", contractPrice: 500_000_000, adjustedPrice: 300_000_000, giftAmount: 0, disposalAdjustment: 200_000_000 });
    expect(r.relatedPartyPriceAdjustment.purchase).toBeUndefined();
  });

  it("A-2 Y 부친(특수관계인): 10억 → 6.5억 · 증여 3.5억 · 차액 5억 · 공제 1.5억 — 308,583,000 → 173,646,000", async () => {
    const r = await ok(Y);
    expect(r.transferGain).toBe(550_000_000);
    expect(r.totalTax).toBe(173_646_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({
      status: "applied", basis: "96_3_2_ga", adjustedPrice: 650_000_000, giftAmount: 350_000_000, priceDifference: 500_000_000, deduction: 150_000_000,
    });
    // 양도측은 증여세 과세 여부를 묻지 않는다(R-4) — 확인 필요 고지
    expect(r.warnings).toContain(RELATED_PARTY_SALE_GIFT_TAX_NOTICE);
  });

  it("A-3 B 친구(비특수, 정당한 사유 없음): 5억 → 4억 · 증여 1억 · 공제 3억 — 118,206,000 → 82,357,000", async () => {
    const r = await ok(B);
    expect(r.transferGain).toBe(300_000_000);
    expect(r.totalTax).toBe(82_357_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ status: "applied", adjustedPrice: 400_000_000, giftAmount: 100_000_000, deduction: 300_000_000 });
  });

  it("A-4 C 조부(특수관계인) 저가양수: 취득가액 1억 → 3.5억 · 증여 2.5억 — 243,903,000 → 144,606,000", async () => {
    expect((await ok(ACQ_BASE)).totalTax).toBe(243_903_000);
    const r = await ok(C);
    expect(r.transferGain).toBe(450_000_000);
    expect(r.totalTax).toBe(144_606_000);
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({
      status: "applied", basis: "163_10_1", contractPrice: 100_000_000, adjustedPrice: 350_000_000, giftAmount: 250_000_000,
    });
    expect(r.relatedPartyPriceAdjustment.sale).toBeUndefined();
  });

  it("A-5 D 친구(비특수) 저가양수: 취득가액 1억 → 2억 · 증여 1억 — 243,903,000 → 203,247,000", async () => {
    const r = await ok(D);
    expect(r.transferGain).toBe(600_000_000);
    expect(r.totalTax).toBe(203_247_000);
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({ status: "applied", adjustedPrice: 200_000_000, giftAmount: 100_000_000 });
  });
});

describe("단일 치환 지점 — 조정 입력 route ≡ 조정값을 손으로 넣은 route", () => {
  const cases: Array<[string, object, object]> = [
    ["X", X, { ...SALE_BASE, transferPrice: 300_000_000 }],
    ["Y", Y, { ...SALE_BASE, transferPrice: 650_000_000 }],
    ["B", B, { ...SALE_BASE, transferPrice: 400_000_000 }],
    ["C", C, { ...ACQ_BASE, acquisitionPrice: 350_000_000 }],
    ["D", D, { ...ACQ_BASE, acquisitionPrice: 200_000_000 }],
    ["양쪽 동시(Y 양도 + C 취득)", { ...Y, ...C, transferPrice: 1_000_000_000, acquisitionDate: "2020-01-01" }, { ...SALE_BASE, transferPrice: 650_000_000, acquisitionPrice: 350_000_000, acquisitionDate: "2020-01-01" }],
  ];
  it.each(cases)("%s", async (_n, withRp, manual) => {
    const a = core(await ok(withRp));
    const b = core(await ok(manual));
    expect(a).toEqual(b);
  });
});

describe("조정하지 않는 경우 — 입력 가격 그대로 · 종전 세액과 같다(회귀 0)", () => {
  it("해당 없음(none)과 잔존 입력값 — 미전송과 결과가 완전히 같고 echo 키가 없다", async () => {
    const plain = await ok(SALE_BASE);
    const none = await ok({ ...SALE_BASE, rpSaleCounterparty: "none", rpSaleMarketValue: 1, rpAcqMarketValue: 2 });
    expect(none).toEqual(plain);
    expect("relatedPartyPriceAdjustment" in none).toBe(false);
  });

  it("정당한 사유 있음(상증법 §35②) — 조정 없음, 세액 불변, 확인 필요 고지 없음", async () => {
    const r = await ok({ ...B, rpSaleJustifiableReason: "exists" });
    expect(r.totalTax).toBe(118_206_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ status: "not_applied", notAppliedCode: "justifiable_reason_exists", needsConfirmation: false });
    expect(r.warnings).toEqual([]);
  });

  it("정당한 사유 「모름」 — 조정하지 않고 확인 필요를 고지한다(「모름」을 사유 없음으로 읽지 않는다)", async () => {
    const r = await ok({ ...B, rpSaleJustifiableReason: "unknown" });
    expect(r.totalTax).toBe(118_206_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ status: "not_applied", needsConfirmation: true });
    expect(r.warnings.some((w: string) => w.includes("확인 필요"))).toBe(true);
    expect(r.warnings.some((w: string) => w.startsWith("[양도측] "))).toBe(true);
  });

  it("소득처분 없음 · 증여세 과세받지 않음 — 조정 없음", async () => {
    expect((await ok({ ...X, rpSaleCorpDisposition: "no" })).totalTax).toBe(118_206_000);
    expect((await ok({ ...C, rpAcqGiftTaxed: "no" })).totalTax).toBe(243_903_000);
  });

  it("특수관계인에게 시가보다 낮게 양도(저가양도) — §101① 영역이라 반영하지 않고 고지한다", async () => {
    const r = await ok({ ...SALE_BASE, rpSaleCounterparty: "related_person", rpSaleMarketValue: 800_000_000 });
    expect(r.totalTax).toBe(118_206_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ status: "not_applied", notAppliedCode: "not_above_market", reverseDirectionNotice: true });
    expect(r.warnings).toContain(RELATED_PARTY_REVERSE_DIRECTION_NOTICE);
  });

  it("§35 기준금액 경계 — 차액이 기준금액과 같으면 증여재산가액 0(조정 없음), 1원 넘으면 1원 조정", async () => {
    const eq = await ok({ ...SALE_BASE, transferPrice: 1_300_000_000, acquisitionPrice: 500_000_000, rpSaleCounterparty: "related_person", rpSaleMarketValue: 1_000_000_000 });
    expect(eq.relatedPartyPriceAdjustment.sale).toMatchObject({ giftAmount: 0, notAppliedCode: "below_threshold" });
    const plus = await ok({ ...SALE_BASE, transferPrice: 1_300_000_001, acquisitionPrice: 500_000_000, rpSaleCounterparty: "related_person", rpSaleMarketValue: 1_000_000_000 });
    expect(plus.relatedPartyPriceAdjustment.sale).toMatchObject({ status: "applied", giftAmount: 1, adjustedPrice: 1_300_000_000 });
  });
});

describe("기존 단계와의 상호작용 — 조정값이 이후 모든 단계에 한 번만 전달된다", () => {
  const HOUSE = {
    propertyType: "housing", transferPrice: 1_300_000_000, transferDate: "2026-06-01", acquisitionPrice: 300_000_000, acquisitionDate: "2015-01-01",
    expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 1, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
    isUnregistered: false, isNonBusinessLand: false, isOneHousehold: true, residencePeriodMonths: 130, annualBasicDeductionUsed: 0,
  };

  it("A-8 12억 판정 — 거래대가 13억은 고가주택 부분과세, 시가 8억 조정 후 10.4억은 12억 이하라 전액 비과세 (V-14 실측)", async () => {
    const base = await ok(HOUSE);
    expect(base).toMatchObject({ isExempt: false, isPartialExempt: true, determinedTax: 773_076 });
    const adj = await ok({ ...HOUSE, rpSaleCounterparty: "related_person", rpSaleMarketValue: 800_000_000 });
    // 차액 5억 · 기준금액 min(시가 30% = 2.4억, 3억) = 2.4억 → 증여 2.6억 → 양도가액 10.4억
    expect(adj.relatedPartyPriceAdjustment.sale).toMatchObject({ adjustedPrice: 1_040_000_000, giftAmount: 260_000_000 });
    expect(adj).toMatchObject({ isExempt: true, determinedTax: 0 });
    expect(core(adj)).toEqual(core(await ok({ ...HOUSE, transferPrice: 1_040_000_000 })));
  });

  it("A-9 환산취득가 — 분자에 조정 양도가액을 쓴다(5억×0.25=1.25억 → 3억×0.25=0.75억), 개산공제는 그대로 (V-15 실측)", async () => {
    const EST = { ...SALE_BASE, acquisitionPrice: 0, useEstimatedAcquisition: true, standardPriceAtAcquisition: 50_000_000, standardPriceAtTransfer: 200_000_000 };
    const base = await ok(EST);
    expect(base.transferGain).toBe(373_500_000); // 5억 − 1.25억 − 개산공제(취득 기준시가 5천만 × 3% = 150만)
    const adj = await ok({ ...EST, rpSaleCounterparty: "related_corp", rpSaleMarketValue: 300_000_000, rpSaleCorpDisposition: "yes" });
    expect(adj.transferGain).toBe(223_500_000); // 3억 − 0.75억 − 150만
    expect(core(adj)).toEqual(core(await ok({ ...EST, transferPrice: 300_000_000 })));
  });

  it("A-11 이월과세 A/B 재귀 — 양도가액을 한 번만 조정한다(6.5억 직접 입력과 같은 결과)", async () => {
    const CARRY = {
      ...SALE_BASE, transferPrice: 1_000_000_000, acquisitionPrice: 300_000_000, acquisitionDate: "2022-03-01", acquisitionCause: "carryover_gift",
      carryoverTaxation: {
        giftRegistryDate: "2022-03-01", donorAcquisitionDate: "2015-01-01", donorAcquisitionPrice: 100_000_000,
        useEstimatedAcquisition: false, giftTaxAmount: 5_000_000, giftDateValuation: 300_000_000,
      },
    };
    const adj = await ok({ ...CARRY, rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 });
    const manual = await ok({ ...CARRY, transferPrice: 650_000_000 });
    expect(adj.relatedPartyPriceAdjustment.sale.adjustedPrice).toBe(650_000_000);
    expect(core(adj)).toEqual(core(manual));
    // 두 번 조정했다면(6.5억 → 시가 5억 기준 재조정) 양도차익이 달라진다
    expect((await ok(CARRY)).transferGain).not.toBe(adj.transferGain);
  });
});
