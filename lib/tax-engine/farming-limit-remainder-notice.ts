/**
 * 자경농지 감면(조특법 §69)과 수용 감면(§77)을 함께 고른 자산 — §133 한도로 §69 감면이 깎이면 남은 부분에 §77을 적용할 수 있다는 회신을 알린다.
 *
 * 계산은 자산마다 감면 하나만 적용한다(§127⑦ 본문 — `transfer-reduction-choice.ts`). 단서의 «남은 부분»은 계산하지 않고 확인 필요로 고지한다.
 * 회신: 서면인터넷방문상담5팀-3235(2007.12.14.)는 §133 한도 때문에 §69로 감면받지 못한 산출세액에 상당하는 소득에 §77을 적용한다고 답했고,
 * 서면-2025-법규재산-2067(2025.11.26.)은 1필지 농지에도 단서가 적용되고 한도는 감면규정별로 따로 적용한다고 답했다.
 * 세액은 읽기만 하고 바꾸지 않는다. 입력 화면도 같은 문장을 쓴다.
 */
import { applyAnnualLimits, applyFiveYearLimits, buildLimitGroups, type PriorReductionRecord } from "./aggregate-reduction-limits";
import { TRANSFER } from "./legal-codes/transfer";
import { safeMultiplyThenDivide } from "./tax-utils";
import type { Amendment2027Notice } from "./data/amendment-2027-notice";
import type { TransferTaxResult } from "./types/transfer-result.types";

export const FARMING_LIMIT_REMAINDER_RULING =
  "한도(조특법 §133) 때문에 자경농지 감면(조특법 §69)을 받지 못한 부분에는 수용 감면(조특법 §77)을 적용할 수 있다는 국세청 회신이 있습니다" +
  "(서면인터넷방문상담5팀-3235, 2007.12.14. · 같은 취지 서면-2025-법규재산-2067, 2025.11.26.). ";

type Judged = Pick<TransferTaxResult, "reductionTypeApplied" | "publicExpropriationDetail" | "selfFarmingReductionDetail">;

const isFarmingType = (type: string | undefined): boolean => type?.startsWith("self_farming") === true;

/** §69를 적용했고 §77도 요건을 채운 자산인가 — §77을 고르지 않았거나 요건을 채우지 못했으면 남은 부분에 적용할 감면이 없다. */
const isFarmingWithExpropriation = (r: Judged): boolean => isFarmingType(r.reductionTypeApplied) && r.publicExpropriationDetail?.isEligible === true;

/** §77을 적용했고 §69도 요건을 채운 자산인가 */
export const isExpropriationWithFarming = (r: Judged): boolean =>
  r.reductionTypeApplied === "public_expropriation" && r.selfFarmingReductionDetail?.qualifies === true && r.selfFarmingReductionDetail.reducibleIncome > 0;

const noticeOf = (before: string, after: string): Amendment2027Notice => ({
  id: "farming_limit_remainder",
  tag: "확인 필요",
  label: "자경농지 감면 한도를 넘은 부분",
  text: `${before} ${FARMING_LIMIT_REMAINDER_RULING}${after} 신고 전에 확인하세요.`,
  legalBasis: `${TRANSFER.REDUCTION_OVERLAP_EXCLUSION} 단서`,
});
const FARMING_APPLIED = noticeOf("자경농지 감면이 한도에 걸려 줄었습니다.", "이 계산은 자산마다 감면 하나만 적용해 그 부분의 수용 감면을 넣지 않았으므로,");
const EXPROPRIATION_APPLIED = noticeOf(
  "자경농지 감면은 한도 때문에 일부만 받을 수 있어 수용 감면만 적용했습니다.",
  "이 계산은 자산마다 감면 하나만 적용해 남은 한도만큼의 자경농지 감면을 넣지 않았으므로,",
);

/**
 * §77을 적용한 자산이 §69를 골랐다면 한도에 걸려 **일부만** 감면받는가.
 * 이 신고에서 이미 적용한 감면을 먼저 뺀 한도로 본다. 받을 금액이 0이면 회신대로 해도 자산 전체에 §77이라 이 계산과 같다.
 */
function isFarmingPartlyLimited(farmingBeforeLimit: number, applied: readonly { type: string; amount: number }[], transferYear: number, priorUsage: readonly PriorReductionRecord[]): boolean {
  const type = "self_farming";
  const groups = buildLimitGroups(transferYear);
  const usage: PriorReductionRecord[] = [...priorUsage, ...applied.map((a) => ({ ...a, year: transferYear, earlierInSamePeriod: true as const }))];
  const annual = applyAnnualLimits(new Map([[type, farmingBeforeLimit]]), groups, undefined, usage).cappedByType;
  const available = applyFiveYearLimits(annual, usage, transferYear, groups).fiveYearCappedByType.get(type) ?? 0;
  return available > 0 && available < farmingBeforeLimit;
}

/** 단건 — 한도 전 감면세액은 산출세액 × 감면대상소득 ÷ 과세표준이다. 적용한 감면세액이 그보다 작으면 한도에 걸린 것이다. */
export function farmingLimitRemainderNotices(
  r: Judged & Pick<TransferTaxResult, "calculatedTax" | "taxBase" | "reducibleIncome" | "reductionAmount">,
  transferYear: number,
  priorUsage: readonly PriorReductionRecord[],
): Amendment2027Notice[] {
  if (r.taxBase <= 0) return [];
  const beforeLimit = (income: number) => Math.min(r.calculatedTax, safeMultiplyThenDivide(r.calculatedTax, income, r.taxBase));
  if (isFarmingWithExpropriation(r)) return r.reductionAmount < beforeLimit(r.reducibleIncome ?? 0) ? [FARMING_APPLIED] : [];
  if (!isExpropriationWithFarming(r)) return [];
  const applied = [{ type: r.reductionTypeApplied!, amount: r.reductionAmount }];
  return isFarmingPartlyLimited(beforeLimit(r.selfFarmingReductionDetail!.reducibleIncome), applied, transferYear, priorUsage) ? [EXPROPRIATION_APPLIED] : [];
}

type Breakdown = readonly { type: string; rawAggregateReduction: number; cappedAggregateReduction: number }[];
const farmingBeforeLimitOf = (breakdown: Breakdown): number => breakdown.filter((b) => isFarmingType(b.type)).reduce((s, b) => s + b.rawAggregateReduction, 0);

/** 신고 전체 — 한도는 감면 유형별 합계에 걸린다. */
export function aggregateFarmingLimitRemainderNotices(
  records: readonly { result: Judged }[],
  breakdown: Breakdown,
  /** {@link isExpropriationWithFarming} 자산에 §69를 적용했을 때의 유형별 감면 — 그런 자산이 있을 때만 부른다 */
  breakdownWithFarming: () => Breakdown,
  transferYear: number,
  priorUsage: readonly PriorReductionRecord[],
): Amendment2027Notice[] {
  const capped = new Set(breakdown.filter((b) => b.cappedAggregateReduction < b.rawAggregateReduction).map((b) => b.type));
  if (records.some(({ result }) => isFarmingWithExpropriation(result) && capped.has(result.reductionTypeApplied!))) return [FARMING_APPLIED];
  if (!records.some(({ result }) => isExpropriationWithFarming(result))) return [];
  const beforeLimit = farmingBeforeLimitOf(breakdownWithFarming()) - farmingBeforeLimitOf(breakdown);
  const applied = breakdown.map((b) => ({ type: b.type, amount: b.cappedAggregateReduction }));
  return isFarmingPartlyLimited(beforeLimit, applied, transferYear, priorUsage) ? [EXPROPRIATION_APPLIED] : [];
}
