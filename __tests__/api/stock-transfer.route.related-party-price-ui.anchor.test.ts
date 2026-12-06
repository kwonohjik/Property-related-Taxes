/**
 * anchor: 주식 양도세 특수관계인 가격 조정 — **화면 경로**(폼 → ④ body → ⑫ → ⑭ → 엔진 → 결과 echo·배지) (PR-6)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §7.4
 * 🔑 폼 필드에서 출발해 실제 route(`POST /api/calc/stock-transfer`)에 닿게 한다 — ⑫⑬⑭는 TypeScript가 못 잡으므로 «값이 세액까지 도달했는가»를 세액으로 단언한다.
 * 교재 문제 03 — B 4억 / C 3.5억 / D 2억 (+ X 3억 · Y 6.5억). 세액은 route anchor(`stock-transfer.route.related-party-price.anchor.test.ts`)와 같은 시료의
 * PR-0 probe 실측(비상장 소액주주 20% · 1,000주 · 취득 2020-01-01 · 양도 2026-06-01).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { relatedPartyFormula } from "@/components/calc/results/StockRelatedPartyPriceResultCard";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
async function post(body: unknown): Promise<{ status: number; json: J }> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/stock-transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  return { status: res.status, json: await res.json() };
}
/** 폼 → ④ body → route. fetch body와 같은 JSON 직렬화를 거친다(⑬) */
async function run(f: StockTransferFormData): Promise<J> {
  const r = await post(buildStockTransferApiBody(f));
  expect(r.status, JSON.stringify(r.json).slice(0, 500)).toBe(200);
  return r.json.result;
}

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "예제법인",
    marketType: "unlisted",
    isMajorShareholder: false,
    selfShareRatio: "0.1",
    selfMarketCap: "100000000",
    totalIssuedShares: "1000000",
    priorYearEndDate: "2025-12-31",
    acquisitionCause: "purchase",
    acquisitionDate: "2020-01-01",
    transferDate: "2026-06-01",
    shareCount: "1000",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: "500000000",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: "100000000",
    filingType: "preliminary",
    filingDate: "2026-08-31",
    ...o,
  };
}

const X: Partial<StockTransferFormData> = { transferRelatedKind: "related_corp", transferMarketValue: "300000000", transferCorpDisposition: "yes" };
const Y: Partial<StockTransferFormData> = { transferTotalPrice: "1000000000", transferRelatedKind: "related_person", transferMarketValue: "500000000" };
const B: Partial<StockTransferFormData> = { transferRelatedKind: "unrelated", transferMarketValue: "100000000", transferJustifiableReason: "none" };
const C: Partial<StockTransferFormData> = { transferTotalPrice: "800000000", acqRelatedKind: "related_person", acqWholeSold: "yes", acqMarketValue: "500000000", acqGiftTaxed: "yes" };
const D: Partial<StockTransferFormData> = {
  transferTotalPrice: "800000000",
  acqRelatedKind: "unrelated", acqWholeSold: "yes",
  acqMarketValue: "500000000",
  acqJustifiableReason: "none",
  acqGiftTaxed: "yes",
};

describe("화면 경로 anchor — 교재 문제 03 (폼 → route → 세액)", () => {
  it("해당 없음(기본) — 조정·echo·배지·고지 없음, 조정 전 세액 79,500,000", async () => {
    const r = await run(form());
    expect(r.calculatedTax).toBe(79_500_000);
    expect(r.relatedPartyPriceAdjustment).toBeUndefined();
    expect(r.appliedRules).not.toContain("§96③양도가액조정");
    expect(r.appliedRules).not.toContain("§163⑩취득가액가산");
  });
  it("X 특수관계법인(소득처분 있음): 양도가액 3억 · 산출세액 39,500,000 · 배지 §96③", async () => {
    const r = await run(form(X));
    expect(r.transferPrice).toBe(300_000_000);
    expect(r.calculatedTax).toBe(39_500_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ basis: "96_3_1", contractPrice: 500_000_000, adjustedPrice: 300_000_000, giftAmount: 0 });
    expect(r.appliedRules).toContain("§96③양도가액조정");
    expect(relatedPartyFormula(r.relatedPartyPriceAdjustment.sale)).toBe("양도가액 300,000,000 = 법인세법 §52 시가 300,000,000 (거래대가 500,000,000)");
  });
  it("Y 부친(특수관계인): 6.5억 · 증여재산가액 3.5억 · 산출세액 109,500,000", async () => {
    const r = await run(form(Y));
    expect(r.transferPrice).toBe(650_000_000);
    expect(r.calculatedTax).toBe(109_500_000);
    expect(relatedPartyFormula(r.relatedPartyPriceAdjustment.sale)).toBe("양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000");
  });
  it("B 친구(비특수·정당한 사유 없음): 양도가액 4억 · 증여재산가액 1억 · 산출세액 59,500,000", async () => {
    const r = await run(form(B));
    expect(r.transferPrice).toBe(400_000_000);
    expect(r.calculatedTax).toBe(59_500_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ basis: "96_3_2_ga", giftAmount: 100_000_000, contractPrice: 500_000_000 });
    expect(relatedPartyFormula(r.relatedPartyPriceAdjustment.sale)).toBe("양도가액 400,000,000 = 거래대가 500,000,000 − 증여재산가액 100,000,000");
    expect(r.appliedRules).toContain("§96③양도가액조정");
    expect(r.warnings.some((w: string) => w.includes("증여재산가액"))).toBe(true);
  });
  it("C 조부 저가양수: 취득가액 1억 → 3.5억 · 증여재산가액 2.5억 · 산출세액 89,500,000", async () => {
    const r = await run(form(C));
    expect(r.acquisitionPrice).toBe(350_000_000);
    expect(r.calculatedTax).toBe(89_500_000);
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({ basis: "163_10_1", contractPrice: 100_000_000, giftAmount: 250_000_000 });
    expect(relatedPartyFormula(r.relatedPartyPriceAdjustment.purchase)).toBe("취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000");
    expect(r.appliedRules).toContain("§163⑩취득가액가산");
    expect(r.appliedRules).not.toContain("§96③양도가액조정");
  });
  it("D 친구 저가양수: 취득가액 2억 · 산출세액 119,500,000", async () => {
    const r = await run(form(D));
    expect(r.acquisitionPrice).toBe(200_000_000);
    expect(r.calculatedTax).toBe(119_500_000);
    expect(relatedPartyFormula(r.relatedPartyPriceAdjustment.purchase)).toBe("취득가액 200,000,000 = 거래대가 100,000,000 + 증여재산가액 100,000,000");
  });
  it("양도·취득 양쪽 동시(B + D) — 한 계산에 두 조정이 한 번씩, 배지 둘", async () => {
    const r = await run(form({ ...B, ...D, transferTotalPrice: "500000000" }));
    expect(r.transferPrice).toBe(400_000_000);
    expect(r.acquisitionPrice).toBe(200_000_000);
    expect(r.appliedRules).toEqual(expect.arrayContaining(["§96③양도가액조정", "§163⑩취득가액가산"]));
  });
});

