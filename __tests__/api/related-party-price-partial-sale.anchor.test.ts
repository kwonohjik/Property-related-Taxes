/**
 * anchor: 특수관계인 가격 조정 RP-1 — 일부 양도 시 취득측 §35 자동 가산 차단 (2026-12-06 리뷰, 사용자 선택 B)
 *
 * 법령: 상속세 및 증여세법 §43②(KoreanLaw 2026-12-06 실독) — §35 이익은 「1년 이내 동일한 거래」를 합산해 계산한다(거래 단위).
 * 결함(전): 취득측 §35 증여재산가액을 «이번에 양도한 몫»의 대가·시가로 계산 → 일부 양도면 기준금액(시가 30%·3억)이 어긋난다.
 *   실측: 비상장 1만 주를 주당 10만(10억)에 부친에게서 취득, 시가 20억, 5천 주 양도 → 올바른 가산 3.5억(= 7억 × 1/2),
 *   코드는 2억(양도분 시가 10억 입력) 또는 12억(전체 시가 20억 입력) — 차단·고지 없음.
 * 처리(B): 주식 — «이 거래로 취득한 주식을 모두 양도» 질문(`rpAcqWholeSold`), 「아니오」·미선택은 막는다(수동 영 §163⑩1호 칸으로 안내).
 *          부동산 — 면적 「일부 양도」는 구조 차단(`rpAcqPartialArea` → `acq_partial_area`). 둘 다 §35 경로만(특수관계법인 제외).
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

import { POST as transferPOST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { relatedPartyFormScope } from "@/lib/calc/related-party-price-form-scope";
import { validateRelatedPartyPrice } from "@/lib/calc/transfer-tax-validate-related-party-price";
import { buildRelatedPartyPricePayload } from "@/lib/calc/related-party-price-payload";
import { RELATED_PARTY_STRUCTURE_MESSAGES } from "@/lib/calc/related-party-price-scope";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import { stockTransferInputSchema as baseSchema, addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import { evaluateStockRelatedPartyPrice } from "@/lib/calc/stock-related-party-price-scope";
import { STOCK_RELATED_PARTY_STRUCTURE_MESSAGES } from "@/lib/calc/stock-related-party-price-scope";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

// ─── 주식 ───────────────────────────────────────────────

const stockSchema = addStockRefines(baseSchema);
const toEngineInput = (data: unknown) => buildEngineInput(coerceDates(data as Record<string, unknown>, [...STOCK_DATE_FIELDS]));

/** 비상장 · 양도 2026-06-01 · 취득 2020-01-01 · 5천 주 — 취득 대가 주당 10만(양도분 5억) · 양도 15억 */
function stockForm(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "예제법인",
    marketType: "unlisted",
    isMajorShareholder: true,
    priorYearEndDate: "2025-12-31",
    acquisitionCause: "purchase",
    acquisitionDate: "2020-01-01",
    transferDate: "2026-06-01",
    shareCount: "5000",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: "1500000000",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: "500000000",
    filingType: "preliminary",
    filingDate: "2026-08-31",
    acqRelatedKind: "related_person",
    acqMarketValue: "1000000000",
    acqGiftTaxed: "yes",
    ...o,
  };
}
const rpFields = (errs: { field: string; severity: string }[]) =>
  [...new Set(errs.filter((e) => e.severity === "error" && e.field.startsWith("rp")).map((e) => e.field))].sort();
function stockZodPaths(f: StockTransferFormData): string[] {
  const parsed = stockSchema.safeParse(buildStockTransferApiBody(f));
  if (parsed.success) return [];
  return [...new Set(parsed.error.issues.map((i) => String(i.path[0])).filter((p) => p.startsWith("rp")))].sort();
}

