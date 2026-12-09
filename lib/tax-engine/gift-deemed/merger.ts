/** (7) 합병에 따른 이익의 증여 (§38) — 주식교부(§28③1) / 주식 외 재산 교부(§28③2) */
import { GIFT } from "../legal-codes";
import { applyRate, safeMultiply, safeMultiplyThenDivide } from "../tax-utils";
import { calcMergerMatrix } from "./merger-matrix";
import { sameClauseAggregate } from "./same-clause-43-2";
import { resolveMajorShareholderEcho, resolveMergedPrice, resolveSplitOvervalued } from "./merger-valuation";
import { MERGER_DIVIDEND_ALL_TAXED_REASON } from "./merger-valuation";
import { MERGER_NOT_RELATED_REASON } from "./merger-valuation";
import { mergerDividendDeduction } from "./merger-valuation";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { DeemedGiftResult, MergerInput } from "./types";

const ABSOLUTE_THRESHOLD = 300_000_000;
/** 영 §32의4 3호 — 「합병에 따른 이익」 전체가 한 단위(호 구분 없음) */
const AGG_LABELS = { amount: "3억", unit: "합병" };

export function calcMergerGift(input: MergerInput): DeemedGiftResult {
  if (input.isRelatedCompany === false) return notRelatedMerger(); // 과세요건 §38① — 산식에 들어가기 전
  // §28⑦ 분할합병: 분할사업부문 합병직전 1주평가로 overvaluedSharePrice 대체(단일 정규화 지점)
  const norm = input.isSplitMerger
    ? { ...input, overvaluedSharePrice: resolveSplitOvervalued(input) }
    : input;
  if (norm.shareholders) return calcMergerMatrix(norm); // Phase B: 주주 매트릭스
  return (norm.caseType ?? "stock") === "non_stock" ? mergerNonStock(norm) : mergerStock(norm);
}

function notRelatedMerger(): DeemedGiftResult {
  return {
    type: "merger",
    applied: false,
    deemedGiftValue: 0,
    breakdown: [{ label: "특수관계 법인 간 합병이 아님", amount: 0, lawRef: GIFT.MERGER_RELATED_COMPANY }],
    exclusionReason: MERGER_NOT_RELATED_REASON,
    legalBasis: GIFT.MERGER,
  };
}

/** 「상증법」§4의2③ 의제배당 차감 행 — 차감이 없으면 없음 */
function dividendRows(deducted: number): CalculationStep[] {
  return deducted > 0
    ? [{ label: "의제배당 과세분 (차감)", amount: deducted, lawRef: GIFT.MERGER_DEEMED_DIVIDEND, note: `소득세가 과세되는 몫은 증여재산에서 제외 (${GIFT.DONEE_INCOME_OR_CORP_TAXED})` }]
    : [];
}

