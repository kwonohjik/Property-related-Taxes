/**
 * anchor: 주식 특수관계인 가격 조정 — 양도측 특수관계법인(소득세법 §96③1호)은 상장 정규장 양도여도 허용 (사용자 결정 2026-12-02 「풀기」)
 *
 * 법령(KoreanLaw MCP 본문 실독 2026-12-02):
 * - 소득세법 §96③1호(시행 2026.1.1., MST 280405) — 특수관계법인에 양도한 경우로서 법인세법 §67에 따라 상여·배당 등으로 처분된 금액이 있으면 같은 법 §52에 따른 시가를 양도가액으로 본다. 상증법 §35를 거치지 않는다.
 * - 상증령 §26①2호(MST 290845)는 「법 제35조제1항에서 …재산」의 범위 — §35 전용이라 1호의 근거가 될 수 없다(2호 가목 상대방만 차단).
 * - 법인세법 시행령 §89①(MST 290843) — 불특정다수 거래가격 우선, 주권상장법인 주식을 증권시장 외·대량매매로 거래하면 거래소 최종시세가액(경영권 이전 시 20% 가산). 1호를 배제하는 문언이 없다.
 *
 * anchor — 교재 X: 대가 5억 · 시가 3억 · 소득처분 있음 → 양도가액 3억. 같은 조건 개인 특수관계(교재 Y)는 400 유지.
 * A ④ 전송 · B ⑧ validate · C ⑫ Zod + 엔진 · D ⑧↔⑫↔엔진 격자(시장 5 × 양도 장소 2 × 상대방 5 × 변형 6)
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { stockTransferInputSchema as baseSchema, addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import { STOCK_RELATED_PARTY_STRUCTURE_MESSAGES } from "@/lib/calc/stock-related-party-price-scope";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";

const schema = addStockRefines(baseSchema);
const toEngineInput = (data: unknown) => buildEngineInput(coerceDates(data as Record<string, unknown>, [...STOCK_DATE_FIELDS]));

/** 코스피 대주주 · 장내 양도(기본) · 양도 2026-06-01 · 취득 2020-01-01 — 양도 대가 5억 · 취득 1억 */
function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "예제법인",
    marketType: "kospi",
    isMajorShareholder: true,
    selfShareRatio: "5",
    selfMarketCap: "20000000000",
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
    isOnMarketTransaction: true,
    filingType: "preliminary",
    filingDate: "2026-08-31",
    ...o,
  };
}
/** 교재 X — 특수관계법인 · 시가 3억 · 소득처분 있음 */
const X: Partial<StockTransferFormData> = { transferRelatedKind: "related_corp", transferMarketValue: "300000000", transferCorpDisposition: "yes" };
/** 교재 Y — 특수관계인(개인) 시가 5억 */
const Y: Partial<StockTransferFormData> = { transferTotalPrice: "1000000000", transferRelatedKind: "related_person", transferMarketValue: "500000000" };

const rpFields = (errs: { field: string; severity: string }[]) =>
  [...new Set(errs.filter((e) => e.severity === "error" && e.field.startsWith("rp")).map((e) => e.field))].sort();
function zodPaths(f: StockTransferFormData): string[] {
  const parsed = schema.safeParse(buildStockTransferApiBody(f));
  if (parsed.success) return [];
  return [...new Set(parsed.error.issues.map((i) => String(i.path[0])).filter((p) => p.startsWith("rp")))].sort();
}
const run = (f: StockTransferFormData) => {
  const parsed = schema.safeParse(buildStockTransferApiBody(f));
  if (!parsed.success) return { ok: false as const, paths: zodPaths(f) };
  return { ok: true as const, result: calculateStockTransferTax(toEngineInput(parsed.data)) };
};

describe("A. ④ body — 장내 양도에서도 양도 상대방을 싣는다", () => {
  it("A-1 상장 장내 + 특수관계법인 → rpSaleCounterparty·시가·소득처분 전송", () => {
    const b = buildStockTransferApiBody(form(X));
    expect(b.rpSaleCounterparty).toBe("related_corp");
    expect(b.rpSaleMarketValue).toBe(300_000_000);
    expect(b.rpSaleCorpDisposition).toBe("yes");
  });
  it("A-2 상대방 «해당 없음» → 아무 키도 싣지 않는다(3중 패턴 |\\| none)", () => {
    const b = buildStockTransferApiBody(form({ transferMarketValue: "300000000", transferCorpDisposition: "yes" }));
    expect(b.rpSaleCounterparty).toBeUndefined();
    expect(b.rpSaleMarketValue).toBeUndefined();
  });
});

