/**
 * 증여세 메인 계산 엔진 (상증법 §31~§59)
 *
 * 계산 파이프라인 (Phase A — donor 식별자·§58 안분 한도·§57 한도 산식 적용):
 *   1. 재산 평가 (property-valuation.ts)
 *   2. 비과세 차감 (exemption-evaluator.ts)
 *   3. 동일인 10년 합산 (§47 ② 그룹화) — gift-prior-aggregation.ts
 *   4. 증여재산공제 (§53·§53의2)
 *   5. 과세표준 (§55② 과세최저한 미만이면 0 — 증여일 2004.1.1. 전 20만원·이후 50만원)
 *   6. 산출세액 ⑦ (§56 = §26 준용)
 *   7. 세대생략 할증 ⑧⑨⑩⑪⑫⑬ (§57 + 한도 안분)
 *   8. 세액공제 ⑭⑮⑯⑰ (§58 안분 한도 + §69)
 *   9. 결정세액 ⑫(사례1) 또는 ⑱(사례2)
 *  10. filingFormRows 빌드 (12행 또는 18행)
 *
 * Pure Engine: DB 호출 없음, 입력 검증 없음 (Orchestrator 담당).
 */

import { GIFT as GIFT_LAW } from "./legal-codes";
import { giftListedPaymentInKindNotice } from "./inheritance-gift-2028";
import type {
  GiftTaxInput,
  GiftTaxResult,
  CalculationStep,
} from "./types/inheritance-gift.types";

import { evaluateAllEstateItems, resolveValuationMethod, COLLATERAL_DEBT_NOTICE } from "./property-valuation";
import { evaluateExemptions } from "./exemption-evaluator";
import { exemptionLawsOf } from "./exemption-evaluator";
import { aggregatePriorGiftsForOrdinaryStream } from "./gift-prior-current-stream";
import { nothingTaxableReason } from "./gift-prior-current-stream";
import { calcGiftDeductions } from "./deductions/gift-deductions";
import { appliedPriorMarriageBirth } from "./deductions/gift-deductions";
import { priorUndeductedAmount } from "./deductions/gift-prior-undeducted";
import { computePriorMarriageBirthReapply } from "./deductions/gift-prior-marriage-birth";
import { appraisalFee23GoesToMainStream } from "./deductions/appraisal-fee-deduction";
import { mainStreamAppraisalFee } from "./deductions/appraisal-fee-deduction";
import { giftAppraisalFeeNotices } from "./deductions/appraisal-fee-deduction";
import { giftAppraisalFeeEraAdjust } from "./deductions/appraisal-fee-deduction";
import { calcGiftDisasterLoss } from "./deductions/gift-disaster-loss-deduction";
import { capGiftDisasterLossToBalance } from "./deductions/gift-disaster-loss-deduction";
import { giftDisasterLossIgnoredWarnings } from "./deductions/gift-disaster-loss-deduction";
import { toGiftDisasterLossDetail } from "./deductions/gift-disaster-loss-deduction";
import { giftDisasterLossPriorPathNotices } from "./deductions/gift-disaster-loss-deduction";
import {
  assessGiftPenaltyAndSplit,
  giftPenaltyResultFields,
  splitAggregationExcludedTaxes,
} from "./gift-penalty-streams";
import type { GiftStreamTaxes } from "./gift-penalty-streams";
import {
  DEFAULT_INHERITANCE_GIFT_BRACKETS,
  calcInheritanceGiftTax,
  calcGiftGenerationSkipSurchargeWithLimit,
} from "./inheritance-gift-common";
import {
  getDonorGroup,
  resolveEffectivePriorAggregation,
  resolveMarginalPriorAggregation,
} from "./gift-prior-aggregation";
import { ordinaryTaxOnCurrentValue } from "./gift-ordinary-stream-tax";
import { buildPriorGiftCredit58 } from "./gift-ordinary-stream-tax";
import { calcGiftTaxCredits } from "./inheritance-gift-tax-credit";
import { giftReportedFilingWarnings } from "./credits/gift-filing-credit";
import { isUnderReportedOnTime } from "./credits/gift-filing-credit";
import { ordinaryRemainderReportNotice } from "./credits/gift-filing-credit";
import { resolveGiftReportedFiling } from "./credits/gift-filing-credit";
import { buildFilingFormRows } from "./gift-filing-form-rows";
import { buildBesshi10Rows } from "./gift-tax-filing-form-besshi10";
import { deriveFarmlandReduction, toFarmlandReductionDetail } from "./gift-farmland-reduction";
import { calcAggregationExcludedStream } from "./gift-aggregation-excluded-stream";
import { aggregationExcludedDetailOf } from "./gift-aggregation-excluded-stream";
import {
  formatBracketRate,
  giftTaxBaseMinimum,
  belowTaxBaseMinimumNote,
  type GiftTaxEngineOptions,
} from "./gift-tax-helpers";
import { calcGiftTaxTwoStream } from "./gift-tax-two-stream";
import { applyDeemedGiftTaxCap } from "./deemed-gift-tax-cap";
import { isNomineeGeneralStreamFiling } from "./gift-nominee-trust-era";
import { nomineeNoDeduction } from "./gift-nominee-trust-era";
import { nomineeIgnoredInputWarnings } from "./gift-nominee-trust-era";
import { buildNomineeAggregationDetail } from "./gift-nominee-trust-era";
import { hasReducedFarmlandItem } from "./gift-prior-round-rules";
import { priorRowsForCurrentRound } from "./gift-prior-round-rules";