describe("주식 — 전량 양도 질문 (rpAcqWholeSold)", () => {
  it("①②③ initial은 미선택 · normalize는 구 저장본·변조 값을 빈 값으로", () => {
    expect(createInitialStockFormData().acqWholeSold).toBe("");
    expect(normalizeStockFormData({}).acqWholeSold).toBe("");
    expect(normalizeStockFormData({ acqWholeSold: "maybe" }).acqWholeSold).toBe("");
    for (const v of ["yes", "no"] as const) expect(normalizeStockFormData({ acqWholeSold: v }).acqWholeSold).toBe(v);
  });

  it("④ §35 경로 상대방만 싣는다 — 특수관계법인·해당 없음·미선택은 싣지 않는다", () => {
    expect(buildStockTransferApiBody(stockForm({ acqWholeSold: "yes" })).rpAcqWholeSold).toBe("yes");
    expect(buildStockTransferApiBody(stockForm({ acqRelatedKind: "unrelated_corp", acqWholeSold: "no" })).rpAcqWholeSold).toBe("no");
    expect(buildStockTransferApiBody(stockForm()).rpAcqWholeSold).toBeUndefined();
    expect(buildStockTransferApiBody(stockForm({ acqRelatedKind: "related_corp", acqWholeSold: "no" })).rpAcqWholeSold).toBeUndefined();
    expect(buildStockTransferApiBody(stockForm({ acqRelatedKind: "none", acqWholeSold: "no" })).rpAcqWholeSold).toBeUndefined();
  });

  it("⑧↔⑫ 같은 칸을 막는다 — 미선택 «선택하세요» · 「아니오」 «자동 가산하지 않습니다» · 「예」 통과", () => {
    for (const [v, code] of [["", "acq_whole_sold_required"], ["no", "acq_partial_sale"]] as const) {
      const f = stockForm({ acqWholeSold: v });
      expect(rpFields(validateStep2(f)), v).toEqual(["rpAcqWholeSold"]);
      expect(stockZodPaths(f), v).toEqual(["rpAcqWholeSold"]);
      expect(validateStep2(f).find((e) => e.field === "rpAcqWholeSold")?.message).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES[code]);
    }
    const ok = stockForm({ acqWholeSold: "yes" });
    expect(rpFields(validateStep2(ok))).toEqual([]);
    expect(stockZodPaths(ok)).toEqual([]);
  });

  it("상대방별 — 비특수 개인·법인도 묻는다 · 특수관계법인은 묻지 않는다(소득처분 금액 경로)", () => {
    for (const k of ["unrelated", "unrelated_corp"] as const) {
      expect(rpFields(validateStep2(stockForm({ acqRelatedKind: k, acqJustifiableReason: "none" }))), k).toContain("rpAcqWholeSold");
    }
    const corp = stockForm({ acqRelatedKind: "related_corp", acqCorpDisposition: "yes", acqCorpDispositionAmount: "20000000" });
    expect(rpFields(validateStep2(corp))).toEqual([]);
    expect(stockZodPaths(corp)).toEqual([]);
  });

  it("「예」 → ⑫ 통과 본문이 ⑭를 거쳐 엔진에 닿고 가산한다(대가 5억 · 시가 10억 → 증여재산가액 2억 · 취득가액 7억)", () => {
    const parsed = stockSchema.safeParse(buildStockTransferApiBody(stockForm({ acqWholeSold: "yes" })));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const input = toEngineInput(parsed.data);
    expect(input.rpAcqWholeSold).toBe("yes");
    const r = calculateStockTransferTax(input);
    expect(r.relatedPartyPriceAdjustment?.purchase?.giftAmount).toBe(200_000_000);
    expect(r.acquisitionPrice).toBe(700_000_000);
  });

  it("엔진 직접 호출도 같다 — 「아니오」·미전송은 throw(자동 가산 없음)", () => {
    const parsed = stockSchema.safeParse(buildStockTransferApiBody(stockForm({ acqWholeSold: "yes" })));
    if (!parsed.success) throw new Error("fixture");
    const input = toEngineInput(parsed.data);
    expect(() => calculateStockTransferTax({ ...input, rpAcqWholeSold: "no" })).toThrow(/일부만 양도/);
    expect(() => calculateStockTransferTax({ ...input, rpAcqWholeSold: undefined })).toThrow(/모두 양도하는지/);
  });

  it("리뷰 실측 사례 — 「예」로 답한 전량(1만 주) 양도는 거래 전체 §35: 증여재산가액 7억", () => {
    const ev = evaluateStockRelatedPartyPrice({
      marketType: "unlisted",
      transferPriceMode: "actual",
      acquisitionMode: "actual",
      acquisitionCause: "purchase",
      acquisitionDate: "2020-01-01",
      transferDate: "2025-06-01",
      shareCount: 10000,
      perShareTransferPrice: 300000,
      perShareAcquisitionPrice: 100000,
      rpAcqCounterparty: "related_person",
      rpAcqWholeSold: "yes",
      rpAcqMarketValue: 2_000_000_000,
      rpAcqGiftTaxed: "yes",
    });
    expect(ev.issues).toEqual([]);
    expect(ev.purchase?.giftAmount).toBe(700_000_000);
  });
});

