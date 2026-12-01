/**
 * 후속 PR-A route anchor — 특수관계 없는 법인(소득세법 §96③2호 나목 · 시행령 §161의3) · 취득측 특수관계법인 시가 선택 입력
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md 「후속 PR-A」
 * 기대값은 모두 이 route 실측이다(`makeMockRates()` 기반 — 정본 세율표 아님). 핵심은 「조정 입력 route ≡ 조정값을 손으로 넣은 route」.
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

const BASE = {
  propertyType: "land", transferPrice: 500_000_000, transferDate: "2026-06-01", acquisitionPrice: 100_000_000, acquisitionDate: "2018-06-01",
  expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
  isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, residencePeriodMonths: 0, annualBasicDeductionUsed: 0,
};
const CORP = { ...BASE, rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" };

describe("양도측 — 특수관계 없는 법인 + 2026.1.1. 이후 양도", () => {
  it("처분 없음 → 교재 B와 같다: 5억/시가 1억 → 양도가액 4억 · 증여 1억 — 총 납부세액 118,206,000 → 82,357,000(교재 B 개인과 같음)", async () => {
    const r = await ok({ ...CORP, rpSaleCorpDisposition: "no" });
    expect(r.transferGain).toBe(300_000_000);
    expect(r.totalTax).toBe(82_357_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({
      counterparty: "unrelated_corp", status: "applied", basis: "96_3_2_ga", adjustedPrice: 400_000_000, giftAmount: 100_000_000,
    });
    // 개인과 같은 세액
    const person = await ok({ ...BASE, rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" });
    expect(person.totalTax).toBe(r.totalTax);
  });

  it("처분 있음 → 400 · 칸은 rpSaleCorpDisposition · 영 §161의3 안내", async () => {
    const r = await post({ ...CORP, rpSaleCorpDisposition: "yes" });
    expect(r.status).toBe(400);
    const msg = JSON.stringify(r.json.error);
    expect(msg).toContain("rpSaleCorpDisposition");
    expect(msg).toContain("소득세법 시행령 §161의3");
    expect(msg).toContain("자동 반영하지 않음");
  });

  it("처분 미선택 → 400 · 칸은 rpSaleCorpDisposition(자동으로 «없음»을 채우지 않는다)", async () => {
    const r = await post(CORP);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json.error)).toContain("rpSaleCorpDisposition");
  });

  it("대가가 시가 이하(법문 「시가보다 높은 가격으로」 미충족) → 처분 있음·미선택이어도 400이 아니다 · 조정 없음 · 확인 필요 없음", async () => {
    for (const rpSaleCorpDisposition of ["yes", undefined, "unknown"]) {
      for (const marketValue of [500_000_000, 800_000_000]) {
        const body = { ...CORP, rpSaleMarketValue: marketValue, ...(rpSaleCorpDisposition ? { rpSaleCorpDisposition } : {}) };
        const r = await ok(body);
        const sale = r.relatedPartyPriceAdjustment.sale;
        expect(sale.status, `${rpSaleCorpDisposition}/${marketValue}`).toBe("not_applied");
        expect(sale.notAppliedCode).toBe("not_above_market");
        expect(sale.needsConfirmation).toBe(false);
        expect(JSON.stringify(r.warnings ?? [])).not.toContain("나목");
        // 조정을 쓰지 않은 같은 거래와 세액이 같다
        expect(r.totalTax).toBe((await ok(BASE)).totalTax);
      }
    }
  });

  it("처분 모름 → 4억으로 계산하되 나목 차감 미반영 + 「확인이 필요한」 고지가 warnings에 한 번", async () => {
    const r = await ok({ ...CORP, rpSaleCorpDisposition: "unknown" });
    expect(r.totalTax).toBe(82_357_000);
    expect(r.relatedPartyPriceAdjustment.sale.needsConfirmation).toBe(true);
    const notices = (r.warnings as string[]).filter((w) => w.includes("배당·기타소득 처분 여부를 모름"));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatch(/^\[양도측\]/);
  });

  it("2025-12-31 양도 → 처분 질문 없이 4억(나목 시행 전) — 손으로 4억을 넣은 route와 같다", async () => {
    const date = { transferDate: "2025-12-31" };
    const r = await ok({ ...CORP, ...date });
    const manual = await ok({ ...BASE, ...date, transferPrice: 400_000_000 });
    expect(r.relatedPartyPriceAdjustment.sale.adjustedPrice).toBe(400_000_000);
    expect(r.totalTax).toBe(manual.totalTax);
    expect(r.transferGain).toBe(manual.transferGain);
  });

  it("경계: 2026-01-01 양도는 처분을 요구하고 2025-12-31은 요구하지 않는다", async () => {
    expect((await post({ ...CORP, transferDate: "2026-01-01" })).status).toBe(400);
    expect((await post({ ...CORP, transferDate: "2025-12-31" })).status).toBe(200);
  });

  it("특수관계 없는 «개인»은 2026 이후에도 처분 질문이 없다(기존 경로 불변)", async () => {
    const r = await ok({ ...BASE, rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" });
    expect(r.relatedPartyPriceAdjustment.sale.adjustedPrice).toBe(400_000_000);
  });
});

describe("취득측", () => {
  const ACQ = { ...BASE, transferPrice: 800_000_000, acquisitionDate: "2020-01-01" };

  it("특수관계 없는 법인 → 교재 D와 같다: 취득 1억/시가 5억 · 과세받음 → 취득가액 2억 — 총 납부세액 203,247,000", async () => {
    const r = await ok({ ...ACQ, rpAcqCounterparty: "unrelated_corp", rpAcqMarketValue: 500_000_000, rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" });
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({ counterparty: "unrelated_corp", basis: "163_10_1", adjustedPrice: 200_000_000, giftAmount: 100_000_000 });
    expect(r.totalTax).toBe(203_247_000);
  });

  it("특수관계법인 시가 미입력 + 처분금액 2천만 → 취득가액 1억2천만 · 손으로 1억2천만을 넣은 route와 같다", async () => {
    const r = await ok({ ...ACQ, rpAcqCounterparty: "related_corp", rpAcqMarketValue: 0, rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: 20_000_000 });
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({ basis: "163_10_2", contractPrice: 100_000_000, adjustedPrice: 120_000_000 });
    const manual = await ok({ ...ACQ, acquisitionPrice: 120_000_000 });
    expect(r.totalTax).toBe(manual.totalTax);
    expect(r.transferGain).toBe(manual.transferGain);
  });

  it("시가 키 자체를 보내지 않아도 같다(미전송 ≡ 미입력)", async () => {
    const r = await ok({ ...ACQ, rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: 20_000_000 });
    expect(r.relatedPartyPriceAdjustment.purchase.adjustedPrice).toBe(120_000_000);
  });

  it("시가 선택은 취득측 특수관계법인만 — 취득측 개인·비특수 법인은 시가 없으면 400(rpAcqMarketValue)", async () => {
    for (const cp of ["related_person", "unrelated", "unrelated_corp"]) {
      const r = await post({ ...ACQ, rpAcqCounterparty: cp, rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" });
      expect(r.status, cp).toBe(400);
      expect(JSON.stringify(r.json.error), cp).toContain("rpAcqMarketValue");
    }
  });

  it("양도측 특수관계법인도 시가는 필수(§96③1호는 시가로 대체)", async () => {
    const r = await post({ ...BASE, rpSaleCounterparty: "related_corp", rpSaleCorpDisposition: "yes" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json.error)).toContain("rpSaleMarketValue");
  });
});
