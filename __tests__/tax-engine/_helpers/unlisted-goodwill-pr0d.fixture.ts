/**
 * PR-0d 영업권 보완 anchor 공용 입력 — U-10 A1 사례(section-54-4-2-business-period.anchor.test.ts의 base)와 같은 숫자.
 *
 * 발행 10,000 · 보유 5,000 · 자산 10억 · 부채 0 · 순손익 5억·3억·0 · 대기업·최대주주 아님.
 *   가. 가중평균 (5억×3 + 3억×2 + 0×1) ÷ 6 = 350,000,000
 *   나. 175,000,000 · 다. 1,000,000,000 · 마. 100,000,000 · 초과이익 75,000,000
 *   사. Σ floor(75,000,000 ÷ 1.1ⁿ, n=1..5) = 68,181,818 + 61,983,471 + 56,348,610 + 51,226,009 + 46,569,099 = 284,309,007
 * 영업권 합산 ③ 1,284,309,007 → ④ 128,430 · 빼면 ④ 100,000.
 */
import type {
  UnlistedGoodwillInputs,
  UnlistedNetAssetOnlyReason,
  UnlistedStockValuationInput,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const d = (s: string) => new Date(s);

export function goodwillBase(opts: {
  businessStartDate?: string;
  evaluationDate: string;
  reason?: UnlistedNetAssetOnlyReason;
  incomes?: [number, number, number];
  goodwillInputs?: UnlistedGoodwillInputs;
  continuousLoss?: boolean;
}): UnlistedStockValuationInput {
  const evalYear = Number(opts.evaluationDate.slice(0, 4));
  const fyEnd = (y: number) => d(`${y}-12-31`);
  const y1 = opts.evaluationDate.slice(5) === "12-31" ? evalYear : evalYear - 1;
  const [i1, i2, i3] = opts.incomes ?? [500_000_000, 300_000_000, 0];
  return {
    corpName: "㈜전환",
    businessStartDate: opts.businessStartDate ? d(opts.businessStartDate) : undefined,
    evaluationDate: d(opts.evaluationDate),
    faceValuePerShare: 5_000,
    totalShares: 10_000,
    ownedShares: 5_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: `${y1}`, fiscalYearEndDate: fyEnd(y1), taxableIncome: i1 },
      { fiscalYearLabel: `${y1 - 1}`, fiscalYearEndDate: fyEnd(y1 - 1), taxableIncome: i2 },
      { fiscalYearLabel: `${y1 - 2}`, fiscalYearEndDate: fyEnd(y1 - 2), taxableIncome: i3 },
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
    isContinuousLossLastThreeYears: opts.continuousLoss ?? false,
    capitalizationRate: 0.10,
    isMaxShareholder: false,
    companySize: "large",
    netAssetOnlyReason: opts.reason,
    goodwillInputs: opts.goodwillInputs,
  };
}

export const goodwillItem = (v2: UnlistedStockValuationInput): EstateItem =>
  ({
    id: "gw",
    category: "unlisted_stock",
    name: "전환법인",
    unlistedValuationMode: "formal",
    unlistedStockValuationV2: v2,
  }) as unknown as EstateItem;
