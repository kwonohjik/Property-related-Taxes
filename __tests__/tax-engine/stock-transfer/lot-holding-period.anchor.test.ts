/**
 * anchor — 매수 건이 있는 종목의 보유기간은 «실제로 매칭된 매수 건»에서 정한다 (폼 → ④ → route)
 *
 * 회귀: 일자별 다건에서 1단계 원인을 「매매」로 보내게 된 뒤(ST-24) 종목 단위 보유기간이
 * 1단계 취득일부터 세어져, 상속·이월과세 매수 건(장기)이 「단기」가 됐다.
 *
 * 손계산 (2026-06-01 양도, 비상장 비중소 대주주, 세 종목)
 *   A 1,000주 100,000→180,000 = +8,000만 · S 단기 +8,000만 · B 단기 −6,000만
 *   상속(피상속인 2012-01-01): (단기 8,000만−6,000만 − 250만) × 30% + 장기 8,000만 × 20% = 21,250,000
 *   이월과세(증여자 2015-01-01 @20,000, A 이익 1.6억): 1,750만 × 30% + 1.6억 × 20% = 37,250,000
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import type { AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { majorForm, post } from "./carryover-route-fixture";

const lot = (o: Partial<AcquisitionLotForm>): AcquisitionLotForm => ({ ...createEmptyAcquisitionLot(), ...o });

const ITEM: Partial<StockTransferFormData> = {
  acquisitionDate: "2026-01-05",
  transferDate: "2026-06-01",
  shareCount: "1000",
  perShareAcquisitionPrice: "100000",
  perShareTransferPrice: "180000",
};
const S = majorForm(ITEM);
const B = majorForm({ ...ITEM, perShareAcquisitionPrice: "180000", perShareTransferPrice: "120000" });

const INHERIT = { acquisitionCause: "inheritance" as const, decedentAcquisitionDate: "2012-01-01" };
const CARRY = {
  acquisitionCause: "carryover_gift" as const,
  donorAcquisitionDate: "2015-01-01",
  donorRelation: "spouse" as const,
  donorAcquisitionPrice: "20000",
};
const oneLot = (cause: Partial<AcquisitionLotForm>) =>
  lot({ id: "a", acquisitionDate: "2026-01-05", shareCount: "1000", perShareAcquisitionPrice: "100000", ...cause });

/** 일자별 다건 — 1단계 값은 남아 있고 매수 건을 입력했다 */
const lotsForm = (item: Partial<StockTransferFormData>, lots: AcquisitionLotForm[]) =>
  majorForm({ ...ITEM, ...item, acquisitionActualInputMode: "lots", costAllocationMethod: "fifo", acquisitionLots: lots });

const aggregate = (forms: StockTransferFormData[]) =>
  post({ items: forms.map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" });

describe("R1 — 다종목 통산: 일자별 다건 1행 = 단건", () => {
  it.each([
    ["상속", INHERIT, 21_250_000, 173],
    ["이월과세", CARRY, 37_250_000, 137],
  ] as const)("%s 매수 건(장기)", async (_l, cause, tax, months) => {
    const single = await aggregate([majorForm({ ...ITEM, ...cause }), S, B]);
    expect(single.totalCalculatedTax).toBe(tax);
    const lots = await aggregate([lotsForm(cause, [oneLot(cause)]), S, B]);
    expect(lots.totalCalculatedTax).toBe(tax);
    const a = lots.items[0];
    expect(a.isShortTermHolding).toBe(false);
    expect(a.lotHoldingMix).toBe("long");
    expect(a.holdingPeriodMonths).toBe(months);
    expect(a.appliedRules).not.toContain("단기30%");
  });
});

describe("R1 — 보유기간 표시 세 경우", () => {
  const p = (id: string, date: string) =>
    lot({ id, acquisitionDate: date, shareCount: "500", perShareAcquisitionPrice: "100000" });
  const run = (item: Partial<StockTransferFormData>, lots: AcquisitionLotForm[]) =>
    post(buildStockTransferApiBody(lotsForm(item, lots)));

  it("전부 단기 — 1단계에 남은 장기 취득일을 쓰지 않는다", async () => {
    const r = await run({ acquisitionDate: "2020-01-01" }, [p("x", "2026-01-05"), p("y", "2026-02-05")]);
    expect(r.lotHoldingMix).toBe("short");
    expect(r.isShortTermHolding).toBe(true);
    expect(r.holdingPeriodMonths).toBe(4); // 2026-01-05 → 06-01
    expect(r.appliedRules).toContain("단기30%");
    expect(r.calculatedTax).toBe(23_250_000); // (8,000만 − 250만) × 30%
  });

  it("전부 장기 — 1단계에 남은 단기 취득일을 쓰지 않는다", async () => {
    const r = await run({ acquisitionDate: "2026-01-05" }, [p("x", "2020-01-05"), p("y", "2021-01-05")]);
    expect(r.lotHoldingMix).toBe("long");
    expect(r.isShortTermHolding).toBe(false);
    expect(r.holdingPeriodMonths).toBe(76); // 2020-01-05 → 2026-06-01
    expect(r.appliedRules).not.toContain("단기30%");
    expect(r.calculatedTax).toBe(15_500_000); // (8,000만 − 250만) × 20%
  });

  it("혼합 — 종목 단위 「단기보유」는 아니고, 30% 적용 표시는 남는다", async () => {
    const r = await run({}, [p("x", "2020-01-05"), p("y", "2026-01-05")]);
    expect(r.lotHoldingMix).toBe("mixed");
    expect(r.isShortTermHolding).toBe(false);
    expect(r.holdingPeriodMonths).toBe(76); // 가장 오래 보유한 매수 건
    expect(r.appliedRules).toContain("단기30%");
  });
});
