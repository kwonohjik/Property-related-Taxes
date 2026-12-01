/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 화면 경로 anchor (계획서 §6 PR-4 · §7.4)
 * 폼 상태(AssetForm) → ④ 본문(`buildTransferTaxRequestBody`) → route(POST /api/calc/transfer)까지 교재 문제 03 X·Y·C·D를 실측한다.
 *
 * 세액 기대값은 PR-2 route anchor(`transfer.route.related-party-price.anchor.test.ts`)와 같은 PR-0 probe 가정이다
 * (토지 · 양도 2026-06-01 · 양도측 케이스는 취득 2018-06-01 · 취득가 1억 / 취득측 케이스는 양도가 8억 · 취득 2020-01-01).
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
import { buildTransferTaxRequestBody, callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { relatedPartyFormScope } from "@/lib/calc/related-party-price-form-scope";
import { relatedPartySummaryPrices } from "@/lib/stores/transfer-per-asset-summary-related-party";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { validateRelatedPartyPrice } from "@/lib/calc/transfer-tax-validate-related-party-price";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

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

/** 화면 폼 — 토지 단건 · 단건 모드의 양도가액은 contractTotalPrice(= actualSalePrice 미러) */
export function landForm(over: Partial<AssetForm> & { sale: string; acqDate: string; acqPrice: string }): TransferFormData {
  const { sale, acqDate, acqPrice, ...rest } = over;
  const a: AssetForm = {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionCause: "purchase",
    acquisitionDate: acqDate,
    fixedAcquisitionPrice: acqPrice,
    actualSalePrice: sale,
    ...rest,
  };
  return { ...createDefaultTransferFormData(), transferDate: "2026-06-01", contractTotalPrice: sale, assets: [a] } as TransferFormData;
}

const SALE = { acqDate: "2018-06-01", acqPrice: "100000000" };
const ACQ = { sale: "800000000", acqDate: "2020-01-01" };

describe("교재 문제 03 — 화면 경로: 폼 → ④ 본문 → route", () => {
  it("X 특수관계법인(소득처분 있음): 양도가액 5억 → 시가 3억 (④ 본문은 원래 거래대가 5억 + rp 키)", async () => {
    const form = landForm({
      ...SALE, sale: "500000000",
      rpSaleCounterparty: "related_corp", rpSaleMarketValue: "300000000", rpSaleCorpDisposition: "yes",
    });
    const body = buildTransferTaxRequestBody(form);
    expect(body).toMatchObject({
      transferPrice: 500_000_000,
      rpSaleCounterparty: "related_corp", rpSaleMarketValue: 300_000_000, rpSaleCorpDisposition: "yes",
    });
    expect(body).not.toHaveProperty("rpAcqCounterparty");
    // ⑧ · ⑥ · route가 같은 3억
    expect(relatedPartyFormScope(form).evaluation?.adjustedTransferPrice).toBe(300_000_000);
    expect(validateRelatedPartyPrice(form, "자산 1")).toBeNull();
    expect(relatedPartySummaryPrices(form)).toEqual({ sale: 300_000_000 });
    const r = await post(JSON.parse(JSON.stringify(body)));
    expect(r.status, JSON.stringify(r.json.error)).toBe(200);
    expect(r.json.data.result.transferGain).toBe(200_000_000);
    expect(r.json.data.result.totalTax).toBe(47_245_000);
    expect(r.json.data.result.relatedPartyPriceAdjustment.sale).toMatchObject({ adjustedPrice: 300_000_000, giftAmount: 0 });
  });

  it("Y 부친(특수관계인): 양도가액 10억 → 6.5억 (증여재산가액 3.5억)", async () => {
    const form = landForm({ ...SALE, sale: "1000000000", rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000" });
    const body = buildTransferTaxRequestBody(form);
    expect(body).toMatchObject({ transferPrice: 1_000_000_000, rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 });
    const ev = relatedPartyFormScope(form).evaluation;
    expect(ev?.adjustedTransferPrice).toBe(650_000_000);
    expect(ev?.sale?.giftAmount).toBe(350_000_000);
    expect(validateRelatedPartyPrice(form, "자산 1")).toBeNull();
    const r = await post(JSON.parse(JSON.stringify(body)));
    expect(r.status, JSON.stringify(r.json.error)).toBe(200);
    expect(r.json.data.result.transferGain).toBe(550_000_000);
    expect(r.json.data.result.totalTax).toBe(173_646_000);
  });

  it("B 비특수관계인(정당한 사유 없음): 양도가액 5억 → 4억", async () => {
    const form = landForm({
      ...SALE, sale: "500000000",
      rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "none",
    });
    expect(relatedPartyFormScope(form).evaluation?.adjustedTransferPrice).toBe(400_000_000);
    const r = await post(JSON.parse(JSON.stringify(buildTransferTaxRequestBody(form))));
    expect(r.status, JSON.stringify(r.json.error)).toBe(200);
    expect(r.json.data.result.totalTax).toBe(82_357_000);
  });

  it("C 조부(특수관계인, 증여세 과세받음): 취득가액 1억 → 3.5억", async () => {
    const form = landForm({ ...ACQ, acqPrice: "100000000", rpAcqCounterparty: "related_person", rpAcqMarketValue: "500000000", rpAcqGiftTaxed: "yes" });
    const body = buildTransferTaxRequestBody(form);
    expect(body).toMatchObject({ acquisitionPrice: 100_000_000, rpAcqCounterparty: "related_person", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" });
    expect(relatedPartyFormScope(form).evaluation?.adjustedAcquisitionPrice).toBe(350_000_000);
    expect(relatedPartySummaryPrices(form)).toEqual({ acq: 350_000_000 });
    const r = await post(JSON.parse(JSON.stringify(body)));
    expect(r.status, JSON.stringify(r.json.error)).toBe(200);
    expect(r.json.data.result.transferGain).toBe(450_000_000);
    expect(r.json.data.result.totalTax).toBe(144_606_000);
  });

  it("D 친구(비특수, 정당한 사유 없음, 증여세 과세받음): 취득가액 1억 → 2억", async () => {
    const form = landForm({
      ...ACQ, acqPrice: "100000000",
      rpAcqCounterparty: "unrelated", rpAcqMarketValue: "500000000", rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes",
    });
    expect(relatedPartyFormScope(form).evaluation?.adjustedAcquisitionPrice).toBe(200_000_000);
    const r = await post(JSON.parse(JSON.stringify(buildTransferTaxRequestBody(form))));
    expect(r.status, JSON.stringify(r.json.error)).toBe(200);
    expect(r.json.data.result.totalTax).toBe(203_247_000);
  });
});

describe("④ 미전송 · 3중 패턴", () => {
  it("callTransferTaxAPI가 fetch에 싣는 본문 ≡ buildTransferTaxRequestBody(⑧·⑤·⑥이 읽는 본문)", async () => {
    const form = landForm({ ...SALE, sale: "1000000000", rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000" });
    const captured: { body?: unknown } = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init?: RequestInit) => {
        captured.body = JSON.parse(String(init?.body));
        return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as unknown as Response;
      }),
    );
    try {
      await callTransferTaxAPI(form);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(captured.body).toEqual(JSON.parse(JSON.stringify(buildTransferTaxRequestBody(form))));
    expect(captured.body).toMatchObject({ rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 });
  });

  it("상대방 none(초기값)이면 rp 키를 하나도 싣지 않는다", () => {
    const body = buildTransferTaxRequestBody(landForm({ ...SALE, sale: "500000000" }));
    expect(Object.keys(body).filter((k) => k.startsWith("rp"))).toEqual([]);
  });

  it("옛 저장본(rp 필드 전부 undefined)도 ④·⑧·⑥이 같은 「해당 없음」으로 읽는다", () => {
    const form = landForm({ ...SALE, sale: "500000000" });
    const legacy = { ...form.assets[0] } as Record<string, unknown>;
    for (const k of Object.keys(legacy)) if (k.startsWith("rp")) delete legacy[k];
    const f2 = { ...form, assets: [legacy as unknown as AssetForm] };
    expect(Object.keys(buildTransferTaxRequestBody(f2)).filter((k) => k.startsWith("rp"))).toEqual([]);
    expect(validateRelatedPartyPrice(f2, "자산 1")).toBeNull();
    expect(relatedPartySummaryPrices(f2)).toBeNull();
  });

  it("고른 상대방에 쓰이는 칸만 싣는다 — 남은 숨은 값(정당한 사유·소득처분)은 싣지 않는다", () => {
    const form = landForm({
      ...SALE, sale: "1000000000",
      rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000",
      rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "yes",
    });
    const body = buildTransferTaxRequestBody(form);
    expect(Object.keys(body).filter((k) => k.startsWith("rp")).sort()).toEqual(["rpSaleCounterparty", "rpSaleMarketValue"]);
  });
});

describe("후속 PR-A — 폼 → ④ 본문 → route: 특수관계 없는 법인 · 취득측 특수관계법인 시가 선택", () => {
  it("비특수 법인 + 2026 양도 + 처분 없음: 5억 → 4억 · 개인 B와 같은 총 납부세액 82,357,000 · 처분·정당한 사유 키를 싣는다", async () => {
    const form = landForm({
      ...SALE, sale: "500000000",
      rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "no",
    });
    const body = buildTransferTaxRequestBody(form);
    expect(body).toMatchObject({ rpSaleCounterparty: "unrelated_corp", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "no" });
    expect(relatedPartyFormScope(form).evaluation?.adjustedTransferPrice).toBe(400_000_000);
    const r = await post(JSON.parse(JSON.stringify(body)));
    expect(r.status, JSON.stringify(r.json.error)).toBe(200);
    expect(r.json.data.result.totalTax).toBe(82_357_000);
  });

  it("비특수 법인 + 처분 있음 → ⑧·⑫·route 모두 막는다(칸 rpSaleCorpDisposition) · 개인은 같은 값이 남아도 싣지 않는다", async () => {
    const corp = landForm({
      ...SALE, sale: "500000000",
      rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "yes",
    });
    expect(relatedPartyFormScope(corp).evaluation?.issues.map((i) => i.path)).toEqual(["rpSaleCorpDisposition"]);
    const r = await post(JSON.parse(JSON.stringify(buildTransferTaxRequestBody(corp))));
    expect(r.status).toBe(400);
    const person = landForm({
      ...SALE, sale: "500000000",
      rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "yes",
    });
    expect(buildTransferTaxRequestBody(person).rpSaleCorpDisposition).toBeUndefined();
    expect(relatedPartyFormScope(person).evaluation?.issues).toEqual([]);
  });

  it("취득측 특수관계법인: 시가 미입력 + 처분금액 2천만 → 취득가액 1억2천만(④는 시가 0을 싣고 ⑫·route가 통과)", async () => {
    const form = landForm({
      ...ACQ, acqPrice: "100000000",
      rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: "20000000",
    });
    const body = buildTransferTaxRequestBody(form);
    expect(body).toMatchObject({ rpAcqCounterparty: "related_corp", rpAcqCorpDispositionAmount: 20_000_000 });
    expect(relatedPartyFormScope(form).evaluation?.issues).toEqual([]);
    expect(relatedPartySummaryPrices(form)).toEqual({ acq: 120_000_000 });
    const r = await post(JSON.parse(JSON.stringify(body)));
    expect(r.status, JSON.stringify(r.json.error)).toBe(200);
    expect(r.json.data.result.relatedPartyPriceAdjustment.purchase.adjustedPrice).toBe(120_000_000);
  });
});

describe("⑥ 사이드바 — 조정 후 가액", () => {
  it("Y: 양도가액 행이 6.5억 · 조정 전 입력(10억)이 아니다", () => {
    const form = landForm({ ...SALE, sale: "1000000000", rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000" });
    const row = computeTransferPerAssetSummary(form, null).rows[0];
    expect(row.salePrice).toBe(650_000_000);
    expect(row.saleTransferNote).toBe("가격 조정 반영");
  });
  it("C: 취득가액 행이 3.5억", () => {
    const form = landForm({ ...ACQ, acqPrice: "100000000", rpAcqCounterparty: "related_person", rpAcqMarketValue: "500000000", rpAcqGiftTaxed: "yes" });
    const row = computeTransferPerAssetSummary(form, null).rows[0];
    expect(row.acqPrice).toBe(350_000_000);
    expect(row.acqNote).toBe("가격 조정 반영");
  });
  it("조정하지 않으면(모름·미선택·해당 없음) 입력값 그대로 · 표시 문구도 없다", () => {
    // 비특수관계인 · 정당한 사유 모름 — 조정하지 않는다(확인 필요)
    const form = landForm({ ...SALE, sale: "500000000", rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "unknown" });
    expect(relatedPartySummaryPrices(form)).toBeNull();
    expect(computeTransferPerAssetSummary(form, null).rows[0].salePrice).toBe(500_000_000);
    expect(computeTransferPerAssetSummary(form, null).rows[0].saleTransferNote).toBeUndefined();
  });
  it("필수 입력 미완(시가 없음)이면 조정하지 않고 입력값 그대로", () => {
    const form = landForm({ ...SALE, sale: "1000000000", rpSaleCounterparty: "related_person" });
    expect(relatedPartySummaryPrices(form)).toBeNull();
    expect(computeTransferPerAssetSummary(form, null).rows[0].salePrice).toBe(1_000_000_000);
  });
});
