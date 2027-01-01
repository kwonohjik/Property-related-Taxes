/**
 * anchor: 주식 양도세 특수관계인 가격 조정 — 폼 ①②③ → ④ body → ⑧ validate ↔ ⑫ Zod 격자 → ⑥ 사이드바 (PR-6)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4 · §5.2 · §7.4
 * 교재 문제 03 — B 비특수(5억/시가 1억·정당한 사유 없음) · C 조부 저가양수(1억/시가 5억) · D 친구 저가양수 · X 특수관계법인 · Y 부친.
 * 🔑 폼 필드에서 출발한다. ⑧(`validateAllSteps`)은 ④ body를 평가하고 ⑫(Zod refine)는 같은 body를 평가한다 — 두 층이 같은 칸을 같은 이유로 막는지 격자로 본다.
 *
 * A ②③ initial·normalize  B ④ body  C ⑧ validate  D ⑧↔⑫ 격자  E 다종목 합산  F ⑥ 사이드바 행
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import { STOCK_RELATED_PARTY_DEFAULTS } from "@/lib/stores/calc-wizard-stock-related-party";
import { stockTransferInputSchema as baseSchema, addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { validateAllSteps, validateFilingItems, validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import { RELATED_PARTY_PRICE_BODY_KEYS } from "@/lib/calc/related-party-price-scope";
import {
  STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE,
  STOCK_RELATED_PARTY_STRUCTURE_MESSAGES,
} from "@/lib/calc/stock-related-party-price-scope";
import { stockRelatedPartyFormScope } from "@/lib/calc/stock-transfer-tax-api-related-party";
import { evaluateStockRelatedPartyForm, stockRelatedPartySummaryRows } from "@/lib/calc/stock-related-party-price-form";

const schema = addStockRefines(baseSchema);

/** 비상장 소액주주 · 1,000주 · 양도 5억 · 취득 1억 · 취득 2020-01-01 · 양도 2026-06-01 (route anchor BASE와 같은 시료) */
function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "예제법인",
    marketType: "unlisted",
    combinedShareRatio: "0", combinedMarketCap: "0",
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

const B: Partial<StockTransferFormData> = { transferRelatedKind: "unrelated", transferMarketValue: "100000000", transferJustifiableReason: "none" };
const X: Partial<StockTransferFormData> = { transferRelatedKind: "related_corp", transferMarketValue: "300000000", transferCorpDisposition: "yes" };
const Y: Partial<StockTransferFormData> = { transferTotalPrice: "1000000000", transferRelatedKind: "related_person", transferMarketValue: "500000000" };
const C: Partial<StockTransferFormData> = {
  transferTotalPrice: "800000000",
  acqRelatedKind: "related_person", acqWholeSold: "yes",
  acqMarketValue: "500000000",
  acqGiftTaxed: "yes",
};
const D: Partial<StockTransferFormData> = {
  transferTotalPrice: "800000000",
  acqRelatedKind: "unrelated", acqWholeSold: "yes",
  acqMarketValue: "500000000",
  acqJustifiableReason: "none",
  acqGiftTaxed: "yes",
};

const rpKeys = (body: Record<string, unknown>) => Object.keys(body).filter((k) => (RELATED_PARTY_PRICE_BODY_KEYS as readonly string[]).includes(k)).sort();
const rpFields = (errs: { field: string; severity: string }[]) =>
  [...new Set(errs.filter((e) => e.severity === "error" && e.field.startsWith("rp")).map((e) => e.field))].sort();
function zodRpPaths(f: StockTransferFormData): string[] {
  const parsed = schema.safeParse(buildStockTransferApiBody(f));
  if (parsed.success) return [];
  return [...new Set(parsed.error.issues.map((i) => String(i.path[0])).filter((p) => p.startsWith("rp")))].sort();
}

