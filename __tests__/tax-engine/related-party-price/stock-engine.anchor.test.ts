/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 주식 엔진 anchor (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §6 PR-3 · §7.3
 * - ⑭ `buildEngineInput`이 `RELATED_PARTY_PRICE_BODY_KEYS` 10키를 전부 엔진 입력으로 옮기는가(누락은 TypeScript가 못 잡는다)
 * - ⑫ refine ≡ 엔진 훅 — 같은 `evaluateStockRelatedPartyPrice`라 한쪽이 통과시키고 다른 쪽이 던지는 모순이 없는가
 * - 엔진 직접 호출(Date 입력)에서도 범위 밖은 조용히 조정하지 않고 던지는가
 */
import { describe, it, expect } from "vitest";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { addStockRefines, stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { RELATED_PARTY_PRICE_BODY_KEYS } from "@/lib/calc/related-party-price-scope";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const BODY: Record<string, unknown> = {
  marketType: "unlisted",
  isMajorShareholder: false,
  selfShareRatio: 0.001,
  selfMarketCap: 1e8,
  isLargestShareholderGroup: false,
  combinedShareRatio: 0,
  combinedMarketCap: 0,
  priorYearEndDate: "2025-12-31",
  isQualifyingBlockShareholder: false,
  isHeavyRealEstateForRate: false,
  isHeavyRealEstateForValuation: false,
  isSmallMediumEnterprise: false,
  isMidsizeEnterprise: false,
  isListedSmallShareholder: false,
  isVentureCompany: false,
  isKOTCTrading: false,
  acquisitionDate: "2020-01-01",
  transferDate: "2026-06-01",
  shareCount: 1000,
  totalIssuedShares: 1_000_000,
  acquisitionCause: "purchase",
  transferPriceMode: "actual",
  transferActualInputMode: "per_share",
  perShareTransferPrice: 1_000_000,
  acquisitionMode: "actual",
  perShareAcquisitionPrice: 100_000,
  acquiredBeforeListing: false,
  tradingHaltAtTransfer: false,
  bookLost: false,
  expenseMode: "actual",
  filingType: "preliminary",
  filingDate: "2026-08-31",
  isElectronicFiling: false,
  filingViolation: "none",
  isFraudulent: false,
  isInternationalTransaction: false,
  realEstateGroupBasicDeductionUsed: 0,
};
const RP_Y = { rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 };

/** API 본문 → Zod(⑫) → coerceDates → ⑭ 매핑 — route와 같은 5단 파이프라인 */
function viaPipeline(body: Record<string, unknown>): { ok: boolean; engineInput?: StockTransferInput } {
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(body);
  if (!parsed.success) return { ok: false };
  const coerced = coerceDates(parsed.data as Record<string, unknown>, [...STOCK_DATE_FIELDS]);
  return { ok: true, engineInput: buildEngineInput(coerced) };
}
function engineThrows(input: StockTransferInput): boolean {
  try {
    calculateStockTransferTax(input);
    return false;
  } catch (e) {
    expect(e).toBeInstanceOf(TaxCalculationError);
    return true;
  }
}

describe("⑫⑭ 10키 전수 — Zod strip·⑭ 누락 가드", () => {
  const SAMPLE: Record<(typeof RELATED_PARTY_PRICE_BODY_KEYS)[number], unknown> = {
    rpSaleCounterparty: "related_person",
    rpSaleMarketValue: 500_000_000,
    rpSaleJustifiableReason: "none",
    rpSaleCorpDisposition: "no",
    rpAcqCounterparty: "related_corp",
    rpAcqMarketValue: 500_000_000,
    rpAcqJustifiableReason: "exists",
    rpAcqGiftTaxed: "unknown",
    rpAcqCorpDisposition: "yes",
    rpAcqCorpDispositionAmount: 7,
  };
  it("⑭ buildEngineInput — 키마다 값이 엔진 입력에 도달한다", () => {
    expect(Object.keys(SAMPLE).sort()).toEqual([...RELATED_PARTY_PRICE_BODY_KEYS].sort());
    const mapped = buildEngineInput(SAMPLE as Record<string, unknown>) as unknown as Record<string, unknown>;
    for (const k of RELATED_PARTY_PRICE_BODY_KEYS) expect(mapped[k], k).toBe(SAMPLE[k]);
  });
  it("⑫ Zod — 키마다 파싱 결과에 남는다(strip 되지 않는다)", () => {
    const parsed = stockTransferInputSchema.safeParse({ ...BODY, ...SAMPLE });
    expect(parsed.success).toBe(true);
    const data = (parsed as { data: Record<string, unknown> }).data;
    for (const k of RELATED_PARTY_PRICE_BODY_KEYS) expect(data[k], k).toBe(SAMPLE[k]);
  });
  it("5단 파이프라인 — 본문 → Zod → coerceDates → ⑭ → 엔진: Y 양도가액 6.5억·증여재산가액 3.5억", () => {
    const p = viaPipeline({ ...BODY, ...RP_Y });
    expect(p.ok).toBe(true);
    const r = calculateStockTransferTax(p.engineInput!);
    expect(r.transferPrice).toBe(650_000_000);
    expect(r.relatedPartyPriceAdjustment?.sale?.giftAmount).toBe(350_000_000);
  });
});

describe("⑫ refine ≡ 엔진 훅 — 같은 평가 함수라 통과·차단이 갈리지 않는다", () => {
  const GRID: { name: string; body: Record<string, unknown> }[] = [
    { name: "Y 양도 허용", body: { ...BODY, ...RP_Y } },
    { name: "시가 미입력", body: { ...BODY, rpSaleCounterparty: "related_person" } },
    { name: "연혁 전 양도(2016-12-31)", body: { ...BODY, ...RP_Y, transferDate: "2016-12-31", acquisitionDate: "2010-01-01" } },
    { name: "상장 장내", body: { ...BODY, ...RP_Y, marketType: "kospi", isMajorShareholder: true, selfShareRatio: 0.05, selfMarketCap: 2e10 } },
    { name: "교환 양도", body: { ...BODY, ...RP_Y, transferPriceMode: "exchange", perShareTransferPrice: undefined, exchangePropertyValue: 1, exchangeDebtRelief: 0, exchangeCash: 0 } },
    {
      name: "취득측 환산 모드",
      body: { ...BODY, rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes", acquisitionMode: "estimated", expenseMode: "estimated" },
    },
    { name: "취득측 상속", body: { ...BODY, rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes", acquisitionCause: "inheritance", decedentAcquisitionDate: "2015-01-01" } },
  ];
  for (const { name, body } of GRID) {
    it(name, () => {
      const p = viaPipeline(body);
      // ⑫가 통과시킨 입력만 엔진에 닿는다 — 그 입력은 엔진도 던지지 않는다. ⑫가 막은 입력은 엔진에 날짜만 바꿔 직접 넣어도 던진다.
      if (p.ok) {
        expect(engineThrows(p.engineInput!)).toBe(false);
      } else {
        const direct = coerceDates({ ...body }, [...STOCK_DATE_FIELDS]) as unknown as StockTransferInput;
        expect(engineThrows(direct)).toBe(true);
      }
    });
  }
});

describe("엔진 직접 호출 — 범위 밖은 조용히 조정하지 않는다", () => {
  it("lot 입력 + 조정 입력 → TaxCalculationError(분할·다건)", () => {
    const input = {
      ...(coerceDates({ ...BODY, ...RP_Y }, [...STOCK_DATE_FIELDS]) as unknown as StockTransferInput),
      acquisitionLots: [{ id: "a", acquisitionDate: new Date("2020-01-01"), shareCount: 1000, perShareAcquisitionPrice: 100_000, acquisitionCause: "purchase" }],
      transferLots: [{ id: "t", transferDate: new Date("2026-06-01"), shareCount: 1000, perShareTransferPrice: 1_000_000 }],
      costAllocationMethod: "fifo",
    } as unknown as StockTransferInput;
    expect(() => calculateStockTransferTax(input)).toThrow(/lot/);
  });
  it("상대방 미지정(undefined)·none은 조정 입력이 없는 것과 같다 — 결과가 완전히 같다", () => {
    const plain = calculateStockTransferTax(coerceDates({ ...BODY }, [...STOCK_DATE_FIELDS]) as unknown as StockTransferInput);
    const none = calculateStockTransferTax(
      coerceDates({ ...BODY, rpSaleCounterparty: "none", rpAcqCounterparty: "none", rpSaleMarketValue: 1 }, [...STOCK_DATE_FIELDS]) as unknown as StockTransferInput,
    );
    expect(none).toEqual(plain);
    expect(plain.relatedPartyPriceAdjustment).toBeUndefined();
  });
  it("양쪽 동시 — Y 양도 + C 취득: 양도가액 6.5억 · 취득가액 3.5억", () => {
    const input = coerceDates(
      { ...BODY, ...RP_Y, rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" },
      [...STOCK_DATE_FIELDS],
    ) as unknown as StockTransferInput;
    const r = calculateStockTransferTax(input);
    expect(r.transferPrice).toBe(650_000_000);
    expect(r.acquisitionPrice).toBe(350_000_000);
    expect(r.transferIncome).toBe(300_000_000);
    expect(r.relatedPartyPriceAdjustment?.sale?.status).toBe("applied");
    expect(r.relatedPartyPriceAdjustment?.purchase?.status).toBe("applied");
  });
  it("이월과세(carryover_gift) + 취득측 조정 → 시나리오 B가 취득원인을 되돌려도 던진다(게이트 미통과·통과 불문)", () => {
    const input = coerceDates(
      {
        ...BODY,
        acquisitionCause: "carryover_gift",
        rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes",
        rpAcqMarketValue: 500_000_000,
        rpAcqGiftTaxed: "yes",
      },
      [...STOCK_DATE_FIELDS],
    ) as unknown as StockTransferInput;
    expect(() => calculateStockTransferTax(input)).toThrow(/취득/);
  });
  it("이월과세 + 상대방 none → 조정 입력이 없는 것과 같다(회귀 없음)", () => {
    const base = { ...BODY, acquisitionCause: "carryover_gift" };
    const plain = calculateStockTransferTax(coerceDates(base, [...STOCK_DATE_FIELDS]) as unknown as StockTransferInput);
    const none = calculateStockTransferTax(
      coerceDates({ ...base, rpAcqCounterparty: "none" }, [...STOCK_DATE_FIELDS]) as unknown as StockTransferInput,
    );
    expect(none).toEqual(plain);
  });
});