describe("미적용·모름 — 조정하지 않고 echo로 사유를 남긴다(배지 없음)", () => {
  it("정당한 사유 있음 → 조정 없음 · 세액 불변", async () => {
    const r = await run(form({ ...B, transferJustifiableReason: "exists" }));
    expect(r.transferPrice).toBe(500_000_000);
    expect(r.calculatedTax).toBe(79_500_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ applied: false, adjustedPrice: 500_000_000 });
    expect(r.appliedRules).not.toContain("§96③양도가액조정");
  });
  it("모름 → 조정하지 않고 «확인 필요» 고지", async () => {
    const r = await run(form({ ...B, transferJustifiableReason: "unknown" }));
    expect(r.calculatedTax).toBe(79_500_000);
    expect(r.relatedPartyPriceAdjustment.sale.needsConfirmation).toBe(true);
    expect(r.warnings.some((w: string) => w.startsWith("[양도측]") && w.includes("확인 필요"))).toBe(true);
  });
});

describe("④ 미전송 경로 — 숨은 섹션(분할)의 남은 값은 서버에 닿지 않는다(400 없이 조정 없는 계산)", () => {
  it("상장 정규장(코스피·장내) 양도에 남은 개인·비특수 상대방 값 → ④가 싣고 ⑫가 400(rpSaleCounterparty) — 섹션이 보이므로 선택지에서 고칠 수 있다", async () => {
    const f = form({ ...B, marketType: "kospi", isOnMarketTransaction: true, isMajorShareholder: false });
    const body = buildStockTransferApiBody(f);
    expect(body.rpSaleCounterparty).toBe("unrelated");
    const r = await post(body);
    expect(r.status).toBe(400);
    expect((r.json.issues ?? []).some((i: { path: (string | number)[] }) => i.path.join(".") === "rpSaleCounterparty")).toBe(true);
  });
  it("상장 정규장 양도 + 특수관계법인 → 200(비대주주 장내 비과세 분기도 끝까지 계산해 조정을 반영한 뒤 0으로 만든다) — 상대방만 «해당 없음»이면 키 없이 같은 200", async () => {
    const corp = form({ marketType: "kospi", isOnMarketTransaction: true, isMajorShareholder: false, transferRelatedKind: "related_corp", transferMarketValue: "300000000", transferCorpDisposition: "yes" });
    const body = buildStockTransferApiBody(corp);
    expect(body.rpSaleCounterparty).toBe("related_corp");
    const r = await post(body);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.result.relatedPartyPriceAdjustment?.sale?.applied).toBe(true);
    expect(r.json.result.transferPrice).toBe(300_000_000);
    const none = await post(buildStockTransferApiBody(form({ marketType: "kospi", isOnMarketTransaction: true, isMajorShareholder: false })));
    expect(none.status).toBe(200);
    expect(none.json.result.relatedPartyPriceAdjustment).toBeUndefined();
  });
  it("분할(lotsMode split)의 남은 값은 ④가 싣지 않아 정상 계산", async () => {
    const body = buildStockTransferApiBody(form({ ...B, lotsMode: "split" }));
    expect(body.rpSaleCounterparty).toBeUndefined();
  });
  it("서버 ⑫ 직접 호출은 같은 입력을 400으로 막는다(상장 정규장 + 개인 상대방)", async () => {
    const body = { ...buildStockTransferApiBody(form({ marketType: "kospi", isOnMarketTransaction: true })), rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" };
    const r = await post(body);
    expect(r.status).toBe(400);
  });
});
