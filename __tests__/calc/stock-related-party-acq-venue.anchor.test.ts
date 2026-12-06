/**
 * anchor: 주식 특수관계인 가격 조정 — 상장주식 «취득 거래 장소»(`rpAcqVenue`) 5단 파이프라인 (사용자 결정 2026-12-02)
 *
 * 법령: 상속세 및 증여세법 시행령 §26①2호(MST 290845 실독) — 증권시장에서 거래된 상장주식(시간외시장 제외)·다자간매매체결회사 일부는 §35 대상이 아니다.
 * 결함(전): 취득측도 «양도 거래 장소»(`isOnMarketTransaction`)로 판정 → 코스피 주식을 장외 취득하고 장내 양도하면 과잉 400, 장외 양도 + 정규장 취득이면 반대로 통과.
 * 교재 문제 03 C — 조부 저가양수(대가 1억 · 시가 5억 · 증여세 과세) → 취득가액 3.5억(= 1억 + 증여재산가액 2.5억).
 *
 * A ①②③ 필드 · B ④ 전송 조건 · C ⑧ validate · D ⑫ Zod · E 5단 파이프라인 → 엔진 3.5억 · F ⑧↔⑫ 격자(양도 장소 × 취득 장소 × 시장)
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import { STOCK_RELATED_PARTY_DEFAULTS } from "@/lib/stores/calc-wizard-stock-related-party";
import { stockTransferInputSchema as baseSchema, addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import { STOCK_RELATED_PARTY_STRUCTURE_MESSAGES } from "@/lib/calc/stock-related-party-price-scope";
import { evaluateStockRelatedPartyForm } from "@/lib/calc/stock-related-party-price-form";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";

const schema = addStockRefines(baseSchema);
/** ⑫ 통과 본문 → coerceDates → ⑭ — route와 같은 파이프라인 */
const toEngineInput = (data: unknown) => buildEngineInput(coerceDates(data as Record<string, unknown>, [...STOCK_DATE_FIELDS]));

/** 코스피 대주주 · 양도 2026-06-01 · 취득 2020-01-01 — 취득 1억(대가) · 양도 8억 */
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
    transferTotalPrice: "800000000",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: "100000000",
    filingType: "preliminary",
    filingDate: "2026-08-31",
    ...o,
  };
}
/** 교재 C — 조부 저가양수 */
const C: Partial<StockTransferFormData> = { acqRelatedKind: "related_person", acqWholeSold: "yes", acqMarketValue: "500000000", acqGiftTaxed: "yes" };

const rpFields = (errs: { field: string; severity: string }[]) =>
  [...new Set(errs.filter((e) => e.severity === "error" && e.field.startsWith("rp")).map((e) => e.field))].sort();
function zodPaths(f: StockTransferFormData): string[] {
  const parsed = schema.safeParse(buildStockTransferApiBody(f));
  if (parsed.success) return [];
  return [...new Set(parsed.error.issues.map((i) => String(i.path[0])).filter((p) => p.startsWith("rp")))].sort();
}

describe("A. ①②③ — 취득 거래 장소 필드", () => {
  it("A-1 ② initial은 미선택(빈 문자열) — 자동으로 정규장·장외를 채우지 않는다", () => {
    expect(STOCK_RELATED_PARTY_DEFAULTS.acqTradeVenue).toBe("");
    expect(createInitialStockFormData().acqTradeVenue).toBe("");
  });
  it("A-2 ③ normalize — 구 저장본(필드 없음)·변조 값은 빈 값, 4택 값은 보존", () => {
    expect(normalizeStockFormData({}).acqTradeVenue).toBe("");
    expect(normalizeStockFormData({ acqTradeVenue: "kospi_main" }).acqTradeVenue).toBe("");
    for (const v of ["regular", "after_hours", "ats", "otc"] as const) expect(normalizeStockFormData({ acqTradeVenue: v }).acqTradeVenue).toBe(v);
  });
});

