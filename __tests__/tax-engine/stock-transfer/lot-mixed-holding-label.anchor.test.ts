/**
 * anchor — 단기·장기 매수 건이 섞인 종목의 표시는 «세율이 보유기간으로 갈리는 종목»에만 쓴다
 *
 * §104①11호 가목 1)의 30%는 중소기업 외 법인의 대주주만 대상이다. 중소기업·비대주주는 섞여도 세율이 하나다.
 * 「단기30%」 배지는 단기분이 순이익으로 남아 30%가 실제로 쓰였을 때만 붙는다.
 */
import { describe, it, expect } from "vitest";
import { rateGroupLabel } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { buildRows, deriveColumns } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import { majorForm } from "./carryover-route-fixture";

const run = (longPrice: number, shortPrice: number, salePrice: number, o: Partial<StockTransferFormData> = {}) =>
  calculateStockTransferTax(
    buildEngineInput(
      coerceDates(
        buildStockTransferApiBody(
          majorForm({
            lotsMode: "split",
            acquisitionLots: [
              { ...createEmptyAcquisitionLot(), id: "l", acquisitionDate: "2023-01-10", shareCount: "1000", perShareAcquisitionPrice: String(longPrice) },
              { ...createEmptyAcquisitionLot(), id: "s", acquisitionDate: "2026-01-05", shareCount: "1000", perShareAcquisitionPrice: String(shortPrice) },
            ],
            transferLots: [{ id: "t", transferDate: "2026-06-01", shareCount: "2000", perShareTransferPrice: String(salePrice) }],
            ...o,
          }),
        ),
        [...STOCK_DATE_FIELDS],
      ),
    ),
  );
const row06 = (r: ReturnType<typeof run>) =>
  Object.values(buildRows(r, deriveColumns(r).columns).find((x) => x.label.startsWith("06."))!.values).find((v) => v !== null);

describe("혼합 표시", () => {
  it("비중소 대주주 혼합 → 일부 해당 · 단기30% 배지", () => {
    const r = run(100_000, 100_000, 180_000);
    expect(r.lotHoldingMix).toBe("mixed");
    expect(row06(r)).toBe("일부 해당 (단기·장기 혼합)");
    expect(r.appliedRules).toContain("단기30%");
  });

  it("단기분이 순차손이면 30%가 쓰이지 않아 배지가 없다 (세율 20%)", () => {
    const r = run(100_000, 240_000, 180_000);
    expect(r.appliedRate).toBe(0.2);
    expect(r.calculatedTax).toBe(3_500_000); // (8,000만 − 6,000만 − 250만) × 20%
    expect(r.appliedRules).not.toContain("단기30%");
  });

  it("중소기업 대주주 혼합 → 해당없음 · 누진 그룹 (차손이어도 같다)", () => {
    const gain = run(100_000, 100_000, 180_000, { isSmallMediumEnterprise: true });
    const loss = run(200_000, 200_000, 180_000, { isSmallMediumEnterprise: true });
    for (const r of [gain, loss]) {
      expect(r.lotHoldingMix).toBe("mixed");
      expect(row06(r)).toBe("해당없음");
      expect(rateGroupLabel(r)).toBe("20~25% 그룹 (대주주 누진)");
      expect(r.appliedRules).not.toContain("단기30%");
    }
  });
});