describe("A. ② initial · ③ normalize — 3중 패턴 (상대방 none, 3-state 미선택)", () => {
  it("A-1 신규 폼 기본값 = STOCK_RELATED_PARTY_DEFAULTS (상대방 none · 시가 빈 칸 · 3-state 미선택)", () => {
    const f = createInitialStockFormData();
    expect(f).toMatchObject(STOCK_RELATED_PARTY_DEFAULTS);
    expect(f.transferRelatedKind).toBe("none");
    expect(f.acqRelatedKind).toBe("none");
    expect(f.transferJustifiableReason).toBe("");
    expect(f.acqGiftTaxed).toBe("");
  });
  it("A-2 구 sessionStorage(키 없음) → normalize가 같은 기본값을 채운다", () => {
    expect(normalizeStockFormData({})).toMatchObject(STOCK_RELATED_PARTY_DEFAULTS);
  });
  it("A-3 오염된 값 → 기본값, 정상 값은 보존", () => {
    const n = normalizeStockFormData({ transferRelatedKind: "bogus", acqRelatedKind: "unrelated", acqWholeSold: "yes", transferJustifiableReason: 3, acqGiftTaxed: "yes", transferMarketValue: 7 });
    expect(n.transferRelatedKind).toBe("none");
    expect(n.acqRelatedKind).toBe("unrelated");
    expect(n.transferJustifiableReason).toBe("");
    expect(n.acqGiftTaxed).toBe("yes");
    expect(n.transferMarketValue).toBe("");
  });
  it("A-3b unrelated_corp는 보존 · 저장된 unrelated(개인)도 그대로", () => {
    const n = normalizeStockFormData({ transferRelatedKind: "unrelated_corp", acqRelatedKind: "unrelated" });
    expect(n.transferRelatedKind).toBe("unrelated_corp");
    expect(n.acqRelatedKind).toBe("unrelated");
  });
  it("A-4 손상된 금액 칸(음수·문자) → 빈 칸, ⑧이 던지지 않고 «시가를 입력» 오류로 막는다 · 정상 숫자(콤마 포함)는 보존", () => {
    const n = normalizeStockFormData({ transferMarketValue: "-5", acqMarketValue: "abc", acqCorpDispositionAmount: "-1", transferTotalPrice: "500000000" });
    expect(n.transferMarketValue).toBe("");
    expect(n.acqMarketValue).toBe("");
    expect(n.acqCorpDispositionAmount).toBe("");
    expect(normalizeStockFormData({ transferMarketValue: "100,000,000" }).transferMarketValue).toBe("100,000,000");
    const f = { ...form(), ...B, transferMarketValue: n.transferMarketValue };
    expect(() => validateAllSteps(f)).not.toThrow();
    expect(rpFields(validateAllSteps(f)).length).toBeGreaterThan(0); // 빈 칸 → 입력 요구 오류
  });
});

