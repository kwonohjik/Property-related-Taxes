/**
 * §163⑩1호 과세받은 증여재산가액 가산·차감 — 폼 측 ①②③④⑤⑥⑧ anchor.
 * 계획서: docs/01-plan/features/stock-163-10-taxed-gift-addback.plan.md §4·§5·§8
 *
 * 카드가 숨은 뒤 남은 값(stale)은 보내지도 검사하지도 않는다. 판정은 엔진 leaf 하나다.
 */
import { describe, it, expect } from "vitest";

import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep2Domestic } from "@/lib/calc/stock-transfer-tax-validate-step2";
import { evaluateStockTaxedGiftForm } from "@/lib/calc/stock-taxed-gift-163-10-form";
import { addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";

/** 계획서 §8.1 — 코스닥 · 증여 2021-07-01 · 양도 2024-06-03 · 10,000주 · 취득가액 합계 190,000,000 */
function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    marketType: "kosdaq",
    isMajorShareholder: true,
    selfShareRatio: "5",
    priorYearEndDate: "2023-12-31",
    acquisitionCause: "gift",
    acquisitionDate: "2021-07-01",
    transferDate: "2024-06-03",
    shareCount: "10000",
    totalIssuedShares: "1000000",
    transferActualInputMode: "total",
    transferTotalPrice: "2300000000",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: "190000000",
    filingDate: "2024-08-31",
    taxedGiftOn: true,
    taxedGiftProvision: "s41_3_5",
    taxedGiftAmount: "1510000000",
    taxedGiftTargetShares: "10000",
    ...o,
  };
}

const tgErrors = (f: StockTransferFormData) => validateStep2Domestic(f).filter((e) => e.field.startsWith("taxedGift"));
const key = (f: StockTransferFormData) => buildStockTransferApiBody(f).taxedGiftAdjustment;

function engine(f: StockTransferFormData) {
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(buildStockTransferApiBody(f));
  expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
  return calculateStockTransferTax(
    buildEngineInput(coerceDates({ ...(parsed.data as Record<string, unknown>) }, [...STOCK_DATE_FIELDS, "acquisitionDate"])),
  );
}

describe("①②③ 폼 상태", () => {
  it("[TGF-0] 초기값 — 꺼짐 · 조문 미선택 · 가산 · 금액·대상 주식수 빈칸", () => {
    const f = createInitialStockFormData();
    expect([f.taxedGiftOn, f.taxedGiftProvision, f.taxedGiftDirection, f.taxedGiftAmount, f.taxedGiftTargetShares]).toEqual([
      false,
      "",
      "add",
      "",
      "",
    ]);
  });

  it("[TGF-0b] normalize — 모르는 enum은 기본값으로, 값은 보존", () => {
    const n = normalizeStockFormData({
      taxedGiftOn: true,
      taxedGiftProvision: "s45_3",
      taxedGiftDirection: "plus",
      taxedGiftAmount: "100",
      taxedGiftTargetShares: "10",
    });
    expect([n.taxedGiftOn, n.taxedGiftProvision, n.taxedGiftDirection, n.taxedGiftAmount, n.taxedGiftTargetShares]).toEqual([
      true,
      "",
      "add",
      "100",
      "10",
    ]);
    const ok = normalizeStockFormData({ taxedGiftProvision: "other", taxedGiftDirection: "subtract" });
    expect([ok.taxedGiftProvision, ok.taxedGiftDirection]).toEqual(["other", "subtract"]);
    expect(normalizeStockFormData({}).taxedGiftOn).toBe(false);
  });
});

