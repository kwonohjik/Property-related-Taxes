/**
 * 순자산 ⑤~⑰ 행 단위 입력 — ⑧·평가 도구·⑫가 같은 판정·같은 문구인지, ⑫가 새 필드를 지우지 않는지.
 * docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.2·§6
 */
import { describe, expect, it } from "vitest";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import * as M from "@/lib/calc/net-asset-adjustment-validate";
import type { NetAssetAdjustmentRow } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const DATE = "2026-06-30";
function v2(patch: Partial<UnlistedStockValuationInput>): UnlistedStockValuationInput {
  const fy = (y: number) => ({ fiscalYearLabel: String(y), fiscalYearEndDate: new Date(`${y}-12-31`), taxableIncome: 0 });
  return {
    corpName: "A법인", businessStartDate: new Date("1990-01-01"), evaluationDate: new Date(DATE),
    faceValuePerShare: 5_000, totalShares: 100_000, ownedShares: 10_000, isRealEstateHeavy: false,
    fiscalYears: [fy(2025), fy(2024), fy(2023)], capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 1_000_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
      otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0,
      farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0,
      reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false, capitalizationRate: 0.1, isMaxShareholder: false, companySize: "small",
    ...patch,
  };
}
const item = (input: UnlistedStockValuationInput) =>
  ({
    id: "u", category: "unlisted_stock", name: "A", unlistedValuationMode: "formal", unlistedStockValuationV2: input,
  }) as unknown as EstateItem;

const row = (patch: Partial<NetAssetAdjustmentRow> = {}): NetAssetAdjustmentRow => ({
  rowId: "r1", cell: "allowanceExcluded", accountName: "대손충당금", amount: 1_000, ...patch,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => row({ rowId: `r${i}` }));

/** where = ⑧ 문구의 행 위치 */
const GRID: { name: string; rows: NetAssetAdjustmentRow[]; path?: string; message?: string; where?: string }[] = [
  { name: "정상", rows: [row({ excludedAmount: 1_000 })] },
  { name: "과목 공백", rows: [row({ accountName: " " })], path: ".0.accountName", message: M.NET_ASSET_ADJUSTMENT_ACCOUNT_MISSING_MESSAGE, where: "⑰ 충당금 1번째 행: " },
  { name: "음수", rows: [row({ amount: -1 })], path: ".0.amount", message: M.NET_ASSET_ADJUSTMENT_AMOUNT_MESSAGE, where: '⑰ 충당금 1번째 행 "대손충당금": ' },
  { name: "정수 아님", rows: [row({ amount: 1.5 })], path: ".0.amount", message: M.NET_ASSET_ADJUSTMENT_AMOUNT_MESSAGE, where: '⑰ 충당금 1번째 행 "대손충당금": ' },
  { name: "제외액 음수", rows: [row({ excludedAmount: -1 })], path: ".0.excludedAmount", message: M.NET_ASSET_ADJUSTMENT_AMOUNT_MESSAGE, where: '⑰ 충당금 1번째 행 "대손충당금": ' },
  { name: "제외액 초과 — 다른 칸 행 다음", rows: [row({ rowId: "r0", cell: "corporateTaxPayable" }), row({ excludedAmount: 1_001 })], path: ".1.excludedAmount", message: M.NET_ASSET_ADJUSTMENT_EXCLUDED_OVER_MESSAGE, where: '⑰ 충당금 1번째 행 "대손충당금": ' },
  { name: "⑭에 제외액", rows: [row({ cell: "retirementProvision", excludedAmount: 1 })], path: ".0.excludedAmount", message: M.NET_ASSET_ADJUSTMENT_EXCLUDED_UNSUPPORTED_MESSAGE, where: '⑭ 퇴직급여 추계액 1번째 행 "대손충당금": ' },
  { name: "100행", rows: many(100) },
  { name: "101행", rows: many(101), path: "", message: M.NET_ASSET_ADJUSTMENT_ROWS_MAX_MESSAGE, where: "" },
];

describe("⑧↔도구↔⑫ — ⑤~⑰ 행 단위 입력", () => {
  for (const c of GRID)
    it(c.name, () => {
      const base = v2({});
      const input = { ...base, netAssetValueRaw: { ...base.netAssetValueRaw, adjustmentRows: c.rows } };
      const fe8 = c.message ? `비상장주식 "A" — ${c.where}${c.message}` : null;
      expect(validateUnlistedStockV2(item(input), { evaluationDateFallback: DATE })).toBe(fe8);
      expect(buildStockValuationResult([item(input)], DATE).errors.map((e) => e.message)).toEqual(fe8 ? [fe8] : []);
      const zod = unlistedStockValuationV2Schema.safeParse(input);
      const issues = zod.success ? [] : zod.error.issues.map((i) => [i.path.join("."), i.message]);
      expect(issues).toEqual(c.message ? [[`netAssetValueRaw.adjustmentRows${c.path}`, c.message]] : []);
      if (zod.success) expect(zod.data.netAssetValueRaw.adjustmentRows).toEqual(c.rows);
    });

  it("④ 음수(유상감자)는 세 곳 모두 통과", () => {
    const base = v2({});
    const input = { ...base, netAssetValueRaw: { ...base.netAssetValueRaw, paidInCapitalIncrease: -100_000_000 } };
    expect(validateUnlistedStockV2(item(input), { evaluationDateFallback: DATE })).toBeNull();
    expect(buildStockValuationResult([item(input)], DATE).errors).toEqual([]);
    expect(unlistedStockValuationV2Schema.safeParse(input).success).toBe(true);
  });
});