describe("B. ④ body — 노출 범위 안에서 상대방을 고른 쪽만 싣는다", () => {
  it("B-1 기본(해당 없음) → rp 키 없음(미전송 ≡ 해당 없음)", () => {
    expect(rpKeys(buildStockTransferApiBody(form()))).toEqual([]);
  });
  it("B-2 교재 B — 양도측 4키(정당한 사유 포함)만, 취득측 키는 없다", () => {
    const body = buildStockTransferApiBody(form(B));
    expect(body).toMatchObject({ rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" });
    expect(rpKeys(body)).toEqual(["rpSaleCounterparty", "rpSaleJustifiableReason", "rpSaleMarketValue"].sort());
  });
  it("B-3 교재 C·D — 취득측 키(증여세 과세·정당한 사유)", () => {
    expect(buildStockTransferApiBody(form(C))).toMatchObject({ rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" });
    expect(rpKeys(buildStockTransferApiBody(form(C)))).toEqual(["rpAcqCounterparty", "rpAcqGiftTaxed", "rpAcqMarketValue"].sort());
    expect(buildStockTransferApiBody(form(D))).toMatchObject({ rpAcqCounterparty: "unrelated", rpAcqWholeSold: "yes", rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" });
  });
  it("B-4 교재 X — 소득처분 유무, 취득측 소득처분 금액은 «있음»일 때만", () => {
    expect(buildStockTransferApiBody(form(X))).toMatchObject({ rpSaleCounterparty: "related_corp", rpSaleCorpDisposition: "yes", rpSaleMarketValue: 300_000_000 });
    const acqCorp = buildStockTransferApiBody(form({ acqRelatedKind: "related_corp", acqMarketValue: "300000000", acqCorpDisposition: "yes", acqCorpDispositionAmount: "50,000,000" }));
    expect(acqCorp).toMatchObject({ rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: 50_000_000 });
    const acqNo = buildStockTransferApiBody(form({ acqRelatedKind: "related_corp", acqMarketValue: "300000000", acqCorpDisposition: "no", acqCorpDispositionAmount: "50000000" }));
    expect(acqNo.rpAcqCorpDispositionAmount).toBeUndefined();
  });
  it("B-2b 특수관계 없는 법인 — 정당한 사유 + 처분 유무(2026.1.1. 이후 양도 법 §96③2호 나목)를 싣는다 · 특수관계 없는 개인은 처분을 싣지 않는다", () => {
    const corp = buildStockTransferApiBody(
      form({ transferRelatedKind: "unrelated_corp", transferMarketValue: "100000000", transferJustifiableReason: "none", transferCorpDisposition: "no" }),
    );
    expect(corp).toMatchObject({ rpSaleCounterparty: "unrelated_corp", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "no" });
    const person = buildStockTransferApiBody(
      form({ transferRelatedKind: "unrelated", transferMarketValue: "100000000", transferJustifiableReason: "none", transferCorpDisposition: "no" }),
    );
    expect(person.rpSaleCorpDisposition).toBeUndefined();
  });
  it("B-3b 취득측 특수관계 없는 법인 — 정당한 사유 + 증여세 과세 여부(개인과 같다) · 특수관계법인은 시가 없이도 처분금액을 싣는다", () => {
    expect(buildStockTransferApiBody(form({ ...D, acqRelatedKind: "unrelated_corp" }))).toMatchObject({
      rpAcqCounterparty: "unrelated_corp", rpAcqWholeSold: "yes", rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes",
    });
    const noMv = buildStockTransferApiBody(form({ acqRelatedKind: "related_corp", acqMarketValue: "", acqCorpDisposition: "yes", acqCorpDispositionAmount: "20000000" }));
    expect(noMv).toMatchObject({ rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: 20_000_000 });
    expect(noMv.rpAcqMarketValue).toBeUndefined();
    expect(zodRpPaths(form({ acqRelatedKind: "related_corp", acqMarketValue: "", acqCorpDisposition: "yes", acqCorpDispositionAmount: "20000000" }))).toEqual([]);
    expect(rpFields(validateStep2(form({ acqRelatedKind: "related_corp", acqMarketValue: "", acqCorpDisposition: "yes", acqCorpDispositionAmount: "20000000" })))).toEqual([]);
  });
  it("B-5 상대방이 바뀐 뒤 남은 3-state 값은 싣지 않는다(inert)", () => {
    const body = buildStockTransferApiBody(
      form({ transferRelatedKind: "related_person", transferMarketValue: "500000000", transferJustifiableReason: "exists", transferCorpDisposition: "yes", acqRelatedKind: "none", acqGiftTaxed: "yes" }),
    );
    expect(rpKeys(body)).toEqual(["rpSaleCounterparty", "rpSaleMarketValue"]);
  });
  it("B-6 3-state 미선택(빈 문자열)은 키를 싣지 않는다 — 자동으로 «없음»을 채우지 않는다", () => {
    const body = buildStockTransferApiBody(form({ transferRelatedKind: "unrelated", transferMarketValue: "100000000" }));
    expect(body.rpSaleJustifiableReason).toBeUndefined();
  });
  it.each([
    ["국외주식", { marketType: "foreign_stock" as const }],
    ["국외전출세", { marketType: "exit_tax" as const }],
    ["분할(lotsMode split)", { lotsMode: "split" as const }],
  ])("B-7 %s → 숨김 + 미전송(남은 값이 있어도)", (_n, patch) => {
    const f = form({ ...B, ...C, ...patch });
    expect(stockRelatedPartyFormScope(f)).toBe("hidden");
    expect(rpKeys(buildStockTransferApiBody(f))).toEqual([]);
  });
  it.each([
    ["상장 양도 장내(코스피)", { marketType: "kospi" as const, isOnMarketTransaction: true }],
    ["상장 양도 장내(코스닥)", { marketType: "kosdaq" as const, isOnMarketTransaction: true }],
  ])("B-7b %s → 양도측도 상대방을 고른 값은 싣고(특수관계법인만 ⑧·⑫ 통과), 취득측은 취득 거래 장소로 따로 판정", (_n, patch) => {
    const f = form({ ...B, ...C, ...patch, acqTradeVenue: "otc" });
    expect(stockRelatedPartyFormScope(f)).toBe("listed_regular");
    expect(rpKeys(buildStockTransferApiBody(f))).toEqual([
      "rpAcqCounterparty", "rpAcqGiftTaxed", "rpAcqMarketValue", "rpSaleCounterparty", "rpSaleJustifiableReason", "rpSaleMarketValue",
    ]);
    expect(buildStockTransferApiBody(f).rpAcqVenue).toBe("otc");
  });
  it("B-8 상장 장외 거래(isOnMarketTransaction false)는 노출 — 키를 싣는다", () => {
    const f = form({ ...B, marketType: "kospi", isOnMarketTransaction: false });
    expect(stockRelatedPartyFormScope(f)).toBe("open");
    expect(buildStockTransferApiBody(f).rpSaleCounterparty).toBe("unrelated");
  });
  it("B-9 구 저장본(상대방 필드 undefined)도 «해당 없음»으로 읽는다(3중 패턴 |\\| none)", () => {
    const legacy = { ...form(), transferRelatedKind: undefined, acqRelatedKind: undefined } as unknown as StockTransferFormData;
    expect(rpKeys(buildStockTransferApiBody(legacy))).toEqual([]);
    expect(validateAllSteps(legacy).filter((e) => e.field.startsWith("rp"))).toEqual([]);
  });
});

describe("C. ⑧ validate — ⑫·엔진과 같은 평가 함수", () => {
  it("C-1 교재 B·C·D·X·Y 완결 입력은 ⑧ 오류 0건", () => {
    for (const p of [B, C, D, X, Y]) expect(validateAllSteps(form(p)).filter((e) => e.severity === "error")).toEqual([]);
  });
  it("C-2 시가 미입력 → rpSaleMarketValue(자동 채움 없음)", () => {
    expect(rpFields(validateStep2(form({ ...B, transferMarketValue: "" })))).toEqual(["rpSaleMarketValue"]);
    expect(rpFields(validateStep2(form({ ...C, acqMarketValue: "0" })))).toEqual(["rpAcqMarketValue"]);
  });
  it("C-3 3-state 미선택 → 각 칸이 막는다", () => {
    expect(rpFields(validateStep2(form({ ...B, transferJustifiableReason: "" })))).toEqual(["rpSaleJustifiableReason"]);
    expect(rpFields(validateStep2(form({ ...X, transferCorpDisposition: "" })))).toEqual(["rpSaleCorpDisposition"]);
    expect(rpFields(validateStep2(form({ ...C, acqGiftTaxed: "" })))).toEqual(["rpAcqGiftTaxed"]);
    expect(rpFields(validateStep2(form({ acqRelatedKind: "related_corp", acqMarketValue: "300000000", acqCorpDisposition: "yes", acqCorpDispositionAmount: "" })))).toEqual([
      "rpAcqCorpDispositionAmount",
    ]);
  });
  it("C-4 «모름»은 막지 않는다 — 조정하지 않고 확인 필요(echo needsConfirmation)", () => {
    const f = form({ ...B, transferJustifiableReason: "unknown" });
    expect(rpFields(validateStep2(f))).toEqual([]);
    expect(evaluateStockRelatedPartyForm(f).evaluation?.sale).toMatchObject({ applied: false, needsConfirmation: true });
  });
  it("C-5 구조 범위 밖 — 교환 양도(양도측) · 증여 취득·환산 취득·일자별 다건 취득(취득측)", () => {
    expect(validateStep2(form({ ...B, transferPriceMode: "exchange", exchangePropertyValue: "500000000" })).find((e) => e.field === "rpSaleCounterparty")?.message).toBe(
      STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.exchange,
    );
    expect(validateStep2(form({ ...C, acquisitionCause: "gift" })).find((e) => e.field === "rpAcqCounterparty")?.message).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.acq_cause);
    expect(validateStep2(form({ ...C, acquisitionMode: "estimated" })).find((e) => e.field === "rpAcqCounterparty")?.message).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.acq_mode);
    expect(rpFields(validateStep2(form({ ...C, acquisitionActualInputMode: "lots" })))).toContain("rpAcqCounterparty");
  });
  it("C-6 양도일이 하한(2017.1.1.) 전이면 양도측이 막는다 · 취득일이 2016.1.1. 전이면 취득측이 막는다", () => {
    expect(rpFields(validateStep2(form({ ...B, transferDate: "2016-12-31" })))).toEqual(["rpSaleCounterparty"]);
    expect(rpFields(validateStep2(form({ ...B, transferDate: "2017-01-01" })))).toEqual([]);
    expect(rpFields(validateStep2(form({ ...C, acquisitionDate: "2015-12-31" })))).toEqual(["rpAcqCounterparty"]);
  });
  it("C-7 숨은 섹션(국외·분할)의 남은 값은 ⑧이 막지 않는다(고칠 수 없는 오류 금지)", () => {
    for (const patch of [{ lotsMode: "split" as const }, { marketType: "foreign_stock" as const }]) {
      expect(rpFields(validateAllSteps(form({ ...B, transferMarketValue: "", ...patch })))).toEqual([]);
    }
  });
  it("C-7b 상장 정규장 양도의 남은 비법인 상대방 값은 ⑧이 막는다 — 숨은 섹션이 아니고 선택지(해당 없음·특수관계법인)에서 고칠 수 있다", () => {
    expect(rpFields(validateStep2(form({ ...B, marketType: "kospi" })))).toEqual(["rpSaleCounterparty"]);
  });
  it("C-8 반대 방향(특수관계법인에 시가 이하로 양도)은 ⑧이 막는다(R-9)", () => {
    expect(rpFields(validateStep2(form({ ...X, transferTotalPrice: "200000000" })))).toEqual(["rpSaleCounterparty"]);
  });
});

describe("D. ⑧↔⑫ 격자 — 같은 입력에서 같은 칸이 막힌다", () => {
  const markets: Partial<StockTransferFormData>[] = [
    {},
    { marketType: "kospi", isOnMarketTransaction: false },
    { marketType: "kospi", isOnMarketTransaction: true },
    { marketType: "other_asset" },
    { lotsMode: "split" },
    // 상장 취득 거래 장소 5값 × 양도 거래 장소(장내/장외) — 취득 장소는 양도 장소와 독립이다
    { marketType: "kosdaq", isOnMarketTransaction: true, acqTradeVenue: "" },
    { marketType: "kosdaq", isOnMarketTransaction: true, acqTradeVenue: "regular" },
    { marketType: "kosdaq", isOnMarketTransaction: true, acqTradeVenue: "after_hours" },
    { marketType: "kosdaq", isOnMarketTransaction: false, acqTradeVenue: "ats" },
    { marketType: "konex", isOnMarketTransaction: false, acqTradeVenue: "otc" },
  ];
  const kinds = ["none", "related_corp", "related_person", "unrelated", "unrelated_corp"] as const;
  const saleVars: Partial<StockTransferFormData>[] = [
    { transferMarketValue: "" },
    { transferMarketValue: "100000000", transferJustifiableReason: "", transferCorpDisposition: "" },
    { transferMarketValue: "100000000", transferJustifiableReason: "none", transferCorpDisposition: "yes" },
    { transferMarketValue: "600000000", transferJustifiableReason: "exists", transferCorpDisposition: "unknown" },
    { transferMarketValue: "100000000", transferJustifiableReason: "none", transferCorpDisposition: "no" },
  ];
  const acqVars: Partial<StockTransferFormData>[] = [
    { acqMarketValue: "" },
    { acqMarketValue: "500000000", acqJustifiableReason: "", acqGiftTaxed: "", acqCorpDisposition: "" },
    { acqMarketValue: "500000000", acqJustifiableReason: "none", acqGiftTaxed: "yes", acqCorpDisposition: "yes", acqCorpDispositionAmount: "1000" },
    // 취득측 특수관계법인은 시가가 선택 입력 — 시가 없이 처분금액만으로 통과해야 한다
    { acqMarketValue: "", acqJustifiableReason: "none", acqGiftTaxed: "yes", acqCorpDisposition: "yes", acqCorpDispositionAmount: "20000000" },
  ];
  const structures: Partial<StockTransferFormData>[] = [
    {},
    { transferPriceMode: "exchange", exchangePropertyValue: "500000000" },
    { acquisitionCause: "gift" },
    { acquisitionMode: "estimated" },
    { transferDate: "2016-06-01" },
    { transferDate: "2025-12-31" }, // 나목 시행 전 — 특수관계 없는 법인도 처분 질문 없음
  ];

  it("D-1 격자 전수(시장·취득 장소 10 × 양도 상대방 5 × 양도 변형 5 × 취득 상대방 5 × 취득 변형 4 × 구조 6) — ⑧ rp 칸 집합 = ⑫ rp 경로 집합", () => {
    let n = 0;
    const mismatches: string[] = [];
    for (const m of markets)
      for (const sk of kinds)
        for (const sv of saleVars)
          for (const ak of kinds)
            for (const av of acqVars)
              for (const st of structures) {
                const f = form({ ...m, ...st, ...sv, ...av, transferRelatedKind: sk, acqRelatedKind: ak });
                const v8 = rpFields(validateStep2(f));
                const vZ = zodRpPaths(f);
                n++;
                if (JSON.stringify(v8) !== JSON.stringify(vZ)) mismatches.push(`${JSON.stringify({ ...m, ...st, sk, ak })} ⑧=${v8} ⑫=${vZ}`);
              }
    expect(n).toBe(10 * 5 * 5 * 5 * 4 * 6);
    expect(mismatches.slice(0, 5)).toEqual([]);
  }, 120_000); // 24,000건 — CI 샤드(node-isolated)에서 기본 5초를 넘긴다
  it("D-2 격자에 막히는 칸·통과하는 칸이 모두 있다(공허한 일치 방지)", () => {
    const blocked = rpFields(validateStep2(form({ ...B, transferMarketValue: "" })));
    const passed = rpFields(validateStep2(form(B)));
    expect(blocked.length).toBeGreaterThan(0);
    expect(passed.length).toBe(0);
  });
});

describe("E. 다종목 합산 — route(`items[]`)가 거부하므로 ⑧이 계산 전에 순번으로 지목한다", () => {
  it("E-1 확정 종목 2건 중 1건이 상대방을 골랐으면 그 종목을 지목", () => {
    const errs = validateFilingItems([form({ ...B }), form({ securityName: "예제법인2" })]);
    const hit = errs.find((e) => e.field === "rpSaleCounterparty");
    expect(hit?.message).toContain("1번째 종목");
    expect(hit?.message).toContain(STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE);
  });
  it("E-2 단건(1건)은 이 검사에 걸리지 않는다 · 해당 없음은 통과", () => {
    expect(validateFilingItems([form({ ...B })]).filter((e) => e.field.startsWith("rp"))).toEqual([]);
    expect(validateFilingItems([form(), form({ securityName: "예제법인2" })]).filter((e) => e.field.startsWith("rp"))).toEqual([]);
  });
  it("E-3 숨은 섹션(분할)의 남은 값은 합산에서도 막지 않는다 — ④가 싣지 않으므로 · 상장 정규장 양도의 값은 ④가 실으니 지목한다", () => {
    const hidden = validateFilingItems([form({ ...B, lotsMode: "split" }), form({ securityName: "예제법인2" })]);
    expect(hidden.filter((e) => e.field.startsWith("rp"))).toEqual([]);
    const listed = validateFilingItems([form({ ...X, marketType: "kospi" }), form({ securityName: "예제법인2" })]);
    expect(listed.filter((e) => e.field.startsWith("rp")).map((e) => e.field)).toEqual(["rpSaleCounterparty"]);
  });
});

describe("F. ⑥ 사이드바 행 — 적용된 쪽만, 0원·조정 없음은 숨김", () => {
  it("F-1 결과 전: 조정 후 양도가액(B 4억) · 조정 후 취득가액(C 3.5억 · D 2억)", () => {
    expect(stockRelatedPartySummaryRows(form(B), null)).toEqual({ sale: [{ label: "└ 조정 후 양도가액 (법 §96③)", value: 400_000_000 }], purchase: [] });
    expect(stockRelatedPartySummaryRows(form(C), null).purchase).toEqual([{ label: "└ 조정 후 취득가액 (영 §163⑩)", value: 350_000_000 }]);
    expect(stockRelatedPartySummaryRows(form(D), null).purchase[0].value).toBe(200_000_000);
  });
  it("F-2 조정 없음·미적용(정당한 사유 있음·모름·요건 미달)·숨은 섹션은 행이 없다", () => {
    expect(stockRelatedPartySummaryRows(form(), null)).toEqual({ sale: [], purchase: [] });
    expect(stockRelatedPartySummaryRows(form({ ...B, transferJustifiableReason: "exists" }), null).sale).toEqual([]);
    expect(stockRelatedPartySummaryRows(form({ ...B, transferJustifiableReason: "unknown" }), null).sale).toEqual([]);
    expect(stockRelatedPartySummaryRows(form({ ...Y, transferMarketValue: "900000000" }), null).sale).toEqual([]); // 차액 1억 < 기준금액
    expect(stockRelatedPartySummaryRows(form({ ...B, marketType: "kospi" }), null)).toEqual({ sale: [], purchase: [] });
  });
  it("F-3 결과 후: 사이드바 양도가액·취득가액은 엔진 값(조정 후)이라 조정 전 거래대가를 부기한다", () => {
    const result = {
      relatedPartyPriceAdjustment: {
        sale: { applied: true, contractPrice: 500_000_000, adjustedPrice: 400_000_000 },
        purchase: { applied: true, contractPrice: 100_000_000, adjustedPrice: 350_000_000 },
      },
    } as never;
    expect(stockRelatedPartySummaryRows(form(), result)).toEqual({
      sale: [{ label: "└ 조정 전 거래대가 (법 §96③)", value: 500_000_000 }],
      purchase: [{ label: "└ 가산 전 거래대가 (영 §163⑩)", value: 100_000_000 }],
    });
  });
});