/** §28③1 주식교부 */
function mergerStock(input: MergerInput): DeemedGiftResult {
  const { mergedSharePrice, computedSimpleAvg } = resolveMergedPrice(input); // §28⑤ direct/auto
  const { overvaluedSharePrice, majorShares } = input;
  const preMergerShares = input.preMergerShares ?? 0;
  const exchangedShares = input.exchangedShares ?? 0;

  // ㉯ = 과대평가 1주평가 × (합병 전 주식수 ÷ 교부 주식수)
  const adjustedOvervalued =
    exchangedShares > 0 ? safeMultiplyThenDivide(overvaluedSharePrice, preMergerShares, exchangedShares) : 0;
  const perShareGain = mergedSharePrice - adjustedOvervalued;
  const gain = perShareGain > 0 ? safeMultiply(perShareGain, majorShares) : 0;
  // §28④1 min(평가 30%, 3억) = 「비율 leg(건별) OR 3억 leg(§43² 1년 합산)」
  const ratioThreshold = applyRate(safeMultiply(mergedSharePrice, majorShares), 0.3);
  const threshold = Math.min(ratioThreshold, ABSOLUTE_THRESHOLD);
  const agg = sameClauseAggregate(input.giftDate, input.priorSameClauseGains, gain, AGG_LABELS);
  const meets = gain > 0 && (gain >= ratioThreshold || agg.total >= ABSOLUTE_THRESHOLD); // 차감 전 이익으로 판정
  const deducted = meets ? mergerDividendDeduction(gain, input.deemedDividendAmount) : 0;
  const applied = meets && gain - deducted > 0;
  const value = applied ? gain - deducted : 0;

  const breakdown: CalculationStep[] = [
    {
      label: "합병 후 1주당 평가가액",
      amount: mergedSharePrice,
      lawRef: computedSimpleAvg !== undefined ? GIFT.MERGER_VALUATION : GIFT.MERGER,
    },
    { label: "과대평가법인 1주당 평가가액 (합병전÷교부 비율 조정)", amount: adjustedOvervalued },
    { label: "1주당 이익", amount: perShareGain },
    { label: "대주주등 교부 주식수", amount: majorShares },
    ...dividendRows(deducted),
    { label: "증여재산가액", amount: value, lawRef: GIFT.MERGER, note: "§38 주식교부" },
    ...(agg.row ? [agg.row] : []),
  ];
  const isMajor = resolveMajorShareholderEcho(input);
  return {
    type: "merger",
    applied,
    deemedGiftValue: value,
    breakdown,
    exclusionReason: applied ? undefined : meets ? MERGER_DIVIDEND_ALL_TAXED_REASON : "이익이 기준금액(합병후평가 30%·3억 중 적은 금액) 미만",
    legalBasis: GIFT.MERGER,
    thresholdEcho: {
      gain,
      threshold,
      ...(computedSimpleAvg !== undefined && { computedMergedPrice: computedSimpleAvg }),
      ...(isMajor !== undefined && { isMajorShareholder: isMajor }),
    },
  };
}

/** §28③2 주식 외 재산 교부 (평가액이 액면 미달, 평가 초과 지급 한정) */
function mergerNonStock(input: MergerInput): DeemedGiftResult {
  const face = input.faceValue ?? 0;
  const consideration = input.mergeConsideration ?? face;
  const base = Math.min(face, consideration); // 액면가(대가가 액면 미달 시 대가)
  const { overvaluedSharePrice, majorShares } = input;
  const perShareGain = base - overvaluedSharePrice;
  const gain = perShareGain > 0 ? safeMultiply(perShareGain, majorShares) : 0;
  const threshold = ABSOLUTE_THRESHOLD; // §28④2 = 3억
  const agg = sameClauseAggregate(input.giftDate, input.priorSameClauseGains, gain, AGG_LABELS);
  const meets = gain > 0 && agg.total >= threshold;
  const deducted = meets ? mergerDividendDeduction(gain, input.deemedDividendAmount) : 0;
  const applied = meets && gain - deducted > 0;
  const value = applied ? gain - deducted : 0;

  const breakdown: CalculationStep[] = [
    { label: "액면가액 (대가가 액면 미달 시 대가)", amount: base, lawRef: GIFT.MERGER },
    { label: "합병당사법인 1주당 평가가액", amount: overvaluedSharePrice },
    { label: "1주당 이익", amount: perShareGain },
    { label: "대주주등 주식수", amount: majorShares },
    ...dividendRows(deducted),
    { label: "증여재산가액", amount: value, lawRef: GIFT.MERGER, note: "§38 주식 외 재산 교부 (§28③2)" },
    ...(agg.row ? [agg.row] : []),
  ];
  return {
    type: "merger",
    applied,
    deemedGiftValue: value,
    breakdown,
    exclusionReason: applied ? undefined : meets ? MERGER_DIVIDEND_ALL_TAXED_REASON : "이익이 기준금액(3억) 미만",
    legalBasis: GIFT.MERGER,
    thresholdEcho: { gain, threshold },
  };
}
