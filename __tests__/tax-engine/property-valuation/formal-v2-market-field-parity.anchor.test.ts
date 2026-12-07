/**
 * 정식평가(V2) 비상장주식 × 시가류 칸(시가·감정가액·매매사례가액·기준시가) — 세 경로 일치 + ⑫ 차단 (2026-12-07).
 *
 * 종전: 엔진(evaluateAllEstateItems)은 V2만 보고(1,363,155,000), 화면 합계(computeEffectiveValuation)·공제 추천
 *   (resolveEstateItemValue)은 시가 300,000,000을 썼다 — V2 최대주주면 엔진 1,635,785,000 vs 화면 300,000,000.
 * 사용자 결정(2026-12-07): 함께 오면 API(⑫)에서 거절, 세 경로는 모두 정식평가값. 화면으로는 못 만드는 조합이다
 *   (주식은 별도 편집 창 · 재산 종류 변경 목록에 주식 없음) → ⑧은 두지 않는다.
 */
import { describe, expect, it } from "vitest";
import { toDate } from "@/lib/api/date-coerce";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { estateItemSchema } from "@/lib/validators/property-valuation-input";
import { FORMAL_V2_MARKET_FIELD_MESSAGE } from "@/lib/tax-engine/valuation/unlisted-display-mode";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const d = (s: string) => toDate(s, "anchor");
const DATE = "2025-03-01";
const V2: UnlistedStockValuationInput = {
  corpName: "㈜비상장",
  businessStartDate: d("2000-01-01"),
  evaluationDate: d(DATE),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 5_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2024", fiscalYearEndDate: d("2024-12-31"), taxableIncome: 500_000_000 },
    { fiscalYearLabel: "2023", fiscalYearEndDate: d("2023-12-31"), taxableIncome: 300_000_000 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: d("2022-12-31"), taxableIncome: 100_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 1_000_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "large",
};
const formal = (extra: Partial<EstateItem> = {}, v2: Partial<UnlistedStockValuationInput> = {}): EstateItem =>
  ({
    id: "u", category: "unlisted_stock", name: "비상장", unlistedValuationMode: "formal",
    unlistedStockValuationV2: { ...V2, ...v2 }, ...extra,
  }) as unknown as EstateItem;
const three = (item: EstateItem) => [
  resolveEstateItemValue(item, DATE),
  computeEffectiveValuation(item, DATE),
  evaluateAllEstateItems([item], DATE)[0].valuatedAmount,
];
const FIELDS = ["marketValue", "appraisedValue", "similarSalesValue", "standardPrice"] as const;

describe("세 경로 = 정식평가값", () => {
  it("시가류 없음 기준값 1,363,155,000", () => {
    expect(three(formal())).toEqual([1_363_155_000, 1_363_155_000, 1_363_155_000]);
  });
  it.each(FIELDS)("%s 300,000,000이 남아 있어도 세 경로 모두 1,363,155,000", (k) => {
    expect(three(formal({ [k]: 300_000_000 }))).toEqual([1_363_155_000, 1_363_155_000, 1_363_155_000]);
  });
  it("V2 최대주주(대기업 20%) + 시가 — 세 경로 모두 1,635,785,000 (item 수준 최대주주 칸도 무시)", () => {
    const item = formal({ marketValue: 300_000_000, isMaxShareholder: true } as Partial<EstateItem>, { isMaxShareholder: true });
    expect(three(item)).toEqual([1_635_785_000, 1_635_785_000, 1_635_785_000]);
  });
});

describe("⑫ 차단 — 정식평가 + 시가류", () => {
  const wire = (item: EstateItem) => JSON.parse(JSON.stringify(item));
  it.each(FIELDS)("%s > 0 → 그 칸 경로로 400", (k) => {
    const r = estateItemSchema.safeParse(wire(formal({ [k]: 300_000_000 })));
    expect(r.success).toBe(false);
    const issue = !r.success ? r.error.issues.find((i) => i.path.join(".") === k) : undefined;
    expect(issue?.message).toBe(FORMAL_V2_MARKET_FIELD_MESSAGE);
  });
  it("시가류 없음·0원 → 통과", () => {
    expect(estateItemSchema.safeParse(wire(formal())).success).toBe(true);
    expect(estateItemSchema.safeParse(wire(formal({ marketValue: 0 }))).success).toBe(true);
  });
  it("간편평가(V1) + 시가 → 막지 않고 시가로 평가(종전 그대로 · V2 객체가 남아 있어도)", () => {
    const v1 = {
      id: "v", category: "unlisted_stock", name: "간편", unlistedValuationMode: "simple",
      unlistedStockData: { totalShares: 10_000, ownedShares: 5_000, netIncomePerShare: [0, 0, 0], netAssetPerShare: 0 },
      unlistedStockValuationV2: V2, marketValue: 300_000_000,
    } as unknown as EstateItem;
    expect(estateItemSchema.safeParse(wire(v1)).error?.issues.map((i) => i.path.join(".")) ?? []).not.toContain("marketValue");
    expect(evaluateAllEstateItems([v1], DATE)[0].valuatedAmount).toBe(300_000_000);
    expect(resolveEstateItemValue(v1, DATE)).toBe(300_000_000);
  });
});