// 대납 gross-up 엔진 re-export (분리 파일 — 800줄 정책)
export { calcGiftTaxWithDonorPaidTax } from "./gift-tax-grossup";
// GiftTaxEngineOptions re-export (800줄 정책 — gift-tax-helpers.ts 분리, 기존 import 경로 보존)
export type { GiftTaxEngineOptions } from "./gift-tax-helpers";

// ============================================================
// 증여세 메인 계산
// ============================================================

export function calcGiftTax(
  input: GiftTaxInput,
  options: GiftTaxEngineOptions = {},
): GiftTaxResult {
  const result = calcGiftTaxStreams(input, options);
  // §73② 물납 고지(2028.1.1. 이후) — 모든 스트림 경로에 한 번
  const notice = giftListedPaymentInKindNotice(input.giftDate, input.giftItems);
  return notice ? { ...result, warnings: [...result.warnings, notice] } : result;
}

function calcGiftTaxStreams(input: GiftTaxInput, options: GiftTaxEngineOptions): GiftTaxResult {
  const brackets = options.brackets ?? DEFAULT_INHERITANCE_GIFT_BRACKETS;

  // 감정평가수수료 옛 한도(신청일·감정일) — 스트림을 나누기 전에 한 번 적용한다
  const feeEra = giftAppraisalFeeEraAdjust(input);
  if (feeEra) {
    const adjusted = calcGiftTaxStreams(feeEra.input, options);
    return { ...adjusted, warnings: [...adjusted.warnings, ...feeEra.notices] };
  }

  // 이번 증여가 §71 감면 농지면 앞 감면 농지는 전액 합산(㉯를 뗌), 아니면 비어 있는 ㉯를 채운다(⑧·⑫와 같은 함수)
  input = {
    ...input,
    priorGiftsWithin10Years: priorRowsForCurrentRound(input.priorGiftsWithin10Years, input.giftItems, input.giftDate),
  };

  // ─────────────────────────────────────────────
  // STEP 0: 조특법 특례 2-스트림 분기
  //   specialTreatment 선택 시 특례 스트림과 일반 스트림을 분리 계산.
  //   §30의5⑪: 일반 자산은 특례 스트림 과세가액에 §47② 합산 금지.
  //   §30의5①후단: 특례 prior는 기간무관 합산.
  //   §30의5⑪(2022.12.31.까지 ⑩): §69(신고세액공제) 배제 (특례 스트림에만 적용).
  // ─────────────────────────────────────────────
  if (input.creditInput?.specialTreatment) {
    return calcGiftTaxTwoStream(input, options, brackets);
  }

  const appliedLawDate = input.giftDate;
  const allBreakdown: CalculationStep[] = [];
  const allWarnings: string[] = [];
  const allLaws: Set<string> = new Set([GIFT_LAW.TAXABLE_VALUE]);

  // 2004.1.1.~2018.12.31. 의제분 명의신탁만의 신고 — 합산배제가 아니다: 일반 스트림(§47② 합산),
  // 과세표준은 명의신탁재산의 금액(§55①1호)이라 비과세·채무·증여재산공제를 적용하지 않는다.
  const nomineeStream = isNomineeGeneralStreamFiling(input.giftItems, input.giftDate);
  if (nomineeStream) allWarnings.push(...nomineeIgnoredInputWarnings(input));

  // 합산배제증여재산(§41의3·§41의5) 분리 — §47② 격리·§55①3호 별도 과세표준.
  // 빈 배열이면 ordinaryGiftItems === giftItems → 현행 동작 100% 보존.
  const aggExclItems = nomineeStream ? [] : input.giftItems.filter((i) => i.isAggregationExcludedGift);
  const ordinaryGiftItems = nomineeStream
    ? input.giftItems
    : input.giftItems.filter((i) => !i.isAggregationExcludedGift);

  // ─────────────────────────────────────────────
  // STEP 1: 재산 평가
  // ─────────────────────────────────────────────
  const valuationResults = evaluateAllEstateItems(ordinaryGiftItems, input.giftDate);
  const grossGiftValue = valuationResults.reduce(
    (sum, v) => sum + v.valuatedAmount,
    0,
  );
  allBreakdown.push({
    label: "증여재산 평가액 합계 ①",
    amount: grossGiftValue,
    lawRef: GIFT_LAW.TAXABLE_VALUE,
  });
  for (const vr of valuationResults) {
    // §14 부채명세 공제는 상속세 전용 — 증여세 결과에서 담보채무 §14 안내 제외
    allWarnings.push(...vr.warnings.filter((w) => w !== COLLATERAL_DEBT_NOTICE));
  }

  // ─────────────────────────────────────────────
  // STEP 2: 비과세 차감
  // ─────────────────────────────────────────────
  let exemptAmount = 0;
  let exemptLaws: string[] = [];
  if (!nomineeStream && input.exemptions && input.exemptions.length > 0) {
    const { totalExemptAmount, breakdown: exemptBreakdown, itemResults: exemptItemResults } =
      evaluateExemptions(input.exemptions, grossGiftValue, "gift", input.giftDate);
    exemptAmount = totalExemptAmount;
    exemptLaws = exemptionLawsOf(exemptItemResults);
    allBreakdown.push(...exemptBreakdown);
    // 항목 경고(장애인 신탁 한도 초과·§52의2④ 해지 시 과세·사회통념 riskNote) — 증여 결과에는 비과세 카드가 없어
    //   「주의 사항」으로만 보인다. 2026-12-18 전에는 버려져 화면·PDF 어디에도 없었다.
    allWarnings.push(...exemptItemResults.flatMap((r) => r.warnings));
  }

  // ─────────────────────────────────────────────
  // STEP 2.5: §47① 부담부증여 채무인수 합산
  //   법령: 상증법 §47① — "증여재산에 담보된 채무로서 수증자가 인수한 금액을 뺀 금액"
  //   자산별 assumedDebtForGift 합산 → 음수 가드
  // ─────────────────────────────────────────────
  const assumedDebtTotal = nomineeStream
    ? 0
    : Math.max(
        0,
        ordinaryGiftItems.reduce(
          (sum, item) => sum + (item.assumedDebtForGift ?? 0),
          0,
        ),
      );
  if (assumedDebtTotal > 0) {
    allBreakdown.push({
      label: "부담부증여 수증자 인수 채무 ②",
      amount: -assumedDebtTotal,
      lawRef: GIFT_LAW.TAXABLE_VALUE,
      note: "§47① — 과세가액에서 차감",
    });
  }

  // ─────────────────────────────────────────────
  // STEP 3: §47 ② 동일인 합산 (donor 그룹화)
  // ─────────────────────────────────────────────
  const donorPaidTaxAddition = input._donorPaidTaxAddition ?? 0;
  const { aggregation: priorAggregation, skipped: priorGiftsNotAggregated } = aggregatePriorGiftsForOrdinaryStream({
    priorGifts: input.priorGiftsWithin10Years,
    giftDate: input.giftDate,
    donor: input.donor,
    hasCurrentGift: aggExclItems.length === 0 || ordinaryGiftItems.length > 0,
    donorPaidTaxAddition,
    nothingTaxable: nomineeStream
      ? undefined
      : nothingTaxableReason(ordinaryGiftItems, (_, i) => valuationResults[i].valuatedAmount, exemptAmount),
    exemptLaws,
    lawRef: GIFT_LAW.AGGREGATION_EXCLUDED_PROVISO,
    priorUsedDeduction: input.deductionInput.priorUsedDeduction,
  });
  allBreakdown.push(...priorAggregation.breakdown);
  allWarnings.push(...priorAggregation.warnings);
  allLaws.add(GIFT_LAW.AGGREGATION_SAME_PERSON);
  if (nomineeStream && priorAggregation.matchedPriorGifts.length > 0) {
    allBreakdown.push({
      label: "§47② 합산 (대법원 2018두47974)",
      amount: priorAggregation.totalAmount,
      lawRef: GIFT_LAW.NOMINEE_TRUST_AGGREGATION_BEFORE_2019,
    });
    allLaws.add(GIFT_LAW.NOMINEE_TRUST_AGGREGATION_BEFORE_2019);
  }

  // §47① 채무인수 차감 후 순 과세가액 산출 (음수 불가)
  const netCurrentGiftValue = Math.max(
    0,
    grossGiftValue - exemptAmount - assumedDebtTotal,
  );

  // 채무가 재산가액을 초과하면 경고
  if (assumedDebtTotal > 0 && assumedDebtTotal >= grossGiftValue - exemptAmount) {
    allWarnings.push(
      "채무인수액이 증여재산가액(비과세 차감 후) 이상이어서 과세가액을 0으로 처리합니다.",
    );
  }

  // STEP G-3: _donorPaidTaxAddition — aggregatedGiftValue에만 가산 (netCurrentGiftValue 불변 → §53 공제 동결)
  const aggregatedGiftValue = netCurrentGiftValue + priorAggregation.totalAmount + donorPaidTaxAddition;
  const aggregatedNote = `금번 ${netCurrentGiftValue.toLocaleString("ko-KR")} + 기증여 ${priorAggregation.totalAmount.toLocaleString("ko-KR")}${donorPaidTaxAddition > 0 ? ` + 대납가산 ${donorPaidTaxAddition.toLocaleString("ko-KR")}` : ""}`;
  allBreakdown.push({ label: "10년 합산 증여가액 ③", amount: aggregatedGiftValue, lawRef: GIFT_LAW.TAXABLE_VALUE, note: aggregatedNote });

  // 부표 3 ⑨ — 앞 회차 혼인·출산 공제 재차감액. N(§53 미공제분) 하한에도 같은 값을 더한다.
  const priorMarriageBirth = computePriorMarriageBirthReapply(priorAggregation.matchedPriorGifts, input.donor);
  const undeductedPrior = priorUndeductedAmount(
    input.priorGiftsWithin10Years,
    priorAggregation,
    input.deductionInput.donorRelation,
    input.giftDate,
    input.donor,
    appliedPriorMarriageBirth(priorMarriageBirth, input.deductionInput.donorRelation, input.giftDate),
  );

  // ─────────────────────────────────────────────
  // STEP 4: 증여재산공제 ④ (§53·§53의2)
  // ─────────────────────────────────────────────
  const deductionResult = nomineeStream
    ? nomineeNoDeduction()
    : calcGiftDeductions(
        input.deductionInput,
        aggregatedGiftValue,
        input.giftDate,
        netCurrentGiftValue, // 합산 사전증여 P_i 도출용(안분 분자·분모는 합산 후 과세가액 V_i 가중)
        undeductedPrior,
        priorMarriageBirth, // 명의신탁 스트림은 공제 없음
      );
  const totalDeduction = deductionResult.totalDeduction;
  allBreakdown.push(...deductionResult.breakdown);
  for (const law of deductionResult.appliedLaws) allLaws.add(law);
  allWarnings.push(...(deductionResult.warnings ?? []));

  // ─────────────────────────────────────────────
  // STEP 4.5: §54 재해손실공제 ㉛ — 과세가액·§53 소진·§57 기준은 그대로, 과세표준 단계에서 §53·§53의2 뒤·수수료 앞에 뺀다(§55①4호).
  //   합산배제·이관 법정산식 자산 입력은 무시 + 경고. 재산별 평가액·인수채무 상한과 스트림 잔액 상한은 gift-disaster-loss-deduction.ts.
  // ─────────────────────────────────────────────
  const disasterLoss = calcGiftDisasterLoss(
    ordinaryGiftItems,
    valuationResults.map((v) => v.valuatedAmount),
    input.giftDate,
  );
  const disasterCap = capGiftDisasterLossToBalance(disasterLoss.total, aggregatedGiftValue - totalDeduction, "증여세");
  const disasterLossApplied = disasterCap.applied;
  allWarnings.push(
    ...giftDisasterLossIgnoredWarnings(input.giftItems),
    ...disasterLoss.warnings,
    ...disasterCap.warnings,
  );
  if (disasterLossApplied > 0) {
    allBreakdown.push({
      label: "재해손실공제 ㉛",
      amount: -disasterLossApplied,
      lawRef: GIFT_LAW.DISASTER_DEDUCTION,
      note: "§55①4호 — §53·§53의2 공제 뒤 과세표준에서 차감",
    });
    allLaws.add(GIFT_LAW.DISASTER_DEDUCTION);
  }

  // ─────────────────────────────────────────────
  // STEP 5: 과세표준 ⑤ (§55 ② — §55① 감정평가수수료 차감, 시행령 §46의2 → §20의3 준용)
  // ─────────────────────────────────────────────
  const hasAppraisalValuation = ordinaryGiftItems.some(
    (i) => (i.valuationMethod ?? resolveValuationMethod(i)) === "appraisal",
  );
  // 2·3호 수수료는 한 번만 공제 — 일반 스트림에 재산이 있으면 일반이 맡고, 일반 과세가액이 흡수하지 못한 몫은
  //   합산배제 스트림으로 넘긴다(appraisalFee23GoesToMainStream · mainStreamAppraisalFee).
  const fee23ToMain = appraisalFee23GoesToMainStream(ordinaryGiftItems.length, aggExclItems.length);
  const { result: appraisalFee, carry23 } = mainStreamAppraisalFee(
    input.appraisalFee,
    { hasAppraisalValuation, taxType: "gift", baseDate: input.giftDate },
    {
      fee23ToMain,
      excludedStreamExists: aggExclItems.length > 0,
      capacity: aggregatedGiftValue - totalDeduction - disasterLossApplied,
      taxBaseMinimum: giftTaxBaseMinimum(input.giftDate),
    },
  );
  const excludedFee23: "all" | number = fee23ToMain ? carry23 : "all";
  const rawTaxBase = Math.max(
    0,
    aggregatedGiftValue - totalDeduction - disasterLossApplied - appraisalFee.total,
  );
  const taxBaseMinimum = giftTaxBaseMinimum(input.giftDate);
  const taxBase = rawTaxBase < taxBaseMinimum ? 0 : rawTaxBase;
  if (appraisalFee.total > 0) {
    allBreakdown.push({
      label: "감정평가수수료 공제",
      amount: -appraisalFee.total,
      lawRef: GIFT_LAW.APPRAISAL_FEE,
    });
    allLaws.add(GIFT_LAW.APPRAISAL_FEE);
  }
  allBreakdown.push({
    label: "증여세 과세표준 ⑤",
    amount: taxBase,
    lawRef: GIFT_LAW.TAX_BASE,
    note:
      taxBase === 0 && rawTaxBase > 0
        ? belowTaxBaseMinimumNote(rawTaxBase, taxBaseMinimum)
        : undefined,
  });

  // ─────────────────────────────────────────────
  // STEP 6: 산출세액 ⑦ (§56 누진세율)
  // ─────────────────────────────────────────────
  const computedTax = calcInheritanceGiftTax(taxBase, brackets);
  allLaws.add(GIFT_LAW.TAX_RATE);
  allBreakdown.push({
    label: "증여세 산출세액 ⑦",
    amount: computedTax,
    lawRef: GIFT_LAW.TAX_RATE,
  });

  // ─────────────────────────────────────────────
  // STEP 6.5: 가산재산 산출세액 marginal 보정 — 사망 안분 / R-6 drop-out 배타 분기
  //   산식·근거: resolveEffectivePriorAggregation (2-스트림 일반 스트림과 공용 — 2026-12-06)
  // ─────────────────────────────────────────────
  const effectivePriorAggregation = resolveEffectivePriorAggregation(
    priorAggregation,
    taxBase,
    netCurrentGiftValue,
    disasterLossApplied,
    appraisalFee.total,
  );
  allWarnings.push(...giftDisasterLossPriorPathNotices(priorAggregation, disasterLossApplied));

  const donorGroup = getDonorGroup(input.donor);

  // ─────────────────────────────────────────────
  // STEP 6.8: §45의5② 특정법인 증여세 한도 — 「그 초과액은 없는 것으로 본다」
  //   감면이 아니라 세액 자체의 상한이라 산출세액(§56)을 자른다. 할증(§57)은 자른 산출세액에 더한다(별지 제10호의6 ㊱ → ㊳).
  //   적용 조건·staleness 판정은 deemed-gift-tax-cap.ts (이번 증여가 그 증여의제이익 하나일 때만).
  // ─────────────────────────────────────────────
  const cap = applyDeemedGiftTaxCap({
    items: input.giftItems,
    aggregatedPriorGiftCount: priorAggregation.matchedPriorGifts.length,
    aggregatedPriorValue: priorAggregation.totalAmount,
    hasGenerationSkipSurcharge: donorGroup === "B" && !input.isSubstituteGift,
    taxOnCurrentValue: (value) =>
      ordinaryTaxOnCurrentValue(
        {
          input, brackets, priorAggregation, undeductedPrior, priorMarriageBirth,
          disasterLoss: disasterLossApplied, appraisalFee: appraisalFee.total,
        },
        value,
      ),
    aggregatedGiftValue,
    totalDeduction,
    computedTax,
  });
  const cappedComputedTax = cap.computedTax;
  if (cap.binds) allLaws.add(GIFT_LAW.SPECIFIC_CORP_LIMIT);
  allBreakdown.push(...cap.breakdown);
  allWarnings.push(...cap.warnings);

  // ─────────────────────────────────────────────
  // STEP 7: §57 세대생략 할증 + 한도 안분 (⑧⑨⑩⑪⑫⑬)
  // ─────────────────────────────────────────────
  const surchargeResult = calcGiftGenerationSkipSurchargeWithLimit(
    cap.computedTax,
    donorGroup,
    input.isMinorDonee,
    grossGiftValue,
    effectivePriorAggregation,
    taxBase,
    input.giftDate,
    input.isSubstituteGift,
  );
  allBreakdown.push(...surchargeResult.breakdown);
  allWarnings.push(...(surchargeResult.warnings ?? []));
  if (surchargeResult.detail !== null) {
    allLaws.add(GIFT_LAW.GENERATION_SKIP);
    if (surchargeResult.detail.surchargeRate === 0.4) {
      allLaws.add(GIFT_LAW.SURCHARGE_MINOR_OVER_2B);
    }
  }

  const totalComputedTaxWithSurcharge =
    cappedComputedTax + surchargeResult.additionalSurcharge;

  // ─────────────────────────────────────────────
  // STEP 7.5: 조특법 §71 영농자녀 농지 증여세 감면 (gift-farmland-reduction-71)
  //   감면농지(isFarmlandGiftReduction) 있을 때만. ㉠ = 가산재산 산출세액(drop-out·사망 보정 뒤, §58① 단서 대체 전 ·
  //   §58 한도 min 전 — full). §58·§69·finalTax 연계: G-5(§69 base 차감) + G-6(finalTax 차감).
  // ─────────────────────────────────────────────
  const priorAddedComputedTax = resolveMarginalPriorAggregation(
    priorAggregation,
    taxBase,
    netCurrentGiftValue,
    disasterLossApplied,
  ).totalComputedTax;
  // R-7: 손자(세대생략) 영농자녀 — §71 한도 base = 산출세액 + 세대생략가산액 (재산세과-2292 제3안).
  //   부→자(세대생략 아님, surchargeResult.detail===null)는 ⑦ 그대로 (현행 불변).
  const isGenerationSkipFarmland = surchargeResult.detail !== null;
  const farmlandReductionResult = deriveFarmlandReduction(
    ordinaryGiftItems, // valuationResults(=ordinaryGiftItems 평가)와 인덱스 정합 + 금번총가액 분모
    valuationResults.map((v) => v.valuatedAmount),
    input.priorGiftsWithin10Years,
    input.giftDate,
    isGenerationSkipFarmland ? totalComputedTaxWithSurcharge : computedTax, // ㉡: 손자면 ⑬(⑦+세대생략 할증)
    isGenerationSkipFarmland
      ? priorAddedComputedTax + priorAggregation.totalAdditionalSurcharge
      : priorAddedComputedTax, // ㉠: 손자면 가산재산 ⑦(보정 뒤) + Σ 직전 할증(이 할증 항은 보정 안 받음 — 별건 확인 필요).
      // ㉠은 §58① 단서(만료)로 바꾸지 않는다 — 공제 ⑭가 아니라 이번 증여분 산출세액을 가르는 산출세액이다(재재산-1454: ㉠ = A농지
      //   산출세액, 전액 감면돼 낸 세액 없음). 바꾸면 만료 회차 몫이 감면으로 되살아난다(farmland-71-prior-time-barred.anchor.test.ts).
      // 대신 drop-out·사망 안분 보정(⑭와 같은 보정)은 받는다 — ㉡에 없는 회차(합산기간 밖·사망한 증여자 몫)의 세액이 ㉠에 남으면
      //   ㉡ − ㉠이 금번 농지분보다 작아져 그 몫이 결정세액으로 남는다(재산세과-421: 가산재산 세액 = 「합산과세 산출세액(1․2차)에서
      //   그 직전 증여(1차) 시의 산출세액을 차감한 금액」 · 대법원 97누13146 · farmland-71-prior-marginal.anchor.test.ts).
      // SCOPE_OUT: 손자+농지 다건 사전증여 시 totalAdditionalSurcharge=Σmatched⑫ over-count
      //   (단일-prior 전제 — gift-farmland-reduction.ts:16). 희소·후속.
    netCurrentGiftValue,
    options._farmlandBaseWithoutDonorPaid, // 대납 회차 — ㉣의 기준
  );
  const farmlandReduction = farmlandReductionResult?.reductionAmount ?? 0;
  if (farmlandReductionResult !== null) {
    allBreakdown.push(...farmlandReductionResult.breakdown);
    allWarnings.push(...farmlandReductionResult.warnings);
    allLaws.add(GIFT_LAW.FARMLAND_REDUCTION);
  }

  // ─────────────────────────────────────────────
  // STEP 8: 세액공제 — §58 안분 한도 + §69 (⑭⑮⑯⑰)
  // ─────────────────────────────────────────────
  // 구 §41의2② — 증여의제 화면이 이관한 초과배당 소득세 상당액도 여기서 공제
  const creditResult = calcGiftTaxCredits({
    excessDividend: { items: input.giftItems, giftDate: input.giftDate },
    creditInput: input.creditInput,
    computedTax: cappedComputedTax, // §45의5② 한도 적용 후 — §69 공제는 잘린 세액 기준이다
    generationSkipSurcharge: surchargeResult.additionalSurcharge,
    giftDate: input.giftDate,
    foreignPropertyRatio: options.foreignPropertyRatio,
    giftAmount: netCurrentGiftValue,
    priorGiftComputedTax: effectivePriorAggregation.totalComputedTax,
    priorGiftAddedTaxBase: effectivePriorAggregation.priorAddedTaxBase,
    aggregatedTaxBase: taxBase,
    // 2001.1.1. 전 증여분 구 §58② 재산가액 비율 — 가산 증여재산가액·10년 합산 증여가액 ③
    priorGiftAddedValue: priorAggregation.totalAmount,
    aggregatedGiftValue,
    farmlandReductionAmount: farmlandReduction,
    // 과소신고 — 신고한 과세표준분에만 (상증령 §65의2)
    reportedFiling: resolveGiftReportedFiling({
      input,
      hasCurrentGift: ordinaryGiftItems.length > 0,
      taxBase,
      matchedPriorGifts: priorAggregation.matchedPriorGifts,
      surchargeDetail: surchargeResult.detail,
    }),
  });
  const totalTaxCredit = creditResult.totalCredit;
  allBreakdown.push(...creditResult.breakdown);
  for (const law of creditResult.appliedLaws) allLaws.add(law);
  if (creditResult.excessDividendWarning) allWarnings.push(creditResult.excessDividendWarning);
  allWarnings.push(...giftReportedFilingWarnings(creditResult, { giftDate: input.giftDate, farmlandReduction }));
  if (ordinaryGiftItems.length === 0 && creditResult.filingCredit > 0 && isUnderReportedOnTime(input)) {
    allWarnings.push(ordinaryRemainderReportNotice());
  }

  // ─────────────────────────────────────────────
  // STEP 9: 결정세액
  //   사례 1 (12행): ⑫ = ⑦ − ⑩ − ⑪
  //   사례 2 (18행): ⑱ = ⑬ − ⑯ − ⑰
  //   공통: finalTax = max(0, totalComputedTaxWithSurcharge − totalTaxCredit)
  // ─────────────────────────────────────────────
  const finalTax = Math.max(
    0,
    totalComputedTaxWithSurcharge - totalTaxCredit - farmlandReduction,
  );
  allBreakdown.push({
    label: "증여세 결정세액",
    amount: finalTax,
    note: farmlandReduction > 0
      ? "= 산출세액합계 − 세액공제 합계 − 농지 감면세액(§71)"
      : "= 산출세액합계 − 세액공제 합계",
  });

  // ─────────────────────────────────────────────
  // STEP 9.5: 합산배제증여재산(§41의3·§41의5) 스트림 — §47② 격리·§55①3호 별도 과세표준
  //   일반 스트림과 독립 계산 후 결과 합산. 빈 배열이면 null → 현행 동작 보존.
  // ─────────────────────────────────────────────
  const aggExcl =
    aggExclItems.length > 0
      ? // M-2: 일반 스트림이 이미 폼전역 감정평가수수료를 차감(appraisalFee.total>0)했으면 재차감 방지
        calcAggregationExcludedStream(aggExclItems, input, brackets, hasAppraisalValuation, excludedFee23)
      : null;
  if (aggExcl) {
    allBreakdown.push(...aggExcl.breakdown);
    for (const w of aggExcl.warnings) allWarnings.push(w);
  }
  // §20의3②·④ 수수료 안내 — 두 스트림을 합쳐 한 번(giftAppraisalFeeNotices 주석)
  allWarnings.push(
    ...giftAppraisalFeeNotices(input.appraisalFee, {
      anyStreamHasAppraisalValuation:
        hasAppraisalValuation ||
        aggExclItems.some((i) => (i.valuationMethod ?? resolveValuationMethod(i)) === "appraisal"),
      deductedTotal: appraisalFee.total + (aggExcl?.appraisalFee ?? 0),
      baseDate: input.giftDate,
    }),
  );
  const combinedFinalTax = finalTax + (aggExcl?.finalTax ?? 0);

  // ─────────────────────────────────────────────
  // STEP 10: 결과 detail 조립
  // ─────────────────────────────────────────────
  const credit58 = buildPriorGiftCredit58({
    giftDate: input.giftDate,
    computedTax: cappedComputedTax,
    uncappedComputedTax: computedTax,
    effectivePriorAggregation,
    priorAggregation,
    aggregatedTaxBase: taxBase,
    aggregatedValue: aggregatedGiftValue,
    priorPaidCredit: creditResult.giftTaxCredit,
  });
  const priorGiftCreditDetail = credit58.detail;
  allWarnings.push(...credit58.warnings);

  // ─────────────────────────────────────────────
  // STEP 11: filingFormRows
  // ─────────────────────────────────────────────
  const bracketLabel = formatBracketRate(taxBase, brackets);
  const filingFormRows = buildFilingFormRows({
    grossGiftValue,
    debtAmount: assumedDebtTotal, // §47① 부담부증여 채무인수액
    priorTotal: priorAggregation.totalAmount,
    totalDeduction,
    taxBase,
    bracketRateLabel: bracketLabel,
    // §45의5② 한도 적용 후 — 「그 초과액은 **없는 것으로 본다**」이므로 서식상 산출세액도 잘린 값이다.
    //   자르지 않으면 「⑦ − 세액공제 = 결정세액」 등식이 한도액만큼 깨진다.
    //   잘린 크기는 allBreakdown의 「§45의5② 특정법인 증여세 한도 — 초과액 제외」 행이 보여준다.
    computedTax: cappedComputedTax,
    generationSkipDetail: surchargeResult.detail,
    priorGiftCreditDetail,
    reportingCredit: creditResult.filingCredit,
    finalTax,
    hasPriorGifts: priorAggregation.matchedPriorGifts.length > 0,
    // §69 formula 표시 정합 — 외국납부(§59) 차감 후 기준액 echo
    filingCreditBase: creditResult.filingCreditBase,
    filingCreditRate: creditResult.filingCreditRate,
    filingCreditReported: creditResult.filingCreditReported !== undefined,
    foreignTaxCredit: creditResult.foreignTaxCredit,
    excessDividendCredit: creditResult.excessDividendIncomeTaxCredit,
    farmlandReduction,
    // ⑤ formula 표시 정합 — 비과세·감정평가수수료 차감 표기 (0이면 생략)
    exemptTotal: exemptAmount,
    disasterLossTotal: disasterLossApplied,
    appraisalFeeTotal: appraisalFee.total,
  });

  // 가산세(국기법 §47의2·§47의3·§47의4)·분납(§70②) — 스트림(신고서)이 하나면 신고 단위 1회,
  // 일반분과 합산배제분·명의신탁분이 함께 있으면 서식(신고)별 (gift-penalty-streams.ts).
  //   · 신고불성실 base = 그 스트림 결정세액(§47의2①·§47의3① 「납부하여야 할 세액」은 세액공제 반영 후).
  //   · 분납은 결정세액(가산세 제외) 합계 기준 — 2019+ 명의신탁 몫만 따로(§4의2② 실제소유자).
  //   · 분납 신설(2001.1.1.) 전 신고기한분은 분납 없음 — 화면 카드·⑧과 같은 술어(§68① 증여일 기준 3개월).
  const penaltyTaxes: GiftStreamTaxes = {
    ...(ordinaryGiftItems.length > 0 ? { ordinary: finalTax } : {}),
    ...(aggExcl
      ? splitAggregationExcludedTaxes(aggExclItems, aggExcl, input, brackets, hasAppraisalValuation, excludedFee23)
      : {}),
  };
  const penalty = assessGiftPenaltyAndSplit({
    taxes: Object.keys(penaltyTaxes).length > 0 ? penaltyTaxes : { ordinary: finalTax },
    combinedFinalTax,
    input,
    ordinaryEraTaxes: {
      computedTax: cappedComputedTax,
      surcharge: surchargeResult.additionalSurcharge,
      priorGiftTaxCredit: creditResult.giftTaxCredit,
      taxBase,
      reportedTaxBase: input.creditInput.reportedTaxBase,
    },
  });
  allWarnings.push(...penalty.notices);

  const partialResult = {
    grossGiftValue: grossGiftValue + (aggExcl?.grossValue ?? 0),
    exemptAmount,
    aggregatedGiftValue,
    totalDeduction,
    taxBase: taxBase + (aggExcl?.taxBase ?? 0),
    // §45의5② 한도 적용 후 값 — 결과카드·서식·요약이 모두 이 값을 쓴다(잘린 값이 정본이다).
    computedTax: cappedComputedTax + (aggExcl?.computedTax ?? 0),
    generationSkipSurcharge: surchargeResult.additionalSurcharge + (aggExcl?.generationSkipSurcharge ?? 0),
    totalTaxCredit: totalTaxCredit + (aggExcl?.totalCredit ?? 0),
    finalTax: combinedFinalTax,
    deductionDetail: deductionResult,
    creditDetail: creditResult,
    valuationResults,
    breakdown: allBreakdown,
    appliedLaws: Array.from(allLaws),
    warnings: allWarnings,
    appliedLawDate,
    // Phase A 신규
    donorGroup,
    additionalGenerationSkipSurcharge:
      surchargeResult.additionalSurcharge + (aggExcl?.generationSkipSurcharge ?? 0),
    generationSkipSurchargeDetail: surchargeResult.detail,
    // §57① 단서 적용 여부 echo (단서로 할증이 배제된 경우에만 true)
    generationSkipProvisoApplied: input.isSubstituteGift === true ? true : undefined,
    priorGiftCreditDetail,
    filingFormRows,
    ...(nomineeStream
      ? { nomineeAggregationDetail: buildNomineeAggregationDetail(priorAggregation, appraisalFee.total) }
      : {}),
    // 동시증여 2-pass 안분 분모 산출용 echo (gift-tax.ts STEP 3 계산값 노출 — 산식 영향 0)
    netCurrentGiftValue,
    priorUndeductedAmount: undeductedPrior,
    ...(priorGiftsNotAggregated ? { priorGiftsNotAggregated } : {}),
    // 별지 제10호서식 표시 전용 (default 0)
    publicInterestExclusion: 0,
    publicTrustExclusion: 0,
    disabledTrustExclusion: 0,
    debtAssumed: assumedDebtTotal, // §47① 부담부증여 채무인수액 (0이면 0 echo)
    disasterLossDeduction: disasterLossApplied, // ㉛ §54 (일반 스트림)
    disasterLossDetail: toGiftDisasterLossDetail(disasterLoss.entries, []),
    appraisalFeeDeduction: appraisalFee.total,
    appraisalFeeDetail: appraisalFee,
    interestEquivalent: 0,
    museumDeferredTax: 0,
    /**
     * 🔴 G-07 B1·B3: 가산세(㊼신고불성실·㊽납부지연)·총 납부세액·(52) 분납 — 입력(`input.filingPenalty`)이
     * 없으면 0이다. 스트림이 둘 이상이면 서식별 몫을 `penaltyStreams`로 싣는다.
     */
    ...giftPenaltyResultFields(penalty, combinedFinalTax),
    publicInterestPenalty: 0,
    installmentPayment: 0,
    // 조특법 §71 농지 감면 detail (gift-farmland-reduction-71) — 미신청 시 null
    farmlandReductionDetail: farmlandReductionResult
      ? toFarmlandReductionDetail(farmlandReductionResult)
      : null,
    // 합산배제증여재산(§41의3·§41의5) 별도 스트림 echo — 결과뷰 별도 카드 (별지 서식은 일반분 유지)
    aggregationExcludedDetail: aggregationExcludedDetailOf(aggExcl),
    ...(options._echoGrossUp !== undefined ? { donorPaidTaxGrossUp: options._echoGrossUp } : {}), // gross-up echo 주입 → derivePriorGiftAddition 참조
  };

  // H-45·H-46: 별지10호는 일반 스트림(§55①4호) 서식 — 합산배제분은 aggregationExcludedDetail 별도 카드.
  //   partialResult의 grossGiftValue·taxBase·computedTax·totalTaxCredit·finalTax는 합산배제를 더한 combined이므로
  //   그대로 쓰면 ㉓ 사전증여가산 0붕괴(netCurrent 팽창)·㉞㊱㊶㊿가 서식 산식(㉔−공제)과 어긋난다.
  //   → 일반 스트림(pre-combine) 로컬로 교체해 서식 자기정합 유지.
  const besshi10Source = aggExcl
    ? { ...partialResult, grossGiftValue, taxBase, computedTax, generationSkipSurcharge: surchargeResult.additionalSurcharge, totalTaxCredit, finalTax }
    : partialResult;
  const besshi10Rows = buildBesshi10Rows(input, besshi10Source, brackets);

  return {
    ...partialResult,
    besshi10Rows,
  };
}