describe("B·C. anchor — 상장 정규장 양도 + 특수관계법인 + 소득처분 있음 · 대가 5억/시가 3억 → 양도가액 3억", () => {
  it("B-1 ⑧ 통과 · ⑫ 통과 · 엔진 양도가액 300,000,000(교재 X) · 근거 §96③1호", () => {
    const f = form(X);
    expect(rpFields(validateStep2(f))).toEqual([]);
    const r = run(f);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.transferPrice).toBe(300_000_000);
    expect(r.result.relatedPartyPriceAdjustment?.sale).toMatchObject({ applied: true, basis: "96_3_1", contractPrice: 500_000_000, adjustedPrice: 300_000_000 });
    // 양도 장소는 시가 대체에 쓰이지 않는다 — 장외 양도와 같은 값
    const off = run(form({ ...X, isOnMarketTransaction: false }));
    expect(off.ok && off.result.transferPrice).toBe(300_000_000);
  });
  it("B-2 같은 조건 개인 특수관계(교재 Y) → ⑧ 차단 + ⑫ 400 — 정본 문구(§26①2호 · 특수관계법인 외 상대방) · 장외 양도는 통과", () => {
    const f = form(Y);
    expect(rpFields(validateStep2(f))).toEqual(["rpSaleCounterparty"]);
    expect(run(f)).toEqual({ ok: false, paths: ["rpSaleCounterparty"] });
    const msg = validateStep2(f).find((e) => e.field === "rpSaleCounterparty")?.message;
    expect(msg).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.listed_on_market);
    expect(msg).toContain("상증령 §26①2호");
    expect(msg).toContain("특수관계법인");
    expect(rpFields(validateStep2(form({ ...Y, isOnMarketTransaction: false })))).toEqual([]);
  });
  it("B-3 특수관계 없는 개인·법인도 정규장 양도는 막힌다(불변)", () => {
    for (const kind of ["unrelated", "unrelated_corp"] as const) {
      const f = form({ transferRelatedKind: kind, transferMarketValue: "100000000", transferJustifiableReason: "none", transferCorpDisposition: "no" });
      expect(rpFields(validateStep2(f))).toEqual(["rpSaleCounterparty"]);
      expect(zodPaths(f)).toEqual(["rpSaleCounterparty"]);
    }
  });
  it("B-4 소득처분 없음 → 대가 그대로 · 모름 → 대가 그대로 + 확인 필요 · 미선택 → ⑧·⑫ 모두 처분 칸 차단(자동 채움 없음)", () => {
    const none = run(form({ ...X, transferCorpDisposition: "no" }));
    expect(none.ok && none.result.transferPrice).toBe(500_000_000);
    const unknown = run(form({ ...X, transferCorpDisposition: "unknown" }));
    expect(unknown.ok && unknown.result.transferPrice).toBe(500_000_000);
    const blank = form({ ...X, transferCorpDisposition: "" });
    expect(rpFields(validateStep2(blank))).toEqual(["rpSaleCorpDisposition"]);
    expect(zodPaths(blank)).toEqual(["rpSaleCorpDisposition"]);
  });
  it("B-5 직접 API — 장내 양도 + 개인 특수관계 본문은 ⑫ 400, 엔진 직접 호출도 throw(같은 입력에서 상대방만 법인 → 통과)", () => {
    const corp = schema.safeParse(buildStockTransferApiBody(form(X)));
    expect(corp.success).toBe(true);
    if (!corp.success) return;
    expect(calculateStockTransferTax(toEngineInput(corp.data)).transferPrice).toBe(300_000_000);
    expect(() => calculateStockTransferTax({ ...toEngineInput(corp.data), rpSaleCounterparty: "related_person" })).toThrow();
  });
  it("B-6 취득측은 불변 — 양도 상대방이 특수관계법인이어도 취득 상대방(개인)의 취득 거래 장소 판정은 그대로", () => {
    const f = form({ ...X, acqRelatedKind: "related_person", acqWholeSold: "yes", acqMarketValue: "500000000", acqGiftTaxed: "yes", acqTradeVenue: "regular", transferTotalPrice: "800000000" });
    expect(rpFields(validateStep2(f))).toEqual(["rpAcqVenue"]);
    expect(zodPaths(f)).toEqual(["rpAcqVenue"]);
  });
});

