/**
 * 증여세 조특법 특례 2-스트림 분리과세 경로 (§30의5①후단·§30의5⑪·§30의5⑫·§30의6⑤)
 *
 * 800줄 정책으로 gift-tax.ts에서 분리 (2026-06-26).
 * calcGiftTax STEP 0 (creditInput.specialTreatment 선택)에서만 호출.
 *
 * Pure Engine: DB 호출 없음, 입력 검증 없음 (Orchestrator 담당).
 */

import { GIFT as GIFT_LAW, TAX_CREDIT } from "./legal-codes";
import type {
  EstateItem,
  GiftTaxInput,
  GiftTaxResult,
  CalculationStep,
} from "./types/inheritance-gift.types";
import type { TaxBracket } from "./types";

import { evaluateAllEstateItems, resolveValuationMethod, COLLATERAL_DEBT_NOTICE } from "./property-valuation";
import { evaluateExemptions } from "./exemption-evaluator";
import { exemptionLawsOf } from "./exemption-evaluator";
import { aggregatePriorGiftsForOrdinaryStream } from "./gift-prior-current-stream";
import { nothingTaxableReason } from "./gift-prior-current-stream";
import { specialNoPriorAdditionCitation } from "./special-treatment-citation";
import { calcGiftDeductions } from "./deductions/gift-deductions";
import { appliedPriorMarriageBirth } from "./deductions/gift-deductions";
import { priorUndeductedAmount } from "./deductions/gift-prior-undeducted";
import { computePriorMarriageBirthReapply } from "./deductions/gift-prior-marriage-birth";
import { appraisalFee23GoesToMainStream } from "./deductions/appraisal-fee-deduction";
import { mainStreamAppraisalFee } from "./deductions/appraisal-fee-deduction";
import { giftAppraisalFeeNotices } from "./deductions/appraisal-fee-deduction";
import { specialStreamAppraisalFeeInput } from "./deductions/appraisal-fee-deduction";
import { calcAppraisalFeeDeduction } from "./deductions/appraisal-fee-deduction";
import { calcGiftDisasterLoss } from "./deductions/gift-disaster-loss-deduction";
import { capGiftDisasterLossToBalance } from "./deductions/gift-disaster-loss-deduction";
import { giftDisasterLossIgnoredWarnings } from "./deductions/gift-disaster-loss-deduction";
import { splitGiftDisasterLossByStream } from "./deductions/gift-disaster-loss-deduction";
import { sumGiftDisasterLoss } from "./deductions/gift-disaster-loss-deduction";
import { toGiftDisasterLossDetail } from "./deductions/gift-disaster-loss-deduction";
import { GIFT_DISASTER_LOSS_SPILL_NOTICE } from "./deductions/gift-disaster-loss-deduction";
import { giftDisasterLossPriorPathNotices } from "./deductions/gift-disaster-loss-deduction";
import type { AppraisalFeeResult } from "./types/inheritance-gift.types";
import {
  assessGiftPenaltyAndSplit,
  giftPenaltyResultFields,
  splitAggregationExcludedTaxes,
} from "./gift-penalty-streams";
import type { GiftStreamTaxes } from "./gift-penalty-streams";
import {
  calcInheritanceGiftTax,
  calcGiftGenerationSkipSurchargeWithLimit,
} from "./inheritance-gift-common";
import {
  getDonorGroup,
  resolveEffectivePriorAggregation,
  priorGiftCreditEcho,
} from "./gift-prior-aggregation";
import { giftPriorTaxCreditLimit } from "./inheritance-gift-credit-value-ratio";
import { calcGiftTaxCredits } from "./inheritance-gift-tax-credit";
import { giftReportedFilingWarnings } from "./credits/gift-filing-credit";
import { isUnderReportedOnTime } from "./credits/gift-filing-credit";
import { ordinaryRemainderReportNotice } from "./credits/gift-filing-credit";
import { resolveGiftReportedFiling } from "./credits/gift-filing-credit";
import { GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE } from "./credits/foreign-tax-credit";
import { buildFilingFormRows } from "./gift-filing-form-rows";
import { buildBesshi10Rows } from "./gift-tax-filing-form-besshi10";
import {
  partitionGiftItems,
  filterSpecialPriors,
  filterOrdinaryPriors,
  calcSpecialTreatmentStream,
} from "./gift-special-stream";
import { calcAggregationExcludedStream } from "./gift-aggregation-excluded-stream";
import { aggregationExcludedDetailOf } from "./gift-aggregation-excluded-stream";
import { applyDeemedGiftTaxCap } from "./deemed-gift-tax-cap";
import { applyFamilyBusinessAssetEquivalent } from "./gift-family-business-asset-equivalent";
import { FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_WARNING } from "./gift-family-business-asset-equivalent";
import { formatBracketRate, giftTaxBaseMinimum, type GiftTaxEngineOptions } from "./gift-tax-helpers";

/**
 * 2-스트림 분리과세:
 *   특례 스트림: 특례 자산 + 특례 prior(기간무관) → 5억/10억 공제 → 10%/20% → §69 배제
 *   일반 스트림: 일반 자산 + 일반 prior(10년 cutoff) → §53 공제 → §56 누진 → §57·§58·§69
 *   최종 납부세액 = 특례 스트림 세액 + 일반 스트림 세액
 */