describe("B. ④ body — 장소는 «상장 3시장 + 취득 상대방을 고른 경우»에만 싣는다", () => {
  it("B-1 상장 + 취득 상대방 + 장소 선택 → rpAcqVenue 전송(양도 장소와 무관)", () => {
    expect(buildStockTransferApiBody(form({ ...C, acqTradeVenue: "otc", isOnMarketTransaction: true })).rpAcqVenue).toBe("otc");
    expect(buildStockTransferApiBody(form({ ...C, acqTradeVenue: "after_hours", isOnMarketTransaction: false })).rpAcqVenue).toBe("after_hours");
  });
  it("B-2 장소 미선택(빈 문자열)은 싣지 않는다 — 자동 채움 없음(⑧·⑫가 막는다)", () => {
    expect(buildStockTransferApiBody(form({ ...C, acqTradeVenue: "" })).rpAcqVenue).toBeUndefined();
  });
  it("B-3 비상장·기타자산·상대방 «해당 없음»이면 남은 장소 값은 싣지 않는다(inert)", () => {
    expect(buildStockTransferApiBody(form({ ...C, marketType: "unlisted", acqTradeVenue: "regular" })).rpAcqVenue).toBeUndefined();
    expect(buildStockTransferApiBody(form({ ...C, marketType: "other_asset", acqTradeVenue: "regular" })).rpAcqVenue).toBeUndefined();
    expect(buildStockTransferApiBody(form({ acqRelatedKind: "none", acqTradeVenue: "regular" })).rpAcqVenue).toBeUndefined();
  });
  it("B-4 구 저장본(acqTradeVenue undefined)도 «미선택»으로 읽는다(3중 패턴)", () => {
    const legacy = { ...form(C), acqTradeVenue: undefined } as unknown as StockTransferFormData;
    expect(buildStockTransferApiBody(legacy).rpAcqVenue).toBeUndefined();
  });
});

describe("C. ⑧ validate — 상장 취득 장소", () => {
  it("C-1 미선택 → rpAcqVenue 필수(상장 + 취득 상대방)", () => {
    const errs = validateStep2(form({ ...C, acqTradeVenue: "" }));
    expect(rpFields(errs)).toEqual(["rpAcqVenue"]);
    expect(errs.find((e) => e.field === "rpAcqVenue")?.message).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.acq_venue_required);
  });
  it("C-2 정규장·다자간매매체결회사 → 막는다(고칠 수 있는 칸 rpAcqVenue를 가리킨다)", () => {
    expect(validateStep2(form({ ...C, acqTradeVenue: "regular" })).find((e) => e.field === "rpAcqVenue")?.message).toBe(
      STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.acq_listed_regular,
    );
    expect(validateStep2(form({ ...C, acquisitionDate: "2026-03-02", acqTradeVenue: "ats" })).find((e) => e.field === "rpAcqVenue")?.message).toBe(
      STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.acq_listed_ats,
    );
  });
  it("C-2b 다자간매매체결회사 — 나목 시행일(2026.2.27.) 경계: 전날 취득은 통과, 당일은 차단(⑧)", () => {
    const at = (d: string) => rpFields(validateStep2(form({ ...C, acquisitionDate: d, acqTradeVenue: "ats" })));
    expect(at("2026-02-26")).toEqual([]);
    expect(at("2026-02-27")).toEqual(["rpAcqVenue"]);
    expect(at("2026-03-02")).toEqual(["rpAcqVenue"]);
  });
  it("C-3 시간외시장·장외 → 통과 — 양도가 장내여도 장외여도 같다(양도 장소와 독립)", () => {
    for (const sale of [true, false])
      for (const v of ["after_hours", "otc"] as const) expect(rpFields(validateStep2(form({ ...C, acqTradeVenue: v, isOnMarketTransaction: sale })))).toEqual([]);
  });
  it("C-4 비상장은 장소를 묻지 않는다 — 장소 오류 없음", () => {
    expect(rpFields(validateStep2(form({ ...C, marketType: "unlisted", acqTradeVenue: "" })))).toEqual([]);
    expect(rpFields(validateStep2(form({ ...C, marketType: "other_asset", acqTradeVenue: "" })))).toEqual([]);
  });
  it("C-5 취득원인이 매매가 아니면 장소보다 먼저 구조 차단(숨은 칸 오류 금지) — 장소 오류는 나오지 않는다", () => {
    const errs = validateStep2(form({ ...C, acquisitionCause: "gift", acqTradeVenue: "" }));
    expect(rpFields(errs)).toEqual(["rpAcqCounterparty"]);
    expect(errs.find((e) => e.field === "rpAcqCounterparty")?.message).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.acq_cause);
  });
  it("C-6 양도측은 양도 거래 장소로 — 장내 양도 + 특수관계인(개인) 양도 상대방은 ⑧이 막는다(rpSaleCounterparty) · 장외 양도는 통과", () => {
    const f = form({ transferRelatedKind: "related_person", transferMarketValue: "500000000", isOnMarketTransaction: true });
    expect(rpFields(validateStep2(f))).toEqual(["rpSaleCounterparty"]);
    expect(rpFields(validateStep2({ ...f, isOnMarketTransaction: false }))).toEqual([]);
  });
  it("C-7 evaluateStockRelatedPartyForm — 정규장 선택 시 장소 issue만(취득측 시가 등 숨은 칸 오류 없음)", () => {
    const issues = evaluateStockRelatedPartyForm(form({ ...C, acqMarketValue: "", acqGiftTaxed: "", acqTradeVenue: "regular" })).evaluation?.issues ?? [];
    expect(issues.map((i) => i.path)).toEqual(["rpAcqVenue"]);
  });
});

