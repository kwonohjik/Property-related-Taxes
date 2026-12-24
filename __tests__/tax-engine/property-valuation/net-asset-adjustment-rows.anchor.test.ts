/**
 * 순자산가액 ⑤~⑰ 칸별 행 단위 입력 · ④ 유상감자(음수) — docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.2
 *
 * 행이 없으면 종전과 같은 값, 행이 있으면 (금액 − 넣지 않는 금액) 합. L-7 = 서면4팀-785(2004.6.3.) 숫자.
 */
import { describe, expect, it } from "vitest";
import { calcNetAssetTotal } from "@/lib/tax-engine/property-valuation/net-asset-calc";
import {
  NET_ASSET_ADJUSTMENT_CELLS,
  withResolvedNetAssetRows,
  type NetAssetAdjustmentCell,
  type NetAssetAdjustmentRow,
} from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import {
  BESSHI_P2_ASSET_ROWS,
  BESSHI_P2_LIABILITY_ROWS,
  sumNetAssetRows,
} from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const raw = (patch: Partial<UnlistedNetAssetCalculation> = {}): UnlistedNetAssetCalculation => ({
  bsTotalAssets: 2_000_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
  otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 1_000_000_000,
  corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
  otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  ...patch,
});
let seq = 0;
const row = (cell: NetAssetAdjustmentCell, amount: number, excludedAmount?: number): NetAssetAdjustmentRow => ({
  rowId: `r${++seq}`, cell, accountName: "과목", amount, excludedAmount,
});
const net = (r: UnlistedNetAssetCalculation) => calcNetAssetTotal(r).netAssetBeforeGoodwill;

describe("행 합 = 총액 입력", () => {
  for (const cell of NET_ASSET_ADJUSTMENT_CELLS)
    it(`${cell} — 행 3억·5천만(2천만 제외) = 총액 3.3억`, () => {
      const byRows = calcNetAssetTotal(raw({ adjustmentRows: [row(cell, 300_000_000), row(cell, 50_000_000, 20_000_000)] }));
      expect(byRows).toEqual(calcNetAssetTotal(raw({ [cell]: 330_000_000 })));
      expect(byRows).not.toEqual(calcNetAssetTotal(raw()));
    });

  it("행이 있는 칸은 총액 필드를 읽지 않고, 다른 칸의 총액은 그대로 쓴다", () => {
    const r = raw({ corporateTaxPayable: 999, localIncomeTax: 10_000_000, adjustmentRows: [row("corporateTaxPayable", 100_000_000)] });
    expect(net(r)).toBe(1_000_000_000 - 110_000_000);
  });

  it("행이 없거나 빈 배열이면 종전과 같다", () => {
    const r = raw({ allowanceExcluded: 7, prepaidExpenses: 5 });
    expect(calcNetAssetTotal({ ...r, adjustmentRows: [] })).toEqual(calcNetAssetTotal(r));
  });
});

describe("회신·서식 숫자", () => {
  it("L-7 퇴직급여 — 충당금 10,000(차감 전) · 추계액 10,000 · 재무상태표 순액 4,000 → 부채 4,000", () => {
    const r = raw({
      bsTotalAssets: 0, bsTotalLiabilities: 4_000,
      adjustmentRows: [row("retirementProvision", 7_000), row("retirementProvision", 3_000), row("allowanceExcluded", 10_000)],
    });
    expect(calcNetAssetTotal(r).totalLiabilities).toBe(4_000);
  });

  it("비용으로 확정된 충당금 1억 — ⑰에서 넣지 않는 금액으로 적으면 부채에 그대로 남는다", () => {
    expect(net(raw({ adjustmentRows: [row("allowanceExcluded", 100_000_000, 100_000_000)] }))).toBe(1_000_000_000);
    expect(net(raw({ adjustmentRows: [row("allowanceExcluded", 300_000_000, 100_000_000)] }))).toBe(1_200_000_000);
  });

  it("④ 유상감자는 음수로 자산에서 빠진다", () => {
    expect(net(raw({ paidInCapitalIncrease: -200_000_000 }))).toBe(800_000_000);
  });
});

it("입력표·별지 화면·PDF가 쓰는 해석 함수 = 엔진 소계 (③ 행 + ⑤~⑰ 행을 함께 쓴 경우)", () => {
  const r = raw({
    corpTaxReservedRows: [
      { rowId: "a", accountName: "x", endingBalance: -30_000_000, treatment: "included" },
      { rowId: "b", accountName: "y", endingBalance: 50_000_000, treatment: "excluded_allowance" },
    ],
    adjustmentRows: NET_ASSET_ADJUSTMENT_CELLS.map((c, i) => row(c, (i + 2) * 11_000_000, i === 6 ? undefined : 1_000_000)),
  });
  const eff = withResolvedNetAssetRows(r);
  const engine = calcNetAssetTotal(r);
  expect(sumNetAssetRows(BESSHI_P2_ASSET_ROWS, eff)).toBe(engine.totalAssets);
  expect(sumNetAssetRows(BESSHI_P2_LIABILITY_ROWS, eff)).toBe(engine.totalLiabilities);
  expect(calcNetAssetTotal(eff)).toEqual(engine);
});