export function calcGiftTaxTwoStream(
  input: GiftTaxInput,
  options: GiftTaxEngineOptions,
  brackets: TaxBracket[],
): GiftTaxResult {
  const appliedLawDate = input.giftDate;
  const allBreakdown: CalculationStep[] = [];
  const allWarnings: string[] = [];
  const allLaws: Set<string> = new Set([GIFT_LAW.TAXABLE_VALUE]);

  // ─────────────────────────────────────────────
  // STEP 0.0: 합산배제증여재산(§41의3·§45의2 등) 분리 — 특례/일반 어느 스트림에도 합산 금지.
  //   §47② 격리·§55① 호별 과세표준 별도 계산 후 최종 세액에 합산 (H-30·G-4).
  //   빈 배열이면 twoStreamItems === giftItems → 현행 2-스트림 동작 100% 보존.
  // ─────────────────────────────────────────────
  const aggExclItems = input.giftItems.filter((i) => i.isAggregationExcludedGift);
  const twoStreamItems = input.giftItems.filter((i) => !i.isAggregationExcludedGift);

  // ─────────────────────────────────────────────
  // STEP 0.1: 자산 귀속 분류 (합산배제 제외분만 특례/일반 분류)
  // ─────────────────────────────────────────────
  const partition = partitionGiftItems(twoStreamItems);
  if (partition.hasUnassignedItems) {
    // validation(⑧)이 차단해야 하지만 방어 처리: 미설정 자산을 일반 스트림으로 분류하고 경고
    allWarnings.push(
      `혼합 자산 중 ${partition.unassignedCount}개 자산에 특례 귀속이 미설정 — 일반 스트림으로 처리됨. 정확한 계산을 위해 귀속을 명시하세요.`,
    );
  }

  // ─────────────────────────────────────────────
  // STEP 0.2: 자산별 평가
  // ─────────────────────────────────────────────
  const allValuationResults = evaluateAllEstateItems(twoStreamItems, input.giftDate);
  for (const vr of allValuationResults)
    allWarnings.push(...vr.warnings.filter((w) => w !== COLLATERAL_DEBT_NOTICE)); // §14 상속세 전용 제외

  // 자산 ID → 평가액 매핑 (id 없으면 인덱스 기반)
  const valuationMap = new Map<EstateItem, number>();
  twoStreamItems.forEach((item, idx) => {
    valuationMap.set(item, allValuationResults[idx]?.valuatedAmount ?? 0);
  });

  const specialItemsGrossValue = partition.specialItems.reduce(
    (s, item) => s + (valuationMap.get(item) ?? 0),
    0,
  );
  // U-17: §30의6① 특례·한도는 「가업자산상당액」(조특령 §27의6⑩ → 상증령 §15⑤2호 준용, 기준일=증여일)에만 건다.
  //   사업무관자산 비율분은 특례 적격 시 일반 스트림에 합산(§30의5⑬ — §30의6⑤ 준용). 창업자금은 해당 없음.
  const fbEquivalent =
    input.creditInput?.specialTreatment === "family_business"
      ? applyFamilyBusinessAssetEquivalent(
          partition.specialItems,
          (item) => valuationMap.get(item) ?? 0,
          input.giftDate,
        )
      : null;
  const specialItemsValue = fbEquivalent ? fbEquivalent.specialValue : specialItemsGrossValue;
  if (fbEquivalent && fbEquivalent.detail.length > 0) {
    allLaws.add(TAX_CREDIT.FAMILY_BUSINESS_ASSET_EQUIVALENT);
    allBreakdown.push({
      label: "가업자산상당액 = 주식가액 × (법인 총자산 − 사업무관자산) ÷ (법인 총자산)",
      amount: specialItemsValue,
      lawRef: TAX_CREDIT.FAMILY_BUSINESS_ASSET_EQUIVALENT,
      note: `주식 평가액 ${specialItemsGrossValue.toLocaleString("ko-KR")} 중 사업무관자산 비율분 ${fbEquivalent.nonBusinessPortion.toLocaleString("ko-KR")}은 특례 대상 아님`,
    });
  }
  const ordinaryItemsGrossValue = partition.ordinaryItems.reduce(
    (s, item) => s + (valuationMap.get(item) ?? 0),
    0,
  );

  // §47① 부담부증여 채무 — 자산 귀속별 분리 합산 (특례 자산 / 일반 자산)
  //   특례 자산 채무: 특례 스트림 과세가액(한도)에서 차감 (specialItemsNetValue)
  //   일반 자산 채무: 일반 스트림에서 차감 (STEP 2)
  const specialItemsDebt = Math.max(
    0,
    partition.specialItems.reduce((s, item) => s + (item.assumedDebtForGift ?? 0), 0),
  );
  const ordinaryItemsDebt = Math.max(
    0,
    partition.ordinaryItems.reduce((s, item) => s + (item.assumedDebtForGift ?? 0), 0),
  );
  // §47① — "증여세 과세가액 = 증여재산가액 − 인수 채무". 조특법 §30의5⑬(§30의6⑤ 준용) 보충 적용으로
  //   특례 과세가액(한도) 산정도 채무 차감 후 순가액 기준. (법문 해석 기준, 예규 미확보 — warnings 안내)
  const specialItemsNetValue = Math.max(0, specialItemsValue - specialItemsDebt);
  // 특례 과세가액을 넘는 인수 채무 — §47①은 채무 전액을 빼므로 버리지 않고 일반 스트림에서 뺀다(적격일 때만 쓴다).
  //   ⑧이 자산별 「채무 > 평가액(gross)」을 막으므로 화면 경로에서 이 초과분은 사업무관자산 비율분 이하다
  //   (직접 API 호출로 넘어가면 일반 스트림 순가액이 0에서 멈춘다).
  const specialDebtExcess = Math.max(0, specialItemsDebt - specialItemsValue);
  if (specialItemsDebt > 0 && specialItemsValue > 0) {
    allBreakdown.push({
      label: "가업승계 특례 자산 채무 인수 차감 (§47①)",
      amount: -Math.min(specialItemsDebt, specialItemsValue),
      lawRef: GIFT_LAW.TAXABLE_VALUE,
      note: "특례 과세가액에서 차감 후 한도·공제 적용",
    });
    allWarnings.push(
      "가업승계 과세특례와 부담부증여(§47① 채무 인수)가 동시 적용되는 경우, 특례 과세가액의 채무 차감 적용 범위에 대해 과세관청 해석을 확인하시기 바랍니다.",
    );
  }

  // ─────────────────────────────────────────────
  // STEP 0.3: prior 분류
  //   특례 prior: specialTreatmentType === input.creditInput.specialTreatment
  //   일반 prior: specialTreatmentType === undefined
  // ─────────────────────────────────────────────
  const specialTreatmentType = input.creditInput!.specialTreatment!;
  const specialPriors = filterSpecialPriors(
    input.priorGiftsWithin10Years,
    specialTreatmentType,
  );
  const ordinaryPriorGifts = filterOrdinaryPriors(input.priorGiftsWithin10Years);

  // ─────────────────────────────────────────────
  // STEP 1 (특례 스트림): 특례 세액 계산
  //   과거 특례분 합산(창업 §30의5①후단·가업 부표 2 ⑦) + 5억/10억 공제 + 10%/20% + 기납부 차감(상증법 §58)
  //   §69 배제 (§30의5⑪(2022.12.31.까지 ⑩)·가업승계는 §30의6 준용 — 항 번호: special-treatment-citation.ts)
  // ─────────────────────────────────────────────
  const callSpecialStream = (appraisalFee?: AppraisalFeeResult, disasterLoss?: number) =>
    calcSpecialTreatmentStream(
      specialItemsNetValue,
      specialPriors,
      input.creditInput!,
      input.giftDate,
      { donor: input.donor, isSubstituteGift: input.isSubstituteGift },
      // §30의5⑭·§30의6⑦ 중복 적용 배제 — 다른 유형 특례 사전증여 행(동시증여는 오케스트레이터가 넘긴 모든 건의 합집합)
      options._specialExclusionPriors ?? input.priorGiftsWithin10Years,
      { appraisalFee, disasterLoss },
    );
  // 감정평가수수료 — 특례 과세표준에서도 뺀다(§30의5⑬ → §55①). 수수료를 쓸 수 있는 쪽이 특례분뿐일 때만 특례가 맡고
  //   (specialStreamAppraisalFeeInput), 나머지는 아래 일반·합산배제 배분으로 간다. 적격 판정은 금액과 무관하다.
  const isAppraised = (i: EstateItem) => (i.valuationMethod ?? resolveValuationMethod(i)) === "appraisal";
  let specialStream = callSpecialStream();
  // 특례 자산 값이 일반 스트림으로 넘어가면(한도 초과분·사업무관자산 비율분·특례 초과 채무) 그 자산은 두 신고서에 걸친다 —
  //   특례분만 쓰는 경우가 아니므로 섞인 경우로 본다(일반분이 빼고 확인 필요 안내). 종전처럼 일반 스트림이 빼야 효과가 사라지지 않는다.
  const specialSpill =
    specialStream.isEligible &&
    (specialStream.excessToOrdinary > 0 || (fbEquivalent?.nonBusinessPortion ?? 0) > 0 || specialDebtExcess > 0);
  const specialSpillAppraised = specialSpill && partition.specialItems.some(isAppraised);
  const feeSplit = specialStreamAppraisalFeeInput(input.appraisalFee, {
    specialEligible: specialStream.isEligible && partition.specialItems.length > 0,
    specialHasAppraisal: partition.specialItems.some(isAppraised),
    otherHasAppraisal: partition.ordinaryItems.some(isAppraised) || aggExclItems.some(isAppraised) || specialSpillAppraised,
    otherHasItems: partition.ordinaryItems.length > 0 || aggExclItems.length > 0 || specialSpill,
    baseDate: input.giftDate,
  });
  const specialAppraisalFee = feeSplit.special
    ? calcAppraisalFeeDeduction(feeSplit.special, { hasAppraisalValuation: partition.specialItems.some(isAppraised), taxType: "gift", baseDate: input.giftDate })
    : undefined;
  // §54 재해손실공제 — 특례 자산 손실은 특례 스트림이 가액이 일반으로 넘치지 않을 때만 맡는다(사용자 결정 D2 — specialSpill과 같은 술어).
  //   넘치면 일반분이 전부 빼고 확인 필요 안내. 한도·사업무관자산 비율분·초과 채무는 과세가액 기준이라 §54(과세표준 단계)의 영향이 없다.
  const disasterLoss = calcGiftDisasterLoss(
    twoStreamItems,
    twoStreamItems.map((i) => valuationMap.get(i) ?? 0),
    input.giftDate,
  );
  const lossSplit = splitGiftDisasterLossByStream(
    disasterLoss.entries,
    partition.specialItems,
    specialStream.isEligible && !specialSpill,
  );
  const specialLossShare = sumGiftDisasterLoss(lossSplit.special);
  const specialLossSpilled =
    specialStream.isEligible &&
    specialSpill &&
    disasterLoss.entries.some((e) => e.detail.netDeduction > 0 && partition.specialItems.includes(e.item));
  if (specialLossSpilled) allWarnings.push(GIFT_DISASTER_LOSS_SPILL_NOTICE);
  allWarnings.push(...giftDisasterLossIgnoredWarnings(input.giftItems), ...disasterLoss.warnings);
  if ((specialAppraisalFee && specialAppraisalFee.total > 0) || specialLossShare > 0) {
    specialStream = callSpecialStream(specialAppraisalFee, specialLossShare);
  }
  allBreakdown.push(...specialStream.breakdown);
  allWarnings.push(...specialStream.warnings);
  // 미적격(영위 10년 미만)은 평가액 전액 일반 과세라 총자산이 계산에 쓰이지 않는다 — 적격일 때만 경고.
  if (specialStream.isEligible && fbEquivalent && fbEquivalent.missingTotalAssetsCount > 0) {
    allWarnings.push(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_WARNING);
  }
  // 특례 과세가액 초과 채무 — 적격일 때만 일반 스트림으로 이월 (미적격은 아래에서 특례 자산 채무 전액을 일반에서 뺀다)
  const specialDebtExcessToOrdinary = specialStream.isEligible ? specialDebtExcess : 0;
  if (specialDebtExcessToOrdinary > 0) {
    allWarnings.push(
      `특례 자산의 인수 채무액이 특례 증여재산가액을 초과합니다 — 특례 스트림 과세가액은 0이고, 초과 채무 ` +
        `${specialDebtExcessToOrdinary.toLocaleString("ko-KR")}원은 ${GIFT_LAW.TAXABLE_VALUE}(인수 채무 차감)에 따라 일반 증여 과세가액에서 차감했습니다.`,
    );
  }
  // 사업무관자산 비율분 — 특례 적격일 때만 일반 스트림 이관 (미적격은 아래 폴백이 gross 전액을 넣는다)
  const fbNonBusinessToOrdinary =
    specialStream.isEligible && fbEquivalent ? fbEquivalent.nonBusinessPortion : 0;

  // 특례 미적격 시 일반 스트림으로 폴백 (모든 자산을 일반 처리)
  // 적격이어도 §30의5①·§30의6① 한도 초과 신규분은 특례 대상이 아니므로 일반 스트림 합산
  // (법문: "창업자금"은 과세가액 50억/100억 한도로 정의, 가업승계 한도는 영위기간별 300/400/600억)
  const effectiveOrdinaryGrossValue = specialStream.isEligible
    ? ordinaryItemsGrossValue + specialStream.excessToOrdinary + fbNonBusinessToOrdinary
    : ordinaryItemsGrossValue + specialItemsGrossValue;
  if (specialStream.isEligible && specialStream.excessToOrdinary > 0) {
    allBreakdown.push({
      label: "특례 한도 초과 신규 증여분 일반 스트림 합산",
      amount: specialStream.excessToOrdinary,
      lawRef:
        specialTreatmentType === "startup"
          ? TAX_CREDIT.STARTUP_FUND
          : TAX_CREDIT.FAMILY_BUSINESS,
      note: "한도 초과분은 특례 미적용 — 일반 증여세 과세",
    });
  }
  if (fbNonBusinessToOrdinary > 0) {
    allBreakdown.push({
      label: "사업무관자산 비율분 일반 스트림 합산",
      amount: fbNonBusinessToOrdinary,
      lawRef: TAX_CREDIT.FAMILY_BUSINESS_ASSET_EQUIVALENT,
      note: "가업자산상당액 외 주식가액은 특례 미적용 — 일반 증여세 과세",
    });
  }

  // ─────────────────────────────────────────────
  // STEP 2 (일반 스트림): 비과세·채무 차감 + §47 합산
  // ─────────────────────────────────────────────
  let exemptAmount = 0;
  let exemptLaws: string[] = [];
  if (input.exemptions && input.exemptions.length > 0) {
    const { totalExemptAmount, breakdown: exemptBreakdown, itemResults: exemptItemResults } =
      evaluateExemptions(input.exemptions, effectiveOrdinaryGrossValue, "gift", input.giftDate);
    exemptAmount = totalExemptAmount;
    exemptLaws = exemptionLawsOf(exemptItemResults);
    allBreakdown.push(...exemptBreakdown);
    // 항목 경고(장애인 신탁 한도 초과·§52의2④ 해지 시 과세·사회통념 riskNote) — 증여 결과에는 비과세 카드가 없어
    //   「주의 사항」으로만 보인다. 2026-12-18 전에는 버려져 화면·PDF 어디에도 없었다.
    allWarnings.push(...exemptItemResults.flatMap((r) => r.warnings));
  }

  // 일반 스트림 차감 채무:
  //   적격 → 일반 자산 채무 + 특례 과세가액 초과 채무 (특례 자산 채무는 specialItemsNetValue에서 먼저 차감)
  //   미적격 → 특례 자산이 gross로 일반 스트림에 폴백(effectiveOrdinaryGrossValue += specialItemsGrossValue)
  //           되므로 그 채무도 일반 스트림에서 차감
  const assumedDebtTotal = specialStream.isEligible
    ? ordinaryItemsDebt + specialDebtExcessToOrdinary
    : ordinaryItemsDebt + specialItemsDebt;
  if (assumedDebtTotal > 0) {
    allBreakdown.push({
      label: "부담부증여 수증자 인수 채무 (일반 스트림)",
      amount: -assumedDebtTotal,
      lawRef: GIFT_LAW.TAXABLE_VALUE,
      ...(specialDebtExcessToOrdinary > 0
        ? { note: `특례 과세가액을 넘는 특례 자산 채무 ${specialDebtExcessToOrdinary.toLocaleString("ko-KR")} 포함` }
        : {}),
    });
  }

  const ordinaryNetValue = Math.max(
    0,
    effectiveOrdinaryGrossValue - exemptAmount - assumedDebtTotal,
  );

  // §47② 일반 prior 합산 (specialTreatmentType prior 제외는 gift-prior-aggregation에서 처리)
  const { aggregation: priorAggregation, skipped: priorGiftsNotAggregated } = aggregatePriorGiftsForOrdinaryStream({
    priorGifts: ordinaryPriorGifts,
    giftDate: input.giftDate,
    donor: input.donor,
    // 요건 미충족이면 특례 귀속 재산도 일반 증여다. 평가액 0원인 일반 재산도 메인 경로와 같이 있는 것으로 본다
    hasCurrentGift:
      input.giftItems.length === 0 ||
      partition.ordinaryItems.length > 0 ||
      effectiveOrdinaryGrossValue > 0 ||
      (!specialStream.isEligible && partition.specialItems.length > 0),
    donorPaidTaxAddition: 0, // 특례 신고의 대납은 ⑧·⑫가 막는다
    // 특례에서 일반으로 넘어온 가액이 있으면 그 몫은 증여다. 요건 미충족이면 특례 귀속 재산도 일반 증여로 함께 본다
    nothingTaxable: nothingTaxableReason(
      specialStream.isEligible ? partition.ordinaryItems : twoStreamItems,
      (item) => valuationMap.get(item) ?? 0,
      exemptAmount,
      specialStream.isEligible ? specialStream.excessToOrdinary + fbNonBusinessToOrdinary : 0,
    ),
    exemptLaws,
    lawRef: [
      partition.specialItems.length > 0 ? specialNoPriorAdditionCitation(input.giftDate) : "",
      aggExclItems.length > 0 ? GIFT_LAW.AGGREGATION_EXCLUDED_PROVISO : "",
    ].filter(Boolean).join(" · "),
  });
  allBreakdown.push(...priorAggregation.breakdown);
  allWarnings.push(...priorAggregation.warnings);
  allLaws.add(GIFT_LAW.AGGREGATION_SAME_PERSON);

  const aggregatedOrdinaryValue = ordinaryNetValue + priorAggregation.totalAmount;
  allBreakdown.push({
    label: "일반 스트림 합산 증여가액",
    amount: aggregatedOrdinaryValue,
    lawRef: GIFT_LAW.TAXABLE_VALUE,
    note: `일반 자산 ${ordinaryNetValue.toLocaleString("ko-KR")} + 일반 prior ${priorAggregation.totalAmount.toLocaleString("ko-KR")}`,
  });

  // ─────────────────────────────────────────────
  // STEP 3 (일반 스트림): §53·§53의2 공제
  // ─────────────────────────────────────────────
  // 부표 3 ⑨ — 일반 스트림만. N 하한에도 같은 값(gift-tax.ts와 같음)
  const priorMarriageBirth = computePriorMarriageBirthReapply(priorAggregation.matchedPriorGifts, input.donor);
  const undeductedPrior = priorUndeductedAmount(
    input.priorGiftsWithin10Years,
    priorAggregation,
    input.deductionInput.donorRelation,
    appliedPriorMarriageBirth(priorMarriageBirth, input.deductionInput.donorRelation, input.giftDate),
  );
  const deductionResult = calcGiftDeductions(
    input.deductionInput,
    aggregatedOrdinaryValue,
    input.giftDate,
    ordinaryNetValue, // 합산 사전증여 P_i 도출용(안분 분자·분모는 합산 후 과세가액 V_i 가중)
    undeductedPrior,
    priorMarriageBirth,
  );
  const totalDeduction = deductionResult.totalDeduction;
  allBreakdown.push(...deductionResult.breakdown);
  for (const law of deductionResult.appliedLaws) allLaws.add(law);
  allWarnings.push(...(deductionResult.warnings ?? []));

  // §54 일반 스트림 몫 — §53·§53의2 뒤 잔액을 넘지 못한다. 과세가액·§53 소진·§57 기준은 영향받지 않는다.
  const ordinaryLossCap = capGiftDisasterLossToBalance(
    sumGiftDisasterLoss(lossSplit.ordinary),
    aggregatedOrdinaryValue - totalDeduction,
    "일반 스트림",
  );
  const ordinaryLossApplied = ordinaryLossCap.applied;
  allWarnings.push(...ordinaryLossCap.warnings);
  if (ordinaryLossApplied > 0) {
    allBreakdown.push({
      label: "일반 스트림 재해손실공제 ㉛",
      amount: -ordinaryLossApplied,
      lawRef: GIFT_LAW.DISASTER_DEDUCTION,
      note: "§55①4호 — §53·§53의2 공제 뒤 과세표준에서 차감",
    });
    allLaws.add(GIFT_LAW.DISASTER_DEDUCTION);
  }

  // ─────────────────────────────────────────────
  // STEP 4 (일반 스트림): 과세표준 (§55)
  // ─────────────────────────────────────────────
  // 특례 미적격이면 특례 귀속 자산도 일반 스트림 과세가액에 들어간다(effectiveOrdinaryGrossValue 폴백) —
  //   그 자산의 감정가 신고도 §20의3② 1호 요건으로 센다(2026-12-18 전에는 빠져 1호 300만 미공제 · 세액 873,000원 차이).
  const ordinaryStreamItems = specialStream.isEligible
    ? partition.ordinaryItems
    : [...partition.ordinaryItems, ...partition.specialItems];
  // 특례 감정가 자산이 일반 스트림으로 일부 넘어가면 그 몫도 감정가액으로 신고한 것이다(§20의3② — specialSpill 주석)
  const hasAppraisalValuation = ordinaryStreamItems.some(isAppraised) || specialSpillAppraised;
  // 2·3호 수수료는 한 번만 공제 — 일반 스트림에 재산이 있으면 일반이 맡고, 일반 과세가액이 흡수하지 못한 몫은
  //   합산배제 스트림으로 넘긴다(appraisalFee23GoesToMainStream · mainStreamAppraisalFee).
  const fee23ToMain = appraisalFee23GoesToMainStream(ordinaryStreamItems.length, aggExclItems.length);
  const { result: appraisalFee, carry23 } = mainStreamAppraisalFee(
    feeSplit.rest,
    { hasAppraisalValuation, taxType: "gift", baseDate: input.giftDate },
    {
      fee23ToMain,
      excludedStreamExists: aggExclItems.length > 0,
      capacity: aggregatedOrdinaryValue - totalDeduction - ordinaryLossApplied,
      taxBaseMinimum: giftTaxBaseMinimum(input.giftDate),
    },
  );
  const excludedFee23: "all" | number = fee23ToMain ? carry23 : "all";

  // 합산배제 스트림 (H-30·G-4) — 특례·일반과 독립. M-2: 일반 스트림이 수수료 차감했으면 재차감 방지.
  const aggExcl =
    aggExclItems.length > 0
      ? calcAggregationExcludedStream(aggExclItems, input, brackets, hasAppraisalValuation, excludedFee23)
      : null;
  if (aggExcl) {
    allBreakdown.push(...aggExcl.breakdown);
    for (const w of aggExcl.warnings) allWarnings.push(w);
  }
  // 외국납부세액공제는 아래 일반 스트림(STEP 7)에서만 뺀다 — 특례분이 따로 계산되면 외국 재산이 그쪽일 수 있어
  //   확인 필요 안내(사용자 결정 2026-12-19). 합산배제 스트림이 이미 같은 안내를 냈으면 한 번만.
  if (
    (input.creditInput?.foreignTaxPaid ?? 0) > 0 &&
    specialStream.isEligible &&
    partition.specialItems.length > 0 &&
    !allWarnings.includes(GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE)
  ) {
    allWarnings.push(GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE);
  }
  // §20의3②·④ 수수료 안내 — 두 스트림을 합쳐 한 번(giftAppraisalFeeNotices 주석)
  allWarnings.push(
    ...giftAppraisalFeeNotices(input.appraisalFee, {
      anyStreamHasAppraisalValuation:
        hasAppraisalValuation || aggExclItems.some(isAppraised) || (specialStream.appraisalFee ?? 0) > 0,
      deductedTotal: appraisalFee.total + (aggExcl?.appraisalFee ?? 0) + (specialStream.appraisalFee ?? 0),
      specialSplitUnresolved: feeSplit.splitUnresolved,
      baseDate: input.giftDate,
    }),
  );

  const rawOrdinaryTaxBase = Math.max(
    0,
    aggregatedOrdinaryValue - totalDeduction - ordinaryLossApplied - appraisalFee.total,
  );
  const ordinaryTaxBase =
    rawOrdinaryTaxBase < giftTaxBaseMinimum(input.giftDate) ? 0 : rawOrdinaryTaxBase;
  allBreakdown.push({
    label: "일반 스트림 과세표준",
    amount: ordinaryTaxBase,
    lawRef: GIFT_LAW.TAX_BASE,
  });

  // ─────────────────────────────────────────────
  // STEP 5 (일반 스트림): 산출세액 §56
  // ─────────────────────────────────────────────
  const ordinaryComputedTax = calcInheritanceGiftTax(ordinaryTaxBase, brackets);
  allLaws.add(GIFT_LAW.TAX_RATE);
  allBreakdown.push({
    label: "일반 스트림 산출세액",
    amount: ordinaryComputedTax,
    lawRef: GIFT_LAW.TAX_RATE,
  });

  // ─────────────────────────────────────────────
  // STEP 5.5 (일반 스트림): 가산재산 산출세액·과표 보정 — 사망 안분 / R-6 drop-out (메인 STEP 6.5와 공용)
  // ─────────────────────────────────────────────
  const effectivePriorAggregation = resolveEffectivePriorAggregation(
    priorAggregation,
    ordinaryTaxBase,
    ordinaryNetValue,
    ordinaryLossApplied,
  );
  allWarnings.push(...giftDisasterLossPriorPathNotices(priorAggregation, ordinaryLossApplied));

  // ─────────────────────────────────────────────
  // STEP 6 (일반 스트림): §57 세대생략 할증
  // ─────────────────────────────────────────────
  const donorGroup = getDonorGroup(input.donor);
  const surchargeResult = calcGiftGenerationSkipSurchargeWithLimit(
    ordinaryComputedTax,
    donorGroup,
    input.isMinorDonee,
    effectiveOrdinaryGrossValue,
    effectivePriorAggregation,
    ordinaryTaxBase,
    input.giftDate,
    input.isSubstituteGift,
  );
  allBreakdown.push(...surchargeResult.breakdown);
  if (surchargeResult.detail !== null) {
    allLaws.add(GIFT_LAW.GENERATION_SKIP);
    if (surchargeResult.detail.surchargeRate === 0.4) {
      allLaws.add(GIFT_LAW.SURCHARGE_MINOR_OVER_2B);
    }
  }
  // §45의5② 특정법인 증여세 한도 — 창업자금·가업승계분은 일반 증여와 따로 과세하므로(조특법 §30의5⑪) 일반분만 본다.
  //   특례 자산의 값이 일반분으로 넘어왔거나(specialSpill) 요건 미충족이면 특례 자산도 일반분의 재산으로 센다
  const cap = applyDeemedGiftTaxCap({
    items: specialStream.isEligible && !specialSpill ? [...partition.ordinaryItems, ...aggExclItems] : input.giftItems,
    aggregatedPriorGiftCount: priorAggregation.matchedPriorGifts.length,
    aggregatedGiftValue: aggregatedOrdinaryValue,
    totalDeduction,
    computedTax: ordinaryComputedTax,
    surcharge: surchargeResult.additionalSurcharge,
  });
  if (cap.binds) allLaws.add(GIFT_LAW.SPECIFIC_CORP_LIMIT);
  allBreakdown.push(...cap.breakdown);
  allWarnings.push(...cap.warnings);
  const ordinaryTotalWithSurcharge = cap.computedTax + cap.surcharge;

  // ─────────────────────────────────────────────
  // STEP 7 (일반 스트림): §58 + §69 세액공제
  //   T-09: 2-스트림 경로에서 specialTreatmentCredit=0 강제
  //         → creditInput에서 specialTreatment를 제거하여 전달
  // ─────────────────────────────────────────────
  const ordinaryCreditInput = {
    ...input.creditInput!,
    specialTreatment: undefined as undefined, // T-09: 2-스트림 시 일반 스트림에서 특례 크레딧 0
  };
  // 구 §41의2② 초과배당 소득세 상당액 — 일반 스트림 산출세액에서 공제
  const creditResult = calcGiftTaxCredits({
    excessDividend: { items: input.giftItems, giftDate: input.giftDate },
    creditInput: ordinaryCreditInput,
    computedTax: cap.computedTax,
    generationSkipSurcharge: cap.surcharge,
    giftDate: input.giftDate, // §69 신고세액공제율 증여연도 기준 (H-21 — 미전달 시 3% 고정 버그)
    foreignPropertyRatio: options.foreignPropertyRatio,
    giftAmount: ordinaryNetValue,
    priorGiftComputedTax: effectivePriorAggregation.totalComputedTax,
    priorGiftAddedTaxBase: effectivePriorAggregation.priorAddedTaxBase,
    aggregatedTaxBase: ordinaryTaxBase,
    // 2001.1.1. 전 증여분 구 §58② 재산가액 비율 — 일반 스트림 가산 증여재산가액·합산 증여가액
    priorGiftAddedValue: priorAggregation.totalAmount,
    aggregatedGiftValue: aggregatedOrdinaryValue,
    // 과소신고 — 특례가 요건 미충족으로 일반분 하나가 된 신고(둘 이상이면 과소신고가 막힌다)
    reportedFiling: resolveGiftReportedFiling({
      input,
      hasCurrentGift: effectiveOrdinaryGrossValue > 0,
      taxBase: ordinaryTaxBase,
      matchedPriorGifts: priorAggregation.matchedPriorGifts,
      surchargeDetail: surchargeResult.detail,
      cappedSurcharge: cap.binds ? cap.surcharge : undefined,
    }),
  });
  allBreakdown.push(...creditResult.breakdown);
  for (const law of creditResult.appliedLaws) allLaws.add(law);
  if (creditResult.excessDividendWarning) allWarnings.push(creditResult.excessDividendWarning);
  allWarnings.push(...giftReportedFilingWarnings(creditResult, { giftDate: input.giftDate, farmlandReduction: 0 }));
  if (effectiveOrdinaryGrossValue === 0 && creditResult.filingCredit > 0 && isUnderReportedOnTime(input)) {
    allWarnings.push(ordinaryRemainderReportNotice());
  }

  // ─────────────────────────────────────────────
  // STEP 8: 최종 납부세액 합산
  //   특례 스트림 세액(§69 배제) + 일반 스트림 세액(§57·§58·§69)
  // ─────────────────────────────────────────────
  const ordinaryFinalTax = Math.max(
    0,
    ordinaryTotalWithSurcharge - creditResult.totalCredit,
  );
  const finalTax = specialStream.finalTax + ordinaryFinalTax + (aggExcl?.finalTax ?? 0);

  allBreakdown.push(
    {
      label: "특례 스트림 납부세액",
      amount: specialStream.finalTax,
    },
    {
      label: "일반 스트림 납부세액",
      amount: ordinaryFinalTax,
    },
    ...(aggExcl
      ? [{ label: "합산배제 스트림 납부세액", amount: aggExcl.finalTax }]
      : []),
    {
      label: "최종 납부세액 합계",
      amount: finalTax,
      note: aggExcl
        ? "= 특례 스트림 + 일반 스트림 + 합산배제 스트림"
        : "= 특례 스트림 + 일반 스트림",
    },
  );

  // ─────────────────────────────────────────────
  // STEP 9: 결과 detail 조립
  // ─────────────────────────────────────────────
  // ⑮ 한도 — 공제(calcGiftTaxCredits)와 같은 헬퍼(2001.1.1. 전 증여분은 구 §58② 재산가액 비율)
  const limit58 = giftPriorTaxCreditLimit({
    giftDate: input.giftDate,
    computedTax: ordinaryComputedTax,
    priorAddedTaxBase: effectivePriorAggregation.priorAddedTaxBase,
    aggregatedTaxBase: ordinaryTaxBase,
    priorAddedValue: priorAggregation.totalAmount,
    aggregatedValue: aggregatedOrdinaryValue,
  });
  const priorGiftCreditDetail =
    effectivePriorAggregation.totalComputedTax > 0
      ? {
          priorComputedTax: effectivePriorAggregation.totalComputedTax,
          priorAddedTaxBase: effectivePriorAggregation.priorAddedTaxBase,
          aggregatedTaxBase: ordinaryTaxBase,
          creditLimit: limit58.limit,
          ...(limit58.valueRatio
            ? { valueRatio: { priorAddedValue: priorAggregation.totalAmount, aggregatedValue: aggregatedOrdinaryValue } }
            : {}),
          priorPaidCredit: creditResult.giftTaxCredit,
          // 사망 안분·§58① 단서·겹쳐 쌓이지 않는 합산 echo — 메인·2-스트림 공용(gift-prior-effective.ts)
          ...priorGiftCreditEcho(priorAggregation),
        }
      : null;

  const bracketLabel = formatBracketRate(ordinaryTaxBase, brackets);
  const filingFormRows = buildFilingFormRows({
    grossGiftValue: effectiveOrdinaryGrossValue,
    debtAmount: assumedDebtTotal,
    priorTotal: priorAggregation.totalAmount,
    totalDeduction,
    taxBase: ordinaryTaxBase,
    bracketRateLabel: bracketLabel,
    computedTax: cap.computedTax,
    generationSkipDetail: surchargeResult.detail,
    ...(cap.binds ? { cappedSurcharge: cap.surcharge } : {}),
    priorGiftCreditDetail,
    reportingCredit: creditResult.filingCredit,
    // 별지 최하단(⑫/⑱)은 일반분 산식 "⑦−⑩−⑪"이므로 일반 스트림 결정세액만 전달.
    // 특례세액은 별도 카드(specialStreamTax)로 표시 (메인 경로 gift-tax.ts 규약과 동일).
    finalTax: ordinaryFinalTax,
    hasPriorGifts: priorAggregation.matchedPriorGifts.length > 0,
    filingCreditBase: creditResult.filingCreditBase,
    // §69 신고세액공제율 — 미전달 시 별지 서식 라벨이 3% 고정(gift-filing-form-rows `?? 0.03`)이 되어
    //   계산이 적용한 증여연도별 율(2017 7%·2018 5%)과 어긋난다 (메인 경로 gift-tax.ts:403과 동일 전달).
    filingCreditRate: creditResult.filingCreditRate,
    filingCreditReported: creditResult.filingCreditReported !== undefined,
    foreignTaxCredit: creditResult.foreignTaxCredit,
    excessDividendCredit: creditResult.excessDividendIncomeTaxCredit,
    exemptTotal: exemptAmount,
    disasterLossTotal: ordinaryLossApplied,
    appraisalFeeTotal: appraisalFee.total,
  });

  // 가산세(국기법 §47의2·§47의3·§47의4)·분납(§70②) — 특례분(별지 제10호의2)·일반분(별지 제10호, 한도 초과분 포함)·
  // 합산배제분·명의신탁분은 서로 다른 신고서다. 스트림이 둘 이상이면 서식(신고)별로 산정하고 결정세액은 그대로 둔다
  // (gift-penalty-streams.ts). 한 스트림뿐이면 종전과 같은 신고 단위 1회.
  //   분납 신설(2001.1.1.) 전 신고기한분은 분납 없음 — 화면 카드·⑧과 같은 술어(§68① 증여일 기준 3개월).
  const penaltyTaxes: GiftStreamTaxes = {
    ...(effectiveOrdinaryGrossValue > 0 ? { ordinary: ordinaryFinalTax } : {}),
    ...(specialStream.isEligible && partition.specialItems.length > 0
      ? { special: specialStream.finalTax }
      : {}),
    ...(aggExcl
      ? splitAggregationExcludedTaxes(aggExclItems, aggExcl, input, brackets, hasAppraisalValuation, excludedFee23)
      : {}),
  };
  const penalty = assessGiftPenaltyAndSplit({
    taxes: Object.keys(penaltyTaxes).length > 0 ? penaltyTaxes : { ordinary: ordinaryFinalTax },
    combinedFinalTax: finalTax,
    input,
    ordinaryEraTaxes: {
      computedTax: ordinaryComputedTax,
      surcharge: surchargeResult.additionalSurcharge,
      priorGiftTaxCredit: creditResult.giftTaxCredit,
      taxBase: ordinaryTaxBase,
      reportedTaxBase: input.creditInput.reportedTaxBase,
    },
  });
  allWarnings.push(...penalty.notices);

  const partialResult = {
    // 일반 스트림 기준 필드 (filingFormRows와 신고서 표시용)
    grossGiftValue: effectiveOrdinaryGrossValue,
    exemptAmount,
    aggregatedGiftValue: aggregatedOrdinaryValue,
    // 동시증여 §46①2호 안분 분모용 echo — 일반 스트림 순 과세가액·합산 사전증여 미공제분 (메인 경로와 같은 필드)
    netCurrentGiftValue: ordinaryNetValue,
    priorUndeductedAmount: undeductedPrior,
    ...(priorGiftsNotAggregated ? { priorGiftsNotAggregated } : {}),
    totalDeduction,
    taxBase: ordinaryTaxBase,
    computedTax: cap.computedTax,
    generationSkipSurcharge: cap.surcharge,
    totalTaxCredit: creditResult.totalCredit,
    finalTax,
    deductionDetail: deductionResult,
    creditDetail: creditResult,
    valuationResults: allValuationResults,
    breakdown: allBreakdown,
    appliedLaws: Array.from(allLaws),
    warnings: allWarnings,
    appliedLawDate,
    donorGroup,
    additionalGenerationSkipSurcharge: cap.surcharge,
    generationSkipSurchargeDetail: surchargeResult.detail,
    generationSkipProvisoApplied: input.isSubstituteGift === true ? true : undefined,
    priorGiftCreditDetail,
    filingFormRows,
    // 별지 제10호서식 (기본값)
    publicInterestExclusion: 0,
    publicTrustExclusion: 0,
    disabledTrustExclusion: 0,
    // 별지 ㉒ §47 채무액 — 일반 스트림 채무 (besshi10·결과뷰 요약 모두 일반 스트림 컨텍스트).
    //   특례 자산 채무는 specialStreamDebt로 분리 (2-스트림 카드 표시) — 자기일관성 유지.
    debtAssumed: assumedDebtTotal,
    disasterLossDeduction: ordinaryLossApplied, // ㉛ §54 (일반 스트림 몫)
    disasterLossDetail: toGiftDisasterLossDetail(lossSplit.ordinary, lossSplit.special),
    appraisalFeeDeduction: appraisalFee.total,
    appraisalFeeDetail: appraisalFee,
    interestEquivalent: 0,
    museumDeferredTax: 0,
    /**
     * 🔴 G-07 B1·B3: 가산세(㊼신고불성실·㊽납부지연)·총 납부세액·(52) 분납 — 입력(`input.filingPenalty`)이
     * 없으면 0이다. 스트림이 둘 이상이면 서식별 몫을 `penaltyStreams`로 싣는다.
     */
    ...giftPenaltyResultFields(penalty, finalTax),
    publicInterestPenalty: 0,
    installmentPayment: 0,
    // 합산배제증여재산 별도 스트림 echo (H-30·G-4) — 결과뷰 별도 카드. 빈 배열이면 undefined(현행 보존).
    aggregationExcludedDetail: aggregationExcludedDetailOf(aggExcl),
    // 2-스트림 전용 결과 필드 (T-03)
    specialStreamTax: specialStream.finalTax,
    ordinaryStreamTax: ordinaryFinalTax,
    specialStreamAggregatedValue: specialStream.aggregatedValue,
    // 결과 ⑦ 특례 세액 산식 줄 — 한도 안 과세가액·종전 특례 기납부세액(엔진 산식 그대로 echo)
    specialStreamEligibleValue: specialStream.eligibleValue,
    specialStreamPriorTaxPaid: specialStream.priorSpecialTaxPaid || undefined,
    // §58② 한도(gift-special-prior-credit.ts) — 낸 세액이 있을 때만. 결과 ⑦이 「한도까지만 공제」를 손계산되게 보인다
    specialStreamPriorTaxCreditLimit: specialStream.priorSpecialTaxCreditLimit,
    specialStreamPriorAddedTaxBase: specialStream.priorSpecialAddedTaxBase,
    specialStreamComputedTax: specialStream.priorSpecialTaxCreditLimit !== undefined ? specialStream.grossSpecialTax : undefined,
    specialStreamTaxBase: specialStream.priorSpecialTaxCreditLimit !== undefined ? specialStream.taxBase : undefined,
    // 가업승계 연도 걸친 합산 — 회차별 세율 몫(결과 ⑦ 회차별 산식 줄)
    specialStreamRatePortions: specialStream.ratePortions,
    specialStreamAppraisalFee: specialStream.appraisalFee,
    // 특례분 §54 재해손실공제 — 별지 제10호의2서식 ㉓
    specialStreamDisasterLoss: specialStream.disasterLoss,
    // 특례 자산 §47① 인수 채무 (한도 차감분) — 2-스트림 카드 표시용
    specialStreamDebt: Math.min(specialItemsDebt, specialItemsValue) || undefined,
    // 특례 과세가액을 넘어 일반 스트림에서 뺀 인수 채무 (§47① 전액 차감 — 적격일 때만)
    specialStreamDebtExcessToOrdinary: specialDebtExcessToOrdinary || undefined,
    // 특례 스트림 자산 id (적격일 때만) — 부표1 본문에서 뺀다(별지 제10호의2서식 부표 대상, RO2612 B2-04)
    specialStreamItemIds: specialStream.isEligible ? partition.specialItems.map((i) => i.id) : undefined,
    // U-17 가업자산상당액 echo — 특례 적격 + 총자산 입력 자산이 있을 때만 (결과 ⑦ 자산별 산식 줄)
    ...(specialStream.isEligible && fbEquivalent && fbEquivalent.detail.length > 0
      ? {
          familyBusinessAssetEquivalent: specialItemsValue,
          familyBusinessNonBusinessPortion: fbEquivalent.nonBusinessPortion,
          familyBusinessAssetEquivalentDetail: fbEquivalent.detail,
        }
      : {}),
  };
  // H-47: 별지10호 ㊿ 자진납부는 서식 산식(㊳ 산출세액 계 − 세액공제)상 일반 스트림 결정세액이어야 한다.
  //   partialResult.finalTax는 특례+일반(+합산배제) combined이므로 그대로 쓰면 ㊿가 filingFormRows ⑫와 어긋난다.
  //   → 일반 스트림 결정세액(ordinaryFinalTax)으로 교체. 특례·합산배제는 별도 카드(specialStreamTax·aggregationExcludedDetail).
  const besshi10Rows = buildBesshi10Rows(
    input,
    { ...partialResult, finalTax: ordinaryFinalTax },
    brackets,
  );

  return {
    ...partialResult,
    besshi10Rows,
    specialTreatmentType: input.creditInput?.specialTreatment, // M-3: §71② 연부연납 15년 구분 echo
    // §71②2호가 「§30의6에 따른 과세특례를 적용받은 증여재산」 — 선택이 아니라 적격(연령·영위기간 등) 여부로 15년을 가른다
    specialTreatmentEligible: specialStream.isEligible,
  };
}
