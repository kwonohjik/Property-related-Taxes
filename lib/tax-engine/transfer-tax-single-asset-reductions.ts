/**
 * STEP 8 감면세액의 인자 조립 — `transfer-tax-finalize.ts`에서 분리(800줄 정책). STEP 7의 순서 선택도 같은 함수를 부른다.
 */
import { MIXED_INCOME_DEDUCTION_COMPUTED_IDS } from "./transfer-reductions/mixed-use-computed-ids";
import { calcReductions } from "./transfer-tax-rate-calc";
import { buildSplitReductionParts } from "./transfer-tax-split-reduction-parts";
import { reductionAcquisitionDatesOf, withAdoptedAcquisitionDates } from "./public-expropriation-reduction";
import type { FinalizeArgs } from "./transfer-tax-finalize";

/** STEP 8 감면세액 — 산출세액 하나에 대한 `calcReductions`. §104⑤ 감면 후 비교(`resolveTaxAfterReduction`)도 같은 인자로 부른다. */
export function singleAssetReductions(
  args: Pick<FinalizeArgs, "input" | "effectiveInput" | "parsedRates" | "taxableGain" | "longTermHoldingDeduction" | "basicDeduction" | "taxBase" | "splitDetailForRate">,
  taxResult: Pick<FinalizeArgs["taxResult"], "calculatedTax" | "splitPartDetail">,
) {
  const { input, parsedRates } = args;
  return calcReductions(
    taxResult.calculatedTax,
    // 겸용 토지 카드 — 차감형 감면은 STEP 4.6이 건물 취득일로 판정했다. 카드의 토지 취득일로 5년 이내 세액감면을 다시 판정하면 이중 혜택이 된다.
    input.reductionHouseAcquisitionDate ? input.reductions?.filter((r) => !MIXED_INCOME_DEDUCTION_COMPUTED_IDS.has(r.type)) : input.reductions,
    parsedRates.selfFarmingRules,
    input.newHousingDetails,
    parsedRates.newHousingMatrix,
    input.transferDate,
    // 양도소득금액 = 과세양도차익 − 장기보유특별공제 (§77 감면 소득 안분 기준)
    Math.max(0, args.taxableGain - args.longTermHoldingDeduction),
    args.basicDeduction,
    args.taxBase,
    input.acquisitionDate,
    input.standardPriceAtAcquisition,
    input.standardPriceAtTransfer,
    // Phase 2 (2026-06-11): §97의2·§97의5 시한 — 매매계약일 우선
    input.assetContractDate,
    input.isUnregistered,
    buildSplitReductionParts(withAdoptedAcquisitionDates(input, args.effectiveInput), args.splitDetailForRate, taxResult.splitPartDetail), // 5B — §77·§77의2·§77의3 취득 시기 토지·건물별 판정 · Q-F2c 감면 파트의 호
    reductionAcquisitionDatesOf(withAdoptedAcquisitionDates(input, args.effectiveInput)), // §77⑨·§77의3③ — 상속 = 피상속인 · 이월과세 적용 = 증여자 취득일(§77만)
    input.nonHeirBequest, // 수유자 — §69 피상속인 경작기간 미합산 · §77 불성립 고지
    undefined, // §97의5 감면대상 소득 — 이 경로는 합계 소득 그대로
    input.transferCause, // §77의2① 「시행자에게 양도」 요건의 대체값 (NBL2611-C11)
  );
}