describe("D. ⑧↔⑫↔엔진 격자 — 시장 5 × 양도 장소 2 × 양도 상대방 5 × 변형 6", () => {
  it("D-1 모든 조합에서 ⑧ = ⑫, 엔진 throw 여부 = ⑫ 실패 여부 · 상장 장내는 특수관계법인만 통과", () => {
    const variants: Partial<StockTransferFormData>[] = [
      { transferMarketValue: "300000000", transferCorpDisposition: "yes", transferJustifiableReason: "none" },
      { transferMarketValue: "300000000", transferCorpDisposition: "no", transferJustifiableReason: "exists" },
      { transferMarketValue: "300000000", transferCorpDisposition: "unknown", transferJustifiableReason: "unknown" },
      { transferMarketValue: "", transferCorpDisposition: "yes", transferJustifiableReason: "none" },
      { transferMarketValue: "300000000", transferCorpDisposition: "", transferJustifiableReason: "" },
      { transferMarketValue: "600000000", transferCorpDisposition: "yes", transferJustifiableReason: "none" }, // 시가 > 대가
    ];
    let n = 0;
    let listedPassCorp = 0;
    const mismatches: string[] = [];
    for (const m of ["kospi", "kosdaq", "konex", "unlisted", "other_asset"] as const)
      for (const onMarket of [true, false])
        for (const kind of ["none", "related_corp", "related_person", "unrelated", "unrelated_corp"] as const)
          for (const v of variants) {
            const f = form({ ...v, marketType: m, isOnMarketTransaction: onMarket, transferRelatedKind: kind });
            const v8 = rpFields(validateStep2(f));
            const vZ = zodPaths(f);
            n++;
            if (JSON.stringify(v8) !== JSON.stringify(vZ)) mismatches.push(`${m}/${onMarket}/${kind}/${JSON.stringify(v)} ⑧=${v8} ⑫=${vZ}`);
            // 엔진 직접 호출 — ⑫를 통과한 본문은 엔진도 통과하고, ⑫ 실패 본문은 엔진도 던진다
            const parsed = schema.safeParse(buildStockTransferApiBody(f));
            if (parsed.success) {
              try {
                calculateStockTransferTax(toEngineInput(parsed.data));
              } catch (e) {
                mismatches.push(`엔진 throw ${m}/${onMarket}/${kind}: ${(e as Error).message.slice(0, 60)}`);
              }
            } else {
              const body = buildStockTransferApiBody(f);
              try {
                calculateStockTransferTax(toEngineInput({ ...body, transferDate: body.transferDate }));
                if (vZ.length) mismatches.push(`엔진 미차단 ${m}/${onMarket}/${kind}/${JSON.stringify(v)} ⑫=${vZ}`);
              } catch {
                /* 기대 — 엔진도 막는다 */
              }
            }
            // 상장 장내 양도: 상대방이 개인·비특수면 반드시 막히고(rpSaleCounterparty), 특수관계법인이면 장소 사유로는 막히지 않는다
            const listedOn = ["kospi", "kosdaq", "konex"].includes(m) && onMarket;
            if (listedOn && (kind === "related_person" || kind === "unrelated" || kind === "unrelated_corp") && !v8.includes("rpSaleCounterparty")) mismatches.push(`장내 개인 미차단 ${m}/${kind}`);
            if (listedOn && kind === "related_corp") {
              const msg = validateStep2(f).find((e) => e.field === "rpSaleCounterparty")?.message ?? "";
              if (msg === STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.listed_on_market) mismatches.push(`장내 법인 장소 차단 ${m}`);
              if (v8.length === 0) listedPassCorp++;
            }
          }
    expect(n).toBe(5 * 2 * 5 * 6);
    expect(mismatches.slice(0, 5)).toEqual([]);
    expect(listedPassCorp).toBeGreaterThan(0); // 격자가 «통과» 칸을 실제로 본다(구별력)
  }, 120_000);
});