describe("D·E. ⑫ Zod + 5단 파이프라인 → 엔진 취득가액", () => {
  const run = (f: StockTransferFormData) => {
    const parsed = schema.safeParse(buildStockTransferApiBody(f));
    if (!parsed.success) return { ok: false as const, paths: zodPaths(f) };
    return { ok: true as const, result: calculateStockTransferTax(toEngineInput(parsed.data)) };
  };

  it("E-1 anchor — 상장 장외 취득 + 장내 양도 → 취득가액 350,000,000(교재 C) · 양도 장내 값이어도 취득측 조정 적용", () => {
    const r = run(form({ ...C, acqTradeVenue: "otc", isOnMarketTransaction: true }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.acquisitionPrice).toBe(350_000_000);
    expect(r.result.relatedPartyPriceAdjustment?.purchase).toMatchObject({ applied: true, contractPrice: 100_000_000, giftAmount: 250_000_000 });
    expect(r.result.relatedPartyPriceAdjustment?.acqVenue).toBe("otc");
  });
  it("E-2 시간외시장 취득 → 350,000,000 · echo에 장소", () => {
    const r = run(form({ ...C, acqTradeVenue: "after_hours" }));
    expect(r.ok && r.result.acquisitionPrice).toBe(350_000_000);
    expect(r.ok && r.result.relatedPartyPriceAdjustment?.acqVenue).toBe("after_hours");
  });
  it("E-3 정규장 취득 → ⑫ 400(rpAcqVenue) — 양도가 장외여도 막힌다(반대 방향의 과소 차단 제거)", () => {
    expect(run(form({ ...C, acqTradeVenue: "regular", isOnMarketTransaction: false }))).toEqual({ ok: false, paths: ["rpAcqVenue"] });
  });
  it("E-4 장소 미선택·다자간매매체결회사 → ⑫ 400(rpAcqVenue)", () => {
    expect(run(form({ ...C, acqTradeVenue: "" }))).toEqual({ ok: false, paths: ["rpAcqVenue"] });
    expect(run(form({ ...C, acquisitionDate: "2026-03-02", acqTradeVenue: "ats" }))).toEqual({ ok: false, paths: ["rpAcqVenue"] });
  });
  it("E-4b 다자간매매체결회사 + 2026.2.27. 전 취득 → ⑫ 통과 · 350,000,000 · echo ats (나목 신설 전은 장외와 같다)", () => {
    const r = run(form({ ...C, acquisitionDate: "2026-02-26", acqTradeVenue: "ats" }));
    expect(r.ok && r.result.acquisitionPrice).toBe(350_000_000);
    expect(r.ok && r.result.relatedPartyPriceAdjustment?.acqVenue).toBe("ats");
    // 같은 입력을 장외로 바꾼 값과 취득가액이 같다
    const o = run(form({ ...C, acquisitionDate: "2026-02-26", acqTradeVenue: "otc" }));
    expect(o.ok && o.result.acquisitionPrice).toBe(350_000_000);
  });
  it("E-5 비상장 — 질문 없음: 장소 없이 통과, 취득가액 350,000,000, echo에 장소 없음", () => {
    const r = run(form({ ...C, marketType: "unlisted", isMajorShareholder: false, selfShareRatio: "0.1", selfMarketCap: "100000000", acqTradeVenue: "" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.acquisitionPrice).toBe(350_000_000);
    expect(r.result.relatedPartyPriceAdjustment?.acqVenue).toBeUndefined();
  });
  it("E-6 엔진 직접 호출도 같다 — 정규장·미선택은 throw, 장외는 통과(⑫와 같은 평가 함수)", () => {
    const p = schema.safeParse(buildStockTransferApiBody(form({ ...C, acqTradeVenue: "otc" })));
    expect(p.success).toBe(true);
    if (!p.success) return;
    const base = toEngineInput(p.data);
    expect(() => calculateStockTransferTax({ ...base, rpAcqVenue: "regular" })).toThrow();
    expect(() => calculateStockTransferTax({ ...base, rpAcqVenue: undefined })).toThrow();
    expect(() => calculateStockTransferTax({ ...base, rpAcqVenue: "after_hours" })).not.toThrow();
  });
});

describe("⑫⑭ 키 전수 — rpAcqVenue가 Zod에서 지워지지 않고 엔진 입력에 도달한다", () => {
  it("G-1 ⑫ Zod 파싱 결과에 남고 ⑭ 매핑이 엔진 입력으로 옮긴다 · 모르는 값은 400", () => {
    const body = { ...buildStockTransferApiBody(form({ ...C, acqTradeVenue: "otc" })) };
    const parsed = schema.safeParse(body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect((parsed.data as Record<string, unknown>).rpAcqVenue).toBe("otc");
    expect((toEngineInput(parsed.data) as unknown as Record<string, unknown>).rpAcqVenue).toBe("otc");
    expect(schema.safeParse({ ...body, rpAcqVenue: "main_market" }).success).toBe(false);
  });
});

describe("F. ⑧↔⑫ 격자 — 시장 × 양도 장소 × 취득 장소 × 취득 상대방 × 취득 변형", () => {
  const markets = ["kospi", "kosdaq", "konex", "unlisted", "other_asset"] as const;
  const venues = ["", "regular", "after_hours", "ats", "otc"] as const;
  const kinds = ["none", "related_corp", "related_person", "unrelated", "unrelated_corp"] as const;
  const acqVars: Partial<StockTransferFormData>[] = [
    { acqMarketValue: "" },
    { acqMarketValue: "500000000", acqJustifiableReason: "none", acqGiftTaxed: "yes", acqCorpDisposition: "yes", acqCorpDispositionAmount: "1000" },
    { acqMarketValue: "500000000", acqJustifiableReason: "", acqGiftTaxed: "", acqCorpDisposition: "" },
    { acquisitionCause: "gift" },
    { acqMarketValue: "500000000", acqJustifiableReason: "none", acqGiftTaxed: "yes", acquisitionDate: "2026-03-02" }, // 나목 시행 후 취득 — ats 차단
  ];
  it("F-1 격자 전수 — ⑧ rp 칸 집합 = ⑫ rp 경로 집합", () => {
    let n = 0;
    const mismatches: string[] = [];
    let blockedVenue = 0;
    let passedVenue = 0;
    for (const m of markets)
      for (const sale of [true, false])
        for (const v of venues)
          for (const ak of kinds)
            for (const av of acqVars) {
              const f = form({ ...av, marketType: m, isOnMarketTransaction: sale, acqTradeVenue: v, acqRelatedKind: ak });
              const v8 = rpFields(validateStep2(f));
              const vZ = zodPaths(f);
              n++;
              if (v8.includes("rpAcqVenue")) blockedVenue++;
              if (ak !== "none" && (m === "kospi" || m === "kosdaq" || m === "konex") && (v === "after_hours" || v === "otc") && !av.acquisitionCause && !v8.includes("rpAcqVenue")) passedVenue++;
              if (JSON.stringify(v8) !== JSON.stringify(vZ)) mismatches.push(`${m}/${sale}/${v}/${ak}/${JSON.stringify(av)} ⑧=${v8} ⑫=${vZ}`);
            }
    expect(n).toBe(5 * 2 * 5 * 5 * 5);
    expect(mismatches.slice(0, 5)).toEqual([]);
    expect(blockedVenue).toBeGreaterThan(0); // 공허한 일치 방지 — 장소 오류가 실제로 나는 칸과 통과하는 칸이 모두 있다
    expect(passedVenue).toBeGreaterThan(0);
  }, 60_000);
});

/**
 * H. 특수관계법인(related_corp) 취득 — 상장 정규장 취득도 허용 (사용자 결정 2026-12-02 「허용」)
 *
 * 법령(KoreanLaw MCP 실독 2026-12-02): 소득세법 시행령 §163⑩2호(MST 290841) — 「법 제94조제1항 각 호의 자산을 「법인세법」 제2조제12호에 따른 특수관계인…으로부터 취득한 경우로서
 * 같은 법 제67조에 따라 거주자의 상여ㆍ배당 등으로 처분된 금액이 있으면 그 …금액을 취득가액에 더한다」 — 상증법 §35를 거치지 않는다.
 * 상증령 §26①2호(MST 290845)는 「법 제35조제1항에서 …재산」의 범위(§35 전용). 법인세법 시행령 §88(MST 290843)에는 증권시장 거래를 뺀다는 규정이 없다(④는 주권상장법인 주식에 3억원·5% 요건을 적용하지 않는다는 뜻).
 * 가산액은 소득처분 사실 입력이라 정규장/장외 구분이 계산에 쓰이지 않는다.
 */
describe("H. 특수관계법인 취득 — 장소를 묻지 않고 정규장도 허용", () => {
  /** 특수관계법인 + 소득처분 있음 2천만 — 시가는 선택 입력(비움) */
  const CORP: Partial<StockTransferFormData> = { acqRelatedKind: "related_corp", acqCorpDisposition: "yes", acqCorpDispositionAmount: "20000000" };
  const run = (f: StockTransferFormData) => {
    const parsed = schema.safeParse(buildStockTransferApiBody(f));
    if (!parsed.success) return { ok: false as const, paths: zodPaths(f) };
    return { ok: true as const, result: calculateStockTransferTax(toEngineInput(parsed.data)) };
  };

  it("H-1 ④ — 특수관계법인이면 남은 장소 값(정규장)이 있어도 rpAcqVenue를 싣지 않는다 · 다른 상대방은 그대로 싣는다", () => {
    const corp = buildStockTransferApiBody(form({ ...CORP, acqTradeVenue: "regular" }));
    expect(corp.rpAcqVenue).toBeUndefined();
    expect(corp.rpAcqCounterparty).toBe("related_corp");
    expect(corp.rpAcqCorpDispositionAmount).toBe(20_000_000);
    for (const k of ["related_person", "unrelated", "unrelated_corp"] as const)
      expect(buildStockTransferApiBody(form({ ...C, acqRelatedKind: k, acqTradeVenue: "otc" })).rpAcqVenue).toBe("otc");
  });
  it("H-2 ⑧ — 상장 정규장·장소 미선택 + 특수관계법인 → 통과 / 같은 조건 개인·비특수 개인·비특수 법인 → 장소 칸 차단(불변)", () => {
    for (const v of ["", "regular", "ats", "otc"] as const) expect(rpFields(validateStep2(form({ ...CORP, acqTradeVenue: v })))).toEqual([]);
    for (const k of ["related_person", "unrelated", "unrelated_corp"] as const)
      expect(rpFields(validateStep2(form({ ...C, acqRelatedKind: k, acqTradeVenue: "regular", acqJustifiableReason: "none" })))).toEqual(["rpAcqVenue"]);
  });
  it("H-3 anchor — 상장 정규장 취득 + 특수관계법인 + 소득처분 2천만 → 취득가액 = 대가 1억 + 2천만 = 120,000,000 (⑧ 통과 · ⑫ 통과 · 엔진)", () => {
    const f = form({ ...CORP, acqTradeVenue: "regular" });
    expect(rpFields(validateStep2(f))).toEqual([]);
    const r = run(f);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.acquisitionPrice).toBe(120_000_000);
    expect(r.result.relatedPartyPriceAdjustment?.purchase).toMatchObject({ applied: true, basis: "163_10_2", contractPrice: 100_000_000, disposalAdjustment: 20_000_000 });
    expect(r.result.relatedPartyPriceAdjustment?.acqVenue).toBeUndefined(); // 장소 줄은 영 §163⑩1호(§35)에만
    // 장소 미선택·장외와 같은 값 — 정규장/장외 구분이 계산에 무관하다
    for (const v of ["", "otc", "after_hours"] as const) {
      const o = run(form({ ...CORP, acqTradeVenue: v }));
      expect(o.ok && o.result.acquisitionPrice).toBe(120_000_000);
    }
  });
  it("H-4 같은 조건 개인 특수관계(조부 저가양수) + 정규장 → 여전히 ⑫ 400(rpAcqVenue)", () => {
    expect(run(form({ ...C, acqTradeVenue: "regular" }))).toEqual({ ok: false, paths: ["rpAcqVenue"] });
  });
  it("H-5 직접 API — 본문에 rpAcqVenue regular가 와도 특수관계법인이면 ⑫ 통과·엔진 무시(숨은 stale 값) · echo에 장소 없음", () => {
    for (const venue of ["regular", "otc"] as const) {
      const parsed = schema.safeParse({ ...buildStockTransferApiBody(form(CORP)), rpAcqVenue: venue });
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;
      const res = calculateStockTransferTax(toEngineInput(parsed.data));
      expect(res.acquisitionPrice).toBe(120_000_000);
      expect(res.relatedPartyPriceAdjustment?.acqVenue).toBeUndefined(); // 장외 값이 남아 있어도 echo에 싣지 않는다
    }
    // 엔진 직접 호출도 같다 — 같은 정규장 입력에서 상대방만 개인으로 바꾸면 throw
    const parsed = schema.safeParse({ ...buildStockTransferApiBody(form(CORP)), rpAcqVenue: "regular" });
    if (!parsed.success) return;
    expect(() => calculateStockTransferTax({ ...toEngineInput(parsed.data), rpAcqCounterparty: "related_person" })).toThrow();
  });
  it("H-6 소득처분 없음·모름 — 정규장이어도 장소 오류는 없고 조정만 안 된다(없음 → 대가 그대로, 모름 → 확인 필요)", () => {
    const none = run(form({ acqRelatedKind: "related_corp", acqCorpDisposition: "no", acqTradeVenue: "regular" }));
    expect(none.ok && none.result.acquisitionPrice).toBe(100_000_000);
    const unknown = run(form({ acqRelatedKind: "related_corp", acqCorpDisposition: "unknown", acqTradeVenue: "regular" }));
    expect(unknown.ok && unknown.result.acquisitionPrice).toBe(100_000_000);
  });
  it("H-7 양도측 정규장(양도 장내) 차단은 상대방이 특수관계법인이 아닐 때 불변 — 개인 상대방은 ⑧ 차단 + 직접 API ⑫ 400(rpSaleCounterparty)", () => {
    const f = form({ transferRelatedKind: "related_person", transferMarketValue: "600000000", isOnMarketTransaction: true });
    expect(rpFields(validateStep2(f))).toEqual(["rpSaleCounterparty"]);
    const parsed = schema.safeParse({ ...buildStockTransferApiBody(f), rpSaleCounterparty: "related_person", rpSaleMarketValue: 600_000_000 });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues.some((i) => i.path[0] === "rpSaleCounterparty")).toBe(true);
  });
  it("H-8 ⑧↔⑫ 격자 — 시장 5 × 양도 장소 2 × 장소 5 × 취득 변형(소득처분 있음·없음·모름·미선택) — 특수관계법인은 장소 오류가 한 번도 나오지 않고 ⑧ = ⑫", () => {
    const corpVars: Partial<StockTransferFormData>[] = [
      { acqCorpDisposition: "yes", acqCorpDispositionAmount: "20000000" },
      { acqCorpDisposition: "yes", acqCorpDispositionAmount: "" },
      { acqCorpDisposition: "no" },
      { acqCorpDisposition: "unknown" },
      { acqCorpDisposition: "" },
      { acqCorpDisposition: "yes", acqCorpDispositionAmount: "20000000", acquisitionDate: "2026-03-02" },
    ];
    let n = 0;
    const mismatches: string[] = [];
    for (const m of ["kospi", "kosdaq", "konex", "unlisted", "other_asset"] as const)
      for (const sale of [true, false])
        for (const v of ["", "regular", "after_hours", "ats", "otc"] as const)
          for (const cv of corpVars) {
            const f = form({ ...cv, marketType: m, isOnMarketTransaction: sale, acqTradeVenue: v, acqRelatedKind: "related_corp" });
            const v8 = rpFields(validateStep2(f));
            const vZ = zodPaths(f);
            n++;
            if (v8.includes("rpAcqVenue") || vZ.includes("rpAcqVenue")) mismatches.push(`장소 오류 ${m}/${v}`);
            if (JSON.stringify(v8) !== JSON.stringify(vZ)) mismatches.push(`${m}/${sale}/${v}/${JSON.stringify(cv)} ⑧=${v8} ⑫=${vZ}`);
          }
    expect(n).toBe(5 * 2 * 5 * 6);
    expect(mismatches.slice(0, 5)).toEqual([]);
  }, 60_000);
});
