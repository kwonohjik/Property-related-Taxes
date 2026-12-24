/**
 * 상증령 §54④ 사유 미선택 — ⑧·평가 도구·⑫가 같은 판정·같은 문구인지, ⑫가 새 필드를 지우지 않는지, 이력 왕복.
 * docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.3·§6
 */
import { describe, expect, it } from "vitest";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import { candidateToUnlistedStockInput } from "@/lib/calc/unlisted-stock-valuation-lookup";
import type { UnlistedStockCandidate } from "@/lib/calc/unlisted-stock-valuation-lookup";
import { NET_ASSET_ONLY_REASON_REQUIRED_MESSAGE as REQUIRED } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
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

const GRID: { name: string; patch: Partial<UnlistedStockValuationInput>; blocked: boolean }[] = [
  { name: "끔", patch: {}, blocked: false },
  { name: "켰지만 미선택", patch: { netAssetOnlyReasons: [] }, blocked: true },
  { name: "미선택 + 옛 단일 값이 남음 → 배열이 정본", patch: { netAssetOnlyReasons: [], netAssetOnlyReason: "lt3y" }, blocked: true },
  { name: "미선택 + 사업개시 3년 미만", patch: { netAssetOnlyReasons: [], businessStartDate: new Date("2025-01-01") }, blocked: false },
  { name: "둘 선택", patch: { netAssetOnlyReasons: ["real_estate_80", "remaining_3y"] }, blocked: false },
  { name: "옛 단일 값", patch: { netAssetOnlyReason: "remaining_3y" }, blocked: false },
];

describe("⑧↔도구↔⑫ — §54④ 사유 미선택", () => {
  for (const c of GRID)
    it(c.name, () => {
      const input = v2(c.patch);
      const fe8 = c.blocked ? `비상장주식 "A" — ${REQUIRED}` : null;
      expect(validateUnlistedStockV2(item(input), { evaluationDateFallback: DATE })).toBe(fe8);
      expect(buildStockValuationResult([item(input)], DATE).errors.map((e) => e.message)).toEqual(fe8 ? [fe8] : []);
      const zod = unlistedStockValuationV2Schema.safeParse(input);
      const issues = zod.success ? [] : zod.error.issues.map((i) => [i.path.join("."), i.message]);
      expect(issues).toEqual(c.blocked ? [["netAssetOnlyReasons", REQUIRED]] : []);
      if (zod.success) expect(zod.data.netAssetOnlyReasons).toEqual(c.patch.netAssetOnlyReasons);
    });
});

describe("이력 불러오기 — 두 필드를 함께 쓴다", () => {
  const load = (patch: Partial<UnlistedStockValuationInput>) =>
    candidateToUnlistedStockInput({ fullInput: v2(patch) } as unknown as UnlistedStockCandidate);
  it("옛 단일 값은 배열로 옮긴다", () => {
    const p = load({ netAssetOnlyReason: "remaining_3y" });
    expect(p.netAssetOnlyReasons).toEqual(["remaining_3y"]);
    expect("netAssetOnlyReason" in p && p.netAssetOnlyReason === undefined).toBe(true);
  });
  it("사유가 없는 이력은 폼에 남은 사유를 지운다", () => {
    const p = load({});
    expect("netAssetOnlyReasons" in p && p.netAssetOnlyReasons === undefined).toBe(true);
  });
});