// ─── 부동산 ─────────────────────────────────────────────

function reForm(asset: Partial<AssetForm> = {}): TransferFormData {
  const a: AssetForm = {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionCause: "purchase",
    acquisitionDate: "2018-06-01",
    fixedAcquisitionPrice: "100000000",
    actualSalePrice: "1000000000",
    areaScenario: "partial",
    acquisitionArea: "100",
    transferArea: "50",
    rpAcqCounterparty: "related_person",
    rpAcqMarketValue: "500000000",
    rpAcqGiftTaxed: "yes",
    ...asset,
  };
  return { ...createDefaultTransferFormData(), transferDate: "2026-06-01", contractTotalPrice: "1000000000", assets: [a] } as TransferFormData;
}

describe("부동산 — 면적 「일부 양도」 취득측 구조 차단 (rpAcqPartialArea)", () => {
  it("④ §35 경로 상대방 + 일부 양도에서만 싣는다", () => {
    expect(buildRelatedPartyPricePayload(reForm().assets[0]).rpAcqPartialArea).toBe(true);
    expect(buildRelatedPartyPricePayload(reForm({ rpAcqCounterparty: "unrelated", rpAcqJustifiableReason: "none" }).assets[0]).rpAcqPartialArea).toBe(true);
    expect(buildRelatedPartyPricePayload(reForm({ areaScenario: "same" }).assets[0]).rpAcqPartialArea).toBeUndefined();
    expect(buildRelatedPartyPricePayload(reForm({ rpAcqCounterparty: "related_corp" }).assets[0]).rpAcqPartialArea).toBeUndefined();
    expect(buildRelatedPartyPricePayload(reForm({ rpAcqCounterparty: "none" }).assets[0]).rpAcqPartialArea).toBeUndefined();
  });

  it("⑤⑧ 폼 범위·validate와 ⑫·route가 같은 문구로 막는다(rpAcqCounterparty)", async () => {
    const form = reForm();
    const scope = relatedPartyFormScope(form);
    expect(scope.acquisitionIssue?.code).toBe("acq_partial_area");
    expect(validateRelatedPartyPrice(form, "자산 1")).toContain(RELATED_PARTY_STRUCTURE_MESSAGES.acq_partial_area);

    const body = JSON.parse(JSON.stringify(scope.body)) as Record<string, unknown>;
    expect(body.rpAcqPartialArea).toBe(true);
    const zod = propertySchema.safeParse(body);
    expect(zod.success).toBe(false);
    if (!zod.success) {
      const rp = zod.error.issues.filter((i) => String(i.path[0]).startsWith("rp"));
      expect(rp.map((i) => i.path.join("."))).toEqual(["rpAcqCounterparty"]);
      expect(rp[0].message).toBe(RELATED_PARTY_STRUCTURE_MESSAGES.acq_partial_area);
    }
    const res = await transferPOST(
      new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    );
    expect(res.status).toBe(400);
    const j = (await res.json()) as { error?: { fieldErrors?: Record<string, string[]> } };
    expect(j.error?.fieldErrors?.rpAcqCounterparty?.[0]).toBe(RELATED_PARTY_STRUCTURE_MESSAGES.acq_partial_area);
  });

  it("전체 양도(면적 같음)는 그대로 통과 — 차단은 일부 양도에만", () => {
    const scope = relatedPartyFormScope(reForm({ areaScenario: "same", acquisitionArea: "100", transferArea: "100" }));
    expect(scope.acquisitionIssue).toBeNull();
    expect(scope.evaluation?.purchase?.applied).toBe(true);
  });
});
