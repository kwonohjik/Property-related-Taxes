/**
 * anchor: 특수관계인 가격 조정 RP-2 — 상증법 §43② 1년 합산 «확인 필요» 고지 (사용자 결정 2026-12-07 «고지만»)
 *
 * 법령: 상속세 및 증여세법 §43② · 시행령 §32의4 1의2호(KoreanLaw 2026-12-06·07 실독) — §35 저가양수·고가양도 이익은
 * 증여일부터 소급 1년 이내 동일한 거래를 이익별로 합산해 금액기준을 계산한다. 이 계산은 거래 1건 기준이라 고지만 한다(세액 불변).
 * 고지 대상: §35를 실제로 계산한 쪽 — 적용(§96③2호 가목·영 §163⑩1호) 또는 §35 금액기준 미달(below_threshold).
 * 고지 안 함: 특수관계법인(§96③1호 시가 대체·영 §163⑩2호 소득처분) · 정당한 사유 있음·모름 · 대가가 시가 이상/이하(방향 아님).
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
import { relatedPartyFormScope } from "@/lib/calc/related-party-price-form-scope";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { adjustRelatedPartyPrice } from "@/lib/tax-engine/related-party-price-adjustment";
import type { RelatedPartyPriceInput } from "@/lib/tax-engine/related-party-price-adjustment";
import { buildRelatedPartyWarnings, relatedPartyAnnualAggregationNotice } from "@/lib/tax-engine/related-party-price-notices";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { stockTransferInputSchema as baseSchema, addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const SALE_NOTICE = `[양도측] ${relatedPartyAnnualAggregationNotice("sale")}`;
const ACQ_NOTICE = `[취득측] ${relatedPartyAnnualAggregationNotice("purchase")}`;

const leaf = (o: Partial<RelatedPartyPriceInput>) =>
  adjustRelatedPartyPrice({
    side: "purchase",
    counterparty: "related_person",
    contractPrice: 100_000_000,
    marketValue: 500_000_000,
    giftTaxed: "yes",
    tradeDate: new Date("2020-01-01"),
    ...o,
  } as RelatedPartyPriceInput);

describe("고지 단일 소스 — buildRelatedPartyWarnings", () => {
  it("문구는 §43②·§32의4를 말하고 방향별 거래 유형을 쓴다", () => {
    expect(relatedPartyAnnualAggregationNotice("purchase")).toContain("상증법 §43② · 상증령 §32의4");
    expect(relatedPartyAnnualAggregationNotice("purchase")).toContain("저가양수");
    expect(relatedPartyAnnualAggregationNotice("sale")).toContain("고가양도");
  });

  it("§35를 계산한 쪽만 — 적용 · 금액기준 미달", () => {
    expect(buildRelatedPartyWarnings({ purchase: leaf({}) })).toContain(ACQ_NOTICE); // 교재 C: 가산 2.5억
    const below = leaf({ contractPrice: 400_000_000 }); // 차액 1억 < min(1.5억, 3억)
    expect(below.notAppliedCode).toBe("below_threshold");
    expect(buildRelatedPartyWarnings({ purchase: below })).toContain(ACQ_NOTICE);
    const sale = leaf({ side: "sale", contractPrice: 800_000_000, marketValue: 500_000_000 });
    expect(sale.basis).toBe("96_3_2_ga");
    expect(buildRelatedPartyWarnings({ sale })).toContain(SALE_NOTICE);
  });

  it("§35를 거치지 않은 쪽은 고지하지 않는다", () => {
    const cases = [
      leaf({ counterparty: "related_corp", corpDisposition: "yes", corpDispositionAmount: 20_000_000 }), // 영 §163⑩2호
      leaf({ side: "sale", counterparty: "related_corp", contractPrice: 800_000_000, corpDisposition: "yes" }), // 법 §96③1호
      leaf({ counterparty: "unrelated", justifiableReason: "exists" }),
      leaf({ counterparty: "unrelated", justifiableReason: "unknown" }),
      leaf({ giftTaxed: "no" }),
      leaf({ contractPrice: 600_000_000 }), // 대가 ≥ 시가 — 저가양수 아님
    ];
    for (const r of cases) {
      const w = buildRelatedPartyWarnings({ [r.side]: r });
      expect(w.some((x) => x.includes("§43②")), `${r.side}/${r.counterparty}/${r.notAppliedCode ?? r.basis}`).toBe(false);
    }
  });
});

describe("결과까지 — 부동산 route · 주식 엔진", () => {
  it("부동산 교재 C(조부 저가양수) → 결과 warnings에 [취득측] 고지 · 세액 경로는 그대로(취득가액 3.5억)", async () => {
    const a: AssetForm = {
      ...makeDefaultAsset(1),
      assetKind: "land",
      acquisitionCause: "purchase",
      acquisitionDate: "2018-06-01",
      fixedAcquisitionPrice: "100000000",
      actualSalePrice: "1000000000",
      rpAcqCounterparty: "related_person",
      rpAcqMarketValue: "500000000",
      rpAcqGiftTaxed: "yes",
    };
    const form = { ...createDefaultTransferFormData(), transferDate: "2026-06-01", contractTotalPrice: "1000000000", assets: [a] } as TransferFormData;
    const body = relatedPartyFormScope(form).body;
    const res = await POST(
      new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    );
    expect(res.status).toBe(200);
    const j = (await res.json()) as { data: { result: { warnings: string[]; relatedPartyPriceAdjustment: { purchase: { adjustedPrice: number } } } } };
    expect(j.data.result.relatedPartyPriceAdjustment.purchase.adjustedPrice).toBe(350_000_000);
    expect(j.data.result.warnings).toContain(ACQ_NOTICE);
    expect(j.data.result.warnings.some((w) => w.startsWith("[양도측]") && w.includes("§43②"))).toBe(false);
  });

  it("주식 교재 C → 엔진 warnings에 [취득측] 고지", () => {
    const f: StockTransferFormData = {
      ...createInitialStockFormData(),
      securityName: "예제법인",
      marketType: "unlisted",
      isMajorShareholder: true,
      priorYearEndDate: "2025-12-31",
      acquisitionCause: "purchase",
      acquisitionDate: "2020-01-01",
      transferDate: "2026-06-01",
      shareCount: "1000",
      transferPriceMode: "actual",
      transferActualInputMode: "total",
      transferTotalPrice: "800000000",
      acquisitionMode: "actual",
      acquisitionActualInputMode: "total",
      acquisitionTotalPrice: "100000000",
      filingType: "preliminary",
      filingDate: "2026-08-31",
      acqRelatedKind: "related_person",
      acqWholeSold: "yes",
      acqMarketValue: "500000000",
      acqGiftTaxed: "yes",
    };
    const parsed = addStockRefines(baseSchema).safeParse(buildStockTransferApiBody(f));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const r = calculateStockTransferTax(buildEngineInput(coerceDates(parsed.data as Record<string, unknown>, [...STOCK_DATE_FIELDS])));
    expect(r.acquisitionPrice).toBe(350_000_000);
    expect(r.warnings).toContain(ACQ_NOTICE);
  });
});
