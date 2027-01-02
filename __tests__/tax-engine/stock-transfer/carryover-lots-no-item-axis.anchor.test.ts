/**
 * anchor ST-24 — 매수 건이 있으면 1단계(종목 축) 이월과세 입력은 계산에 쓰지 않는다
 *
 * 설계: docs/02-design/features/stock-review-high-B.engine.design.md §2.3 (24-a~g)
 * 종전: 증여자 자본적지출·증여세 상당액이 종목 축 + 매수 건에서 두 번 빠졌다.
 *
 * 손계산
 *   V9: (1.8억 − 4,000만 − 600만 − 800만 − 250만) × 20% = 24,700,000
 *   G3: (1억 − 1,000만 − 200만 − 300만 − 250만) × 20% = 16,500,000
 *   24-e: 단기 20,000,000 − 기본공제 250만(같은 날은 30%분부터) = 17,500,000, 장기 90,000,000 − 자본적지출 200만 − 증여세 300만 = 85,000,000
 *         → 17,500,000 × 30% + 85,000,000 × 20% = 22,250,000
 *         (종전 22,159,090은 증여 건의 필요경비 500만을 단기분에도 2/11만큼 나눈 값 — 결정 Q-24로 그 건에서만 뺀다)
 *   24-f: (1억 − 7,000만 − 250만) × 30% = 8,250,000
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import type { AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { majorForm, post } from "./carryover-route-fixture";

const IGNORED = "1단계의 이월과세 입력은 계산에 쓰지 않았습니다";

const lot = (o: Partial<AcquisitionLotForm>): AcquisitionLotForm => ({ ...createEmptyAcquisitionLot(), ...o });

// ── V9 — 코스닥 대주주 2,000주 × 90,000 ───────────────────────────
const V9_ITEM: Partial<StockTransferFormData> = {
  marketType: "kosdaq",
  acquisitionDate: "2025-08-04",
  transferDate: "2026-04-20",
  shareCount: "2000",
  perShareTransferPrice: "90000",
  perShareAcquisitionPrice: "60000",
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: "2015-01-01",
  donorRelation: "spouse",
  donorAcquisitionPrice: "20000",
  donorCapitalExpenditure: "6000000",
  giftTaxAmount: "8000000",
  transferredAssetValue: "120000000",
  giftTaxableValue: "120000000",
};
const V9_LOT = lot({
  id: "a",
  acquisitionDate: "2025-08-04",
  shareCount: "2000",
  perShareAcquisitionPrice: "60000",
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: "2015-01-01",
  donorRelation: "spouse",
  donorAcquisitionPrice: "20000",
  donorCapitalExpenditure: "6000000",
  donorGiftTaxAmount: "8000000",
  donorGiftTaxableValue: "120000000",
});

// ── G3 — 코스피 대주주 1,000주 × 100,000 ──────────────────────────
const G3_ITEM: Partial<StockTransferFormData> = {
  marketType: "kospi",
  acquisitionDate: "2025-09-20",
  transferDate: "2026-05-10",
  shareCount: "1000",
  perShareTransferPrice: "100000",
  perShareAcquisitionPrice: "70000",
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: "2015-01-01",
  donorRelation: "spouse",
  donorAcquisitionPrice: "10000",
  donorCapitalExpenditure: "2000000",
  giftTaxAmount: "3000000",
  transferredAssetValue: "70000000",
  giftTaxableValue: "70000000",
};
const G3_LOT = lot({
  id: "a",
  acquisitionDate: "2025-09-20",
  shareCount: "1000",
  perShareAcquisitionPrice: "70000",
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: "2015-01-01",
  donorRelation: "spouse",
  donorAcquisitionPrice: "10000",
  donorCapitalExpenditure: "2000000",
  donorGiftTaxAmount: "3000000",
  donorGiftTaxableValue: "70000000",
});
const PURCHASE_LOT = lot({
  id: "p",
  acquisitionDate: "2025-10-01",
  shareCount: "1000",
  perShareAcquisitionPrice: "80000",
  acquisitionCause: "purchase",
});

type Method = "fifo" | "specific" | "moving_avg";

/** 일자별 다건 — 1단계 값(item)은 남아 있는 채 매수 건을 입력한 폼 */
function lotsForm(
  item: Partial<StockTransferFormData>,
  lots: AcquisitionLotForm[],
  method: Method = "fifo",
): StockTransferFormData {
  return majorForm({
    ...item,
    acquisitionActualInputMode: "lots",
    costAllocationMethod: method,
    acquisitionLots: lots,
    specificMatchings:
      method === "specific"
        ? lots.map((l) => ({ transferLotId: "x", acquisitionLotId: l.id, shareCount: l.shareCount }))
        : [],
  });
}