describe("④ 전송 · ⑤ 노출 · ⑧ 검증", () => {
  it("[TGF-1] A2 — 키 4개 전송 · 미리보기 · ⑫⑭ → 취득가액 1,700,000,000 · 산출 134,375,000", () => {
    const f = form();
    expect(key(f)).toEqual({ provision: "s41_3_5", direction: "add", amount: 1_510_000_000, targetShares: 10_000 });
    const view = evaluateStockTaxedGiftForm(f);
    expect(view.visible).toBe(true);
    expect(view.preview).toMatchObject({
      signedDelta: 1_510_000_000,
      soldShares: 10_000,
      targetShares: 10_000,
      acquisitionBefore: 190_000_000,
      hasOtherAddBacks: false,
    });
    expect(tgErrors(f)).toEqual([]);
    const r = engine(f);
    expect(r.acquisitionPrice).toBe(1_700_000_000);
    expect(r.calculatedTax).toBe(134_375_000);
    expect(r.localIncomeTax).toBe(13_437_500);
  });

  it("[TGF-1b] 방향 빈칸(구 상태) — ④는 가산(add)으로 보낸다", () => {
    const f = form({ taxedGiftDirection: "" as StockTransferFormData["taxedGiftDirection"] });
    expect((key(f) as { direction: string }).direction).toBe("add");
    expect(evaluateStockTaxedGiftForm(f).preview?.signedDelta).toBe(1_510_000_000);
  });

  it("[TGF-2] 꺼져 있으면 값이 남아 있어도 싣지 않고 검사하지 않는다", () => {
    const f = form({ taxedGiftOn: false, taxedGiftTargetShares: "1" });
    expect(buildStockTransferApiBody(f)).not.toHaveProperty("taxedGiftAdjustment");
    expect(tgErrors(f)).toEqual([]);
    expect(evaluateStockTaxedGiftForm(f).preview).toBeNull();
    expect(evaluateStockTaxedGiftForm(f).visible).toBe(true);
  });

  const HIDDEN: [string, Partial<StockTransferFormData>][] = [
    ["환산", { acquisitionMode: "estimated" }],
    ["매매사례", { acquisitionMode: "sale_case", acquisitionCause: "purchase" }],
    ["상속", { acquisitionCause: "inheritance" }],
    ["이월과세", { acquisitionCause: "carryover_gift" }],
    ["합병분할", { acquisitionCause: "merger_split" }],
    ["과세 무상주", { acquisitionCause: "bonus_taxed" }],
    ["일자별 다건", { acquisitionActualInputMode: "lots" }],
    ["분할 양도", { lotsMode: "split" }],
    ["의제취득일 전 매수", { acquisitionCause: "purchase", acquisitionDate: "1980-05-01", marketType: "unlisted" }],
    [
      "자본조정",
      { capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: "2022-01-01", ratio: "0.1", notes: "" }] },
    ],
    ["국외주식", { marketType: "foreign_stock" }],
    ["국외전출세", { marketType: "exit_tax" }],
  ];
  it.each(HIDDEN)("[TGF-3] %s — 카드가 숨고 남은 값은 inert(미전송·미검사)", (_name, patch) => {
    const f = form(patch);
    expect(evaluateStockTaxedGiftForm(f).visible).toBe(false);
    expect(buildStockTransferApiBody(f)).not.toHaveProperty("taxedGiftAdjustment");
    expect(tgErrors(f)).toEqual([]);
  });

  it.each([["purchase"], ["rights_issue"]] as const)("[TGF-3b] %s 취득은 보인다", (cause) => {
    expect(evaluateStockTaxedGiftForm(form({ acquisitionCause: cause })).visible).toBe(true);
  });

  it("[TGF-4] 조문 미선택 — ⑧ 차단(taxedGiftProvision) · 미리보기 없음", () => {
    const f = form({ taxedGiftProvision: "" });
    expect(key(f)).not.toHaveProperty("provision");
    expect(tgErrors(f).map((e) => [e.field, e.severity])).toEqual([["taxedGiftProvision", "error"]]);
    expect(tgErrors(f)[0].message).toContain("적용 조문");
    expect(evaluateStockTaxedGiftForm(f).preview).toBeNull();
  });

  it("[TGF-5] 금액·대상 주식수 — 빈칸·0·소수는 ⑧ 차단(자동 채움·절사 없음)", () => {
    expect(tgErrors(form({ taxedGiftAmount: "" }))[0].field).toBe("taxedGiftAmount");
    expect(tgErrors(form({ taxedGiftAmount: "0" }))[0].field).toBe("taxedGiftAmount");
    expect(tgErrors(form({ taxedGiftTargetShares: "" }))[0].field).toBe("taxedGiftTargetShares");
    expect(tgErrors(form({ taxedGiftTargetShares: "10000.5" }))[0].field).toBe("taxedGiftTargetShares");
    expect(key(form({ taxedGiftTargetShares: "" }))).not.toHaveProperty("targetShares");
  });

  it("[TGF-6] 대상 주식수 < 양도 주식수 — ⑧ 차단", () => {
    const e = tgErrors(form({ taxedGiftTargetShares: "9999" }));
    expect(e[0].field).toBe("taxedGiftTargetShares");
    expect(e[0].message).toContain("과세 대상 주식수보다 많습니다");
  });

  it("[TGF-7] A6/A7 — 전액 차감은 0 허용, 초과 차감은 ⑧ 차단(taxedGiftAmount)", () => {
    const zero = form({ taxedGiftDirection: "subtract", taxedGiftAmount: "190000000" });
    expect(tgErrors(zero)).toEqual([]);
    expect(engine(zero).acquisitionPrice).toBe(0);
    const over = form({ taxedGiftDirection: "subtract", taxedGiftAmount: "200000000" });
    expect(tgErrors(over)[0].field).toBe("taxedGiftAmount");
    expect(tgErrors(over)[0].message).toContain("차감하면 취득가액이 0보다 작습니다");
  });

  it("[TGF-8] 특수관계인 §35 자동 가산 — 조문 §35는 중복 차단, 다른 조문은 합산(미리보기 «다른 가산»)", () => {
    const rp: Partial<StockTransferFormData> = {
      acquisitionCause: "purchase",
      marketType: "unlisted",
      acqRelatedKind: "related_person", acqWholeSold: "yes",
      acqMarketValue: "1000000000",
      acqGiftTaxed: "yes",
      taxedGiftAmount: "100000000",
    };
    const dup = form({ ...rp, taxedGiftProvision: "s35" });
    expect(tgErrors(dup)[0].field).toBe("taxedGiftProvision");
    const both = form(rp);
    expect(tgErrors(both)).toEqual([]);
    const view = evaluateStockTaxedGiftForm(both);
    expect(view.preview?.hasOtherAddBacks).toBe(true);
    const r = engine(both);
    expect(view.preview!.acquisitionBefore! + view.preview!.signedDelta).toBe(r.acquisitionPrice);
    expect(r.acquisitionPrice).toBeGreaterThan(290_000_000);
  });

  it("[TGF-9] 취득가액을 아직 입력하지 않았으면 합계 미리보기를 만들지 않는다", () => {
    const view = evaluateStockTaxedGiftForm(form({ acquisitionTotalPrice: "" }));
    expect(view.preview?.signedDelta).toBe(1_510_000_000);
    expect(view.preview?.acquisitionBefore).toBeUndefined();
    expect(evaluateStockTaxedGiftForm(form({ shareCount: "" })).preview).toBeNull();
  });
});