/** ④를 거치지 않는 직접 API — 매수 건 body에 1단계 이월과세 입력을 덧붙인다 */
const withItemAxis = (body: Record<string, unknown>, item: Partial<StockTransferFormData>) => ({
  ...body,
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: item.donorAcquisitionDate,
  donorRelation: item.donorRelation,
  donorAcquisitionMethod: "actual",
  donorAcquisitionPrice: Number(item.donorAcquisitionPrice),
  donorCapitalExpenditure: Number(item.donorCapitalExpenditure),
  giftTaxAmount: Number(item.giftTaxAmount),
  transferredAssetValue: Number(item.transferredAssetValue),
  giftTaxableValue: Number(item.giftTaxableValue),
});

const errorsOf = (f: StockTransferFormData) => validateAllSteps(f).filter((e) => e.severity === "error");
const run = (f: StockTransferFormData) => post(buildStockTransferApiBody(f));

describe("ST-24 — 일자별 다건은 매수 건이 정본", () => {
  it("24-a 단건 기준 — V9 24,700,000", async () => {
    expect((await run(majorForm(V9_ITEM))).calculatedTax).toBe(24_700_000);
  });

  it.each<Method>(["fifo", "specific", "moving_avg"])(
    "24-b V9 다건 1행 + 1단계 이월(%s) = 단건 24,700,000",
    async (method) => {
      const form = lotsForm(V9_ITEM, [V9_LOT], method);
      expect(errorsOf(form)).toEqual([]);
      const body = buildStockTransferApiBody(form);
      expect(body.acquisitionCause).toBe("purchase");
      expect(body.donorCapitalExpenditure).toBeUndefined();
      expect(body.giftTaxAmount).toBeUndefined();
      expect((await post(body)).calculatedTax).toBe(24_700_000);
      // 직접 API — 두 축을 함께 보내도 한 번만 뺀다
      const direct = await post(withItemAxis(body, V9_ITEM));
      expect(direct.calculatedTax).toBe(24_700_000);
      expect(direct.warnings.join(" ")).toContain(IGNORED);
    },
  );

  it("24-c G3 다건 1행 + 1단계 이월 = 16,500,000", async () => {
    const form = lotsForm(G3_ITEM, [G3_LOT]);
    expect((await run(form)).calculatedTax).toBe(16_500_000);
    const direct = await post(withItemAxis(buildStockTransferApiBody(form), G3_ITEM));
    expect(direct.calculatedTax).toBe(16_500_000);
    expect(direct.warnings.join(" ")).toContain(IGNORED);
  });

  it("24-d 1단계 매매 — 16,500,000 불변, 경고 없음", async () => {
    const r = await run(lotsForm({ ...G3_ITEM, acquisitionCause: "purchase" }, [G3_LOT]));
    expect(r.calculatedTax).toBe(16_500_000);
    expect(r.warnings.join(" ")).not.toContain(IGNORED);
  });

  it("24-e 이월 1,000주 + 매매 1,000주 = 22,250,000", async () => {
    const form = lotsForm({ ...G3_ITEM, shareCount: "2000" }, [G3_LOT, PURCHASE_LOT]);
    expect((await run(form)).calculatedTax).toBe(22_250_000);
    const direct = await post(withItemAxis(buildStockTransferApiBody(form), G3_ITEM));
    expect(direct.calculatedTax).toBe(22_250_000);
  });

  it("24-f 매수 건 전부 매매 + 1단계 이월 = 8,250,000 · 「쓰지 않았습니다」", async () => {
    const only = lot({ id: "p", acquisitionDate: "2025-09-20", shareCount: "1000", perShareAcquisitionPrice: "70000" });
    const form = lotsForm(G3_ITEM, [only]);
    expect((await run(form)).calculatedTax).toBe(8_250_000);
    const direct = await post(withItemAxis(buildStockTransferApiBody(form), G3_ITEM));
    expect(direct.calculatedTax).toBe(8_250_000);
    expect(direct.warnings.join(" ")).toContain(IGNORED);
    expect(direct.carryoverDetail).toBeUndefined();
  });

  it("⑫ 매수 건 입력이면 1단계 증여자 필수 칸을 요구하지 않는다", async () => {
    const body = { ...buildStockTransferApiBody(lotsForm(G3_ITEM, [G3_LOT])), acquisitionCause: "carryover_gift" };
    expect((await post(body)).calculatedTax).toBe(16_500_000);
  });

  it("⑧ 1단계 이월과세의 빈 칸은 다건에서 막지 않는다", () => {
    const form = lotsForm({ ...G3_ITEM, donorAcquisitionDate: "", donorRelation: "" }, [G3_LOT]);
    expect(errorsOf(form)).toEqual([]);
  });
});
