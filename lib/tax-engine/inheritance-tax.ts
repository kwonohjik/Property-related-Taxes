/**
 * 상속세 메인 계산 엔진 (상증법 §11~§30)
 *
 * 계산 파이프라인:
 *   1. 재산 평가 (property-valuation.ts)
 *   2. 비과세 차감 (exemption-evaluator.ts)
 *   3. 장례비·채무 차감 (§14)
 *   4. 사전증여재산 합산 (§13 — 10년/5년)
 *   5. 상속세 과세가액 확정
 *   6. 상속공제 적용 (§18~§24)
 *   7. 과세표준 = 과세가액 - 공제
 *   8. 산출세액 = 누진세율 (§26)
 *   9. 세대생략 할증 (§27)
 *  10. 세액공제 (§28~§30·§69)
 *  11. 결정세액 = 산출 + 할증 - 공제
 *
 * Pure Engine: DB 호출 없음, 입력 검증 없음 (Orchestrator 담당)
 */

import { INH } from "./legal-codes";
import { TAX_CREDIT } from "./legal-codes";
import { PENALTY } from "./legal-codes";
import { runEstateValuationSteps } from "./inheritance-tax-estate-steps";
import { runInheritanceDeductionStep } from "./inheritance-tax-deduction-step";
import type {
  InheritanceTaxInput,
  InheritanceTaxResult,
  CalculationStep,
} from "./types/inheritance-gift.types";
import type {
} from "./types/inheritance-deduction-detail.types";

import {
} from "./exemption-evaluator";
import {
} from "./deductions/inheritance-deductions";
import {
  calcInheritanceGiftFilingPenalty,
  calcInheritanceGiftLatePayment,
  inheritanceGiftPenaltyNotices,
} from "./inheritance-gift-penalty";
import { calcCulturalHeritageDeferral } from "./inheritance-cultural-heritage-deferral";
import { netTaxAfterCulturalDeferral } from "./inheritance-cultural-heritage-deferral";
import {
  DEFAULT_INHERITANCE_GIFT_BRACKETS,
  calcInheritanceGiftTax,
  findApplicableBracket,
} from "./inheritance-gift-common";
import { calcInheritanceTaxCredits, CORPORATE_EXEMPTION_CREDIT_LIMIT_NOTICE } from "./inheritance-gift-tax-credit";
import { allocationDebtItems, isNonResidentExcludedDebt } from "./inheritance-tax-estate-steps";
import { sumFinancialInstitutionDebtRows } from "./inheritance-tax-financial-rows";
import { derivePaymentInKindGifts } from "./credits/payment-in-kind";
import { corporateBequestUnassignedDebtNotice } from "./inheritance-unassigned-debt";
import { specialPriorGiftZeroTaxWarnings } from "@/lib/calc/prior-gift-auto-tax-special";
import { buildFamilyBusinessPostMgmtMeta } from "./credits/family-business-postmgmt-orchestrator";
import { computeCorporateExemptionStep } from "./inheritance-corporate-exemption-step";
import { addCorporateLegateeGiftCredit, omittedCorporateLegateeGiftTax } from "./inheritance-corporate-exemption-step";
import { corporateTaxBaseInAllocation } from "./inheritance-allocation-corporate";
import { corporateLegateeIds, withoutCorporateLegateeGifts } from "./inheritance-bequest-recipients";
import { INH_FOREIGN_CREDIT_NOT_CROSS_CHECKED_NOTICE } from "./credits/foreign-tax-credit";
import { assignedHeirIds, giftOnlyLegateeNotice } from "./inheritance-bequest-recipients";
import { isGiftCreditValueRatioEra } from "./inheritance-gift-credit-value-ratio";
import { corporateExemptionArticleLabel } from "./inheritance-corporate-shareholder-era";
import { corporateExemptionLawRef } from "./inheritance-corporate-shareholder-era";
import { bequestExemptedPayableTotal } from "./inheritance-corporate-exemption";
import { mergeCorporateBequestExemption } from "./inheritance-corporate-exemption-step";
import { allocationSourceParams } from "./inheritance-allocation-source";
import { computeInheritanceTaxBase } from "./inheritance-tax-base-step";
import { calcHeirAllocation } from "./inheritance-allocation";
import { keepLiteralWhenTaxIncreases } from "./inheritance-allocation-net-share";
import { inheritanceFilingForm9Echo } from "./inheritance-filing-form9-echo";
import { allocationCreditsChanged, reconcileSummaryWithAllocation } from "./inheritance-summary-reconcile";
import { allocateFilingCreditByLargestRemainder } from "./inheritance-allocation-filing-credit";
import { assertReportedFiling } from "./credits/inheritance-filing-credit";
import { filedPortionOfGifts } from "./credits/inheritance-filing-credit";
import { reportedFilingWarnings } from "./credits/inheritance-filing-credit";
import { wholeReinheritNotice } from "./credits/short-term-reinheritance";
import { heirGiftCreditBasisFrom } from "./inheritance-gift-credit-heir-limit";
import { computeGenerationSkipSurcharge } from "./inheritance-generation-skip";
import { derivePriorGiftTaxBase } from "./inheritance-prior-gift-taxbase";
import { buildSummaryCategory } from "./inheritance-asset-category";
import { computeLegalShares } from "./inheritance-legal-share";
import { isForProfitCorporate } from "./inheritance-gift-common";
import { isInheritanceTaxPayer } from "./inheritance-gift-common";
import { ratePercent } from "./tax-utils";
import { safeMultiplyThenDivide } from "./tax-utils";
import { belowTaxBaseMinimumNote } from "./tax-base-minimum";
import type { TaxBracket } from "./types";
import { duplicateHeirWarnings } from "@/lib/calc/cohabitant-duplicate-heir-rule";

/**
 * §26 세율 연혁 — 1999.12.28. 개정(법률 제6048호) 부칙 §2: 2000.1.1. 이후 상속개시분부터 현행표(30억 초과 50%).
 * 그 전(1997.1.1. 시행본 = 1999.1.1. 시행본)은 10억~50억 40%·50억 초과 45%. 1997.1.1. 전은 ⑧·⑫가 막는다.
 * 부칙 §5(2000 이후 상속에 2000 전 증여분을 합산해 30억 초과 시 종전 세율 안분)는 구현하지 않았다 — 확인 필요.
 */
export const INHERITANCE_BRACKETS_PRE_2000: TaxBracket[] = [
  { min: 0,             max: 100_000_000,   rate: 0.10, deduction: 0           },
  { min: 100_000_001,   max: 500_000_000,   rate: 0.20, deduction: 10_000_000  },
  { min: 500_000_001,   max: 1_000_000_000, rate: 0.30, deduction: 60_000_000  },
  { min: 1_000_000_001, max: 5_000_000_000, rate: 0.40, deduction: 160_000_000 },
  { min: 5_000_000_001, max: null,          rate: 0.45, deduction: 410_000_000 },
];

/** 상속개시일이 2000.1.1. 전이면 종전 §26 표, 아니면 주입된 현행 표 */
export function resolveInheritanceBrackets(deathDate: string, current: TaxBracket[]): TaxBracket[] {
  return deathDate && deathDate < "2000-01-01" ? INHERITANCE_BRACKETS_PRE_2000 : current;
}

// ============================================================
// 상속세 메인 계산
// ============================================================

export interface InheritanceTaxEngineOptions {
  /** §26 누진세율 구간 (DB에서 로드; 기본값 사용 시 undefined) */
  brackets?: TaxBracket[];
  /** @deprecated 도달 불가 — 미사용. §29 한도는 creditInput.foreignInheritanceTaxBase + 엔진 taxBase로 계산. */
  foreignPropertyRatio?: number;
}

/**
 * 상속세 전체 계산
 *
 * @param input 상속세 계산 입력
 * @param options 세율 구간 등 옵션
 */
export function calcInheritanceTax(
  input: InheritanceTaxInput,
  options: InheritanceTaxEngineOptions = {},
): InheritanceTaxResult {
  return keepLiteralWhenTaxIncreases((keepNegativeShares) => computeInheritanceTax(input, options, keepNegativeShares));
}

function computeInheritanceTax(
  input: InheritanceTaxInput,
  options: InheritanceTaxEngineOptions,
  keepNegativeShares: boolean,
): InheritanceTaxResult {
  const brackets = resolveInheritanceBrackets(input.deathDate, options.brackets ?? DEFAULT_INHERITANCE_GIFT_BRACKETS);
  const appliedLawDate = input.deathDate;
  const allBreakdown: CalculationStep[] = [];
  const allWarnings: string[] = [];
  const allLaws: Set<string> = new Set([INH.TAXABLE_VALUE]);

  // ─────────────────────────────────────────────
  // STEP 0.5: §53 증여재산공제 사전 도출 (상증법 §53, KoreanLaw mst 276123 검증 2026-06-01)
  //   상속세 모드 UI(GiftRowEditor)는 giftTaxBase 입력란이 없어(증여세 모드 전용) 항상 undefined.
  //   → doneeId → heirs.relation → §53 관계공제(배우자 6억·직계비속 5천 등, 수증자 단위 10년 통산)를
  //     미리 도출하여 이후 전 STEP(§19 배우자공제·§24 종합한도·STEP 13 상속인별 배부)에서 일관 사용.
  //   ① giftTaxBase 명시 건은 보존(회귀 0) ② doneeId/관계 기반 도출 ④ legatee·corporate·orphan 미개입.
  //   이후 `input.preGiftsWithin10Years` 직접 참조 금지 — `preGifts`로 통일.
  // ─────────────────────────────────────────────
  const preGifts =
    input.preGiftsWithin10Years && input.heirs && input.heirs.length > 0
      ? derivePriorGiftTaxBase(input.preGiftsWithin10Years, input.heirs)
      : (input.preGiftsWithin10Years ?? []);

  /**
   * ─ STEP 1~5 — **재산 평가 · 비과세 · §14 차감 · §15 추정상속 · §13 사전증여 합산 · 과세가액**.
   *
   * `inheritance-tax-estate-steps.ts`로 분리했다(800줄 정책 — 이 함수가 772줄이었다).
   * 입력 4개(누적 배열 3 + `preGifts`)로 이음매가 좁고, 호출부가 **구조분해로 받으므로
   * 하류 참조가 하나도 바뀌지 않는다**.
   */
  const estate = runEstateValuationSteps(input, allBreakdown, allLaws, allWarnings, preGifts);
  const {
    collateralDebts,
    cutoffFilteredGifts,
    deductedBeforeAggregation,
    exemptAmount,
    exemptionDetail,
    grossEstateValue,
    nonFuneralDebts,
    presumedDetail,
    taxableEstateValue,
    valuationResults,
    priorGiftAggregated,
  } = estate;

  /**
   * ─ STEP 6 — **상속공제(§18~§24) + 종합한도(§24)**.
   *
   * `inheritance-tax-deduction-step.ts`로 분리했다(800줄 정책). 입력 5·출력 2로 이음매가 좁다.
   */
  const { deductionResult, totalDeduction, heirOnlyGifts } = runInheritanceDeductionStep(
    input, allBreakdown, allLaws, allWarnings, brackets, preGifts, estate,
  );

  // ─────────────────────────────────────────────
  // STEP 7: 과세표준 (상증법 §25 — 절사 규정 없음, 원 단위)
  //   §25①2호 감정평가수수료 공제 차감 (시행령 §20의3)
  // ─────────────────────────────────────────────
  const { appraisalFee, rawTaxBase, taxBaseMinimum, taxBase } = computeInheritanceTaxBase(
    input, taxableEstateValue, totalDeduction,
  );
  // §20의3②·④ 안내 — 결과 「주의 사항」(화면·PDF)에 싣는다. 2026-12-18 전에는 appraisalFeeDetail에만 있어 어디에도 안 보였다.
  allWarnings.push(...appraisalFee.warnings);
  const belowTaxBaseMinimum =
    taxBase === 0 && rawTaxBase > 0 ? { rawTaxBase, minimum: taxBaseMinimum } : undefined;

  if (appraisalFee.total > 0) {
    allBreakdown.push({
      label: "감정평가수수료 공제",
      amount: -appraisalFee.total,
      lawRef: INH.APPRAISAL_FEE,
    });
    allLaws.add(INH.APPRAISAL_FEE);
  }

  allBreakdown.push({
    label: "과세표준",
    amount: taxBase,
    lawRef: belowTaxBaseMinimum ? INH.TAX_BASE_MINIMUM : INH.TAX_RATE,
    note: belowTaxBaseMinimum ? belowTaxBaseMinimumNote(rawTaxBase, taxBaseMinimum) : undefined,
  });
  if (belowTaxBaseMinimum) allLaws.add(INH.TAX_BASE_MINIMUM);

  // ─────────────────────────────────────────────
  // STEP 8: 산출세액 (§26 누진세율)
  // ─────────────────────────────────────────────
  const computedTax = calcInheritanceGiftTax(taxBase, brackets);
  // ⑦ 산식 표시용 echo — 적용 한계세율·누진공제 (계산 영향 0, 동일 brackets 조회)
  const { rate: computedTaxAppliedRate, deduction: computedTaxProgressiveDeduction } =
    findApplicableBracket(taxBase, brackets);
  allLaws.add(INH.TAX_RATE);

  allBreakdown.push({
    label: `산출세액 (${INH.TAX_RATE} 누진세율)`,
    amount: computedTax,
    lawRef: INH.TAX_RATE,
  });

  // valuatedAmountById — STEP 8.5(genSkip) 및 STEP 13(calcHeirAllocation) 공유
  const valuatedAmountById = new Map(
    valuationResults.map((v) => [v.estateItemId, v.valuatedAmount]),
  );

  // ─────────────────────────────────────────────
  // STEP 8.5 + 9: 세대생략 할증 (§27) — inheritance-generation-skip.ts 분리 (800줄 정책)
  // ─────────────────────────────────────────────
  const genSkip = computeGenerationSkipSurcharge({
    input,
    computedTax,
    taxBase,
    estate,
  });
  const {
    generationSkipSurcharge,
    perHeirSurcharge,
    generationSkipDetail,
    nonHeirNonLegateeGifts,
  } = genSkip;
  allBreakdown.push(...genSkip.breakdown);
  if (genSkip.lawApplied) allLaws.add(INH.GENERATION_SKIP);
  allWarnings.push(...genSkip.notices);

  // ─────────────────────────────────────────────
  // STEP 10: 영리법인 사전증여 §28 증여세액공제 — inheritance-corporate-exemption-step.ts 분리
  // ─────────────────────────────────────────────
  // 유증도 받은 영리법인은 수유자 — 사전증여를 배부 엔진이 계산한다(STEP 13.0). 배부표를 만들지 않는 입력(레거시 전역 할증)과
  //   2001.1.1. 전 개시분은 종전대로 여기서 공제한다.
  // H-16: 레거시 전역 isGenerationSkip 경로 — 할증을 특정 상속인·수유자에 귀속할 수 없어 배부표를 만들지 않는다(STEP 13)
  const genSkipUnallocatable = perHeirSurcharge == null && generationSkipSurcharge > 0;
  const corporateLegatees =
    genSkipUnallocatable || isGiftCreditValueRatioEra(input.deathDate)
      ? new Set<string>()
      : corporateLegateeIds(input.heirs, input);
  const nonLegateeGifts = withoutCorporateLegateeGifts(preGifts, corporateLegatees);
  const corpStep = computeCorporateExemptionStep(
    nonLegateeGifts,
    input.deathDate,
    computedTax,
    taxBase,
    taxableEstateValue,
  );
  let corporateExemption = corpStep.corporateExemption; // STEP 13.2에서 유증분 합산
  const { corporateGiftTaxBase } = corpStep;
  allBreakdown.push(...corpStep.breakdown);
  for (const law of corpStep.appliedLaws) allLaws.add(law);

  // 과소신고 — §69는 신고기한 내 신고한 과세표준분에만 (상증령 §65의2, credits/inheritance-filing-credit.ts). 영리법인 사전증여
  //   공제(§28) 중 신고 때 빠뜨린 증여의 몫은 신고분 기준에서 빼지 않는다.
  const reportedTaxBase =
    input.filingPenalty?.filingStatus === "on_time" && input.filingPenalty.isUnderReported === true
      ? input.creditInput.reportedTaxBase
      : undefined;
  if (reportedTaxBase !== undefined) assertReportedFiling(reportedTaxBase, taxBase, input.deathDate, preGifts);
  let corporateCreditNotFiled =
    reportedTaxBase === undefined
      ? 0
      : (corpStep.corporateExemption?.amount ?? 0) -
        (computeCorporateExemptionStep(filedPortionOfGifts(nonLegateeGifts), input.deathDate, computedTax, taxBase, taxableEstateValue)
          .corporateExemption?.amount ?? 0);

  // STEP 10.5: §74 지정문화유산 등 징수유예 (상증령 §76① 비례 방식) — §69①1호 신고세액공제 기준에서 빼야 하므로
  //   세액공제 전에 계산한다. 결정세액(finalTax)에서는 빼지 않는다(별지9호 ㉗ 표시 + ㊲에서만 차감).
  //   분모 = 상속세 과세가액(서일46014-10683) · 세대생략 할증 중 문화유산 몫 포함(서면4팀-1746) — STEP 8.5 genSkip 이후.
  //   2022.12.31. 이전 개시분 3호·4호는 구 §12 2호 비과세라 STEP 2에서 빠졌다(deathDate 게이트). breakdown은 STEP 12 뒤 push.
  const culturalHeritageDeferral = calcCulturalHeritageDeferral({
    estateItems: input.estateItems,
    valuatedAmountById,
    computedTax,
    taxableEstateValue,
    debtDeduction: nonFuneralDebts,
    deathDate: input.deathDate,
    heirs: input.heirs,
    generationSkipDetail,
    exemptionItems: input.exemptions,
    exemptionResults: exemptionDetail?.itemResults,
    presumedItems: input.presumedItems,
    presumedAddedById: new Map((presumedDetail?.items ?? []).map((r) => [r.id, r.addedAmount])),
  });

  // ─────────────────────────────────────────────
  // STEP 11: 세액공제 (§28~§30·§69)
  // ─────────────────────────────────────────────
  // §28② 한도 분자는 증여재산 **과세표준** — 화면은 giftTaxBase를 보내지 않으므로 STEP 0.5와 같은
  //   §53 도출을 creditInput.priorGifts에도 적용한다. 미적용 시 calcGiftTaxCredit이 증여재산가액으로
  //   fallback해 한도가 부풀고(집행기준 28-20의4-2 화면 재현: 10,000,000 > 산출세액 9,500,000)
  //   배부표(도출 과세표준 사용)와 결정세액이 어긋난다.
  const creditInputForCredits =
    input.creditInput.priorGifts && input.heirs && input.heirs.length > 0
      ? { ...input.creditInput, priorGifts: derivePriorGiftTaxBase(input.creditInput.priorGifts, input.heirs) }
      : input.creditInput;
  // §28② 후단 상속인별 한도 기준값 — STEP 13.1에서 배부 결과로 채운 뒤 재계산(미설정 = 전단 합산 한도)
  let heirGiftCreditBasis: ReturnType<typeof heirGiftCreditBasisFrom> | undefined;
  const runCredits = (corporateExemptionAmount: number) =>
    calcInheritanceTaxCredits({
      creditInput: creditInputForCredits,
      computedTax,
      generationSkipSurcharge,
      foreignPropertyRatio: options.foreignPropertyRatio,
      taxableEstateValue,
      taxBase,
      deathDate: input.deathDate,
      // §69①2호 — 영리법인 면제(§3의2①)를 신고세액공제 기준에서 차감 (Path B fallback)
      corporateExemptionAmount,
      // 특례·§29·§30 상한에서 먼저 뺀다. §30③ 「제28조에 따라 공제되는 증여세액」 — 영리법인 사전증여분도 §28 공제다(STEP 13.2 합산 뒤에도 사전증여분만)
      corporatePriorGiftCredit: corporateExemption?.priorGiftCreditAmount ?? 0,
      // §69①1호 — §74 징수유예액도 신고세액공제 기준에서 차감 (STEP 13.1·13.2 재계산도 같은 클로저)
      culturalHeritageDeferredTax: culturalHeritageDeferral.deferredTax,
      heirGiftCreditBasis,
      decedentType: input.decedentType, // §29 거주자 요건
      ...(reportedTaxBase !== undefined
        ? { reportedFiling: { taxBase: reportedTaxBase, corporateExemptionAmount: corporateExemptionAmount - corporateCreditNotFiled } }
        : {}),
    });
  let creditResult = runCredits(corporateExemption?.amount ?? 0);

  let totalTaxCredit = creditResult.totalCredit;
  const creditBreakdownAt = allBreakdown.length; // STEP 13.2 재계산 시 같은 자리 교체
  allBreakdown.push(...creditResult.breakdown);
  for (const law of creditResult.appliedLaws) allLaws.add(law);

  // STEP 12: 결정세액 = 산출 + 할증 − 영리법인 면제(§3의2①) − 세액공제.
  //   배부 발동 시(Path A) STEP 13.5에서 배부표 합으로 정합. 미발동 시(Path B) 본 값. breakdown은 13.5 후 push.
  let finalTax = Math.max(
    0,
    computedTax + generationSkipSurcharge - (corporateExemption?.amount ?? 0) - totalTaxCredit,
  );

  // ─────────────────────────────────────────────
  // STEP 13: 상속인별 배부 (Phase C) — heirs·doneeId·세대생략 수유자가 제공된 경우
  // ─────────────────────────────────────────────
  let heirAllocationResult: ReturnType<typeof calcHeirAllocation> | undefined;
  // 자연인 상속인(corporate·legatee·isHeir=false 제외)이 1명 이상이면 항상 상속인별 배부.
  // 세대생략 수유자(isGenerationSkipBeneficiary)가 있어도 배부 진입 (D2 추가).
  // 영리법인 유증(§3의2②)도 배부 진입 — 유증분 면제세액은 배부 엔진이 산정한다(STEP 13.2).
  const hasCorporateBequest = input.heirs.some(
    (h) =>
      isForProfitCorporate(h) &&
      (input.estateItems ?? []).some((it) =>
        it.heirAllocations?.some((a) => a.heirId === h.id && a.amount > 0),
      ),
  );
  // 재산을 받은 납부의무자(수유자·비영리법인·상속포기자)만 있는 신고 — 상속인이 없거나 모두 포기해도 상증법 §3의2①은 수유자를
  //   「각자가 받았거나 받을 재산」 비율로 납부하게 한다(세액공제 리뷰 N-20). 받는 사람을 정하지 않은 재산이 있으면 나눌 비율이 없어 만들지 않는다.
  const recognizedExempt = new Set((exemptionDetail?.itemResults ?? []).filter((r) => r.exemptAmount > 0).map((r) => r.ruleId));
  const allAssigned = [
    ...input.estateItems,
    ...(input.exemptions ?? []).filter((e) => recognizedExempt.has(e.ruleId)),
    ...(input.presumedItems ?? []).filter((p) => (presumedDetail?.items ?? []).some((r) => r.id === p.id && r.addedAmount > 0)),
  ].every((it) => it.heirAllocations?.some((a) => a.amount > 0));
  const payerReceives = input.heirs.some(
    (h) =>
      isInheritanceTaxPayer(h, input.heirs) &&
      input.estateItems.some((it) => it.heirAllocations?.some((a) => a.heirId === h.id && a.amount > 0)),
  );
  const hasPayerBequest = payerReceives && allAssigned;
  const hasHeirAllocations =
    computeLegalShares(input.heirs).shares.length > 0 ||
    preGifts.some((g) => g.doneeId) ||
    input.heirs.some((h) => h.isGenerationSkipBeneficiary) ||
    hasCorporateBequest ||
    hasPayerBequest;

  if (payerReceives && !hasHeirAllocations) {
    allWarnings.push(
      "법정상속인이 없는데 받는 사람을 정하지 않은 재산(비과세 재산·추정상속재산 포함)이 있어 상속인별 배부표를 만들지 않았습니다 — 모든 재산의 받는 사람을 지정하면 배부표가 나옵니다. 결정세액은 그대로입니다.",
    );
  }

  // H-16: 레거시 전역 isGenerationSkip 경로(perHeirSurcharge 미산출)는 §27 할증을 특정 상속인·수유자에
  //   귀속할 수 없다. 이 경우 배부표를 만들면 §27 할증이 어느 상속인에게도 가산되지 않아 Σ perHeir.finalTax가
  //   결정세액보다 할증액만큼 적어진다(배부표 붕괴). 자동 안분(전 상속인 균등 가산)은 §27 법리에 반하므로
  //   금지 → 배부표를 생략(undefined)하고 경고. 세대생략 상속인·수유자를 개별 지정하면 per-heir 경로로 정확 배부.
  if (hasHeirAllocations && genSkipUnallocatable) {
    allWarnings.push(
      "세대생략 할증(§27)이 전역 입력으로 지정되어 상속인별 배부표를 산출하지 않습니다. 할증은 특정 세대생략 상속인·수유자에게만 가산되므로, 정확한 배부표를 위해 해당 상속인을 세대생략 수유자로 개별 지정하세요. (결정세액에는 할증이 정상 반영됨)",
    );
    if (hasCorporateBequest) {
      allWarnings.push(
        `영리법인 유증분 면제세액(${corporateExemptionArticleLabel(input.deathDate)})은 상속인별 배부표로 산정하므로 이 입력에서는 반영되지 않았습니다.${
          corporateLegateeIds(input.heirs, input).size > 0 && cutoffFilteredGifts.some((g) => g.beneficiaryType === "corporate")
            ? " 유증받은 영리법인의 사전증여분 산출세액 중 증여세액공제를 넘는 금액도 빼지 않았습니다."
            : ""
        } 세대생략 상속인·수유자를 개별 지정하면 반영됩니다.`,
      );
    }
  } else if (hasHeirAllocations) {
    const runAllocation = () => calcHeirAllocation({
      ...allocationSourceParams(input, estate),
      taxBase,
      computedTax,
      generationSkipSurcharge,
      perHeirSurcharge,
      corporateExemption: corpStep.corporateExemption?.amount ?? 0,
      corporateGiftTaxBase,
      keepNegativeShares,
      isFiledOnTime: input.creditInput.isFiledOnTime,
      filingCreditRate: creditResult.filingCreditRate!, // §69 연도율 — 요약 단일진실(항상 설정·3% 고정 회귀 방지)
      // §29·§30 실제 공제액(한도·§30③ 클램프 후) — 납세의무자 ⑬에서 납부비율로 안분 (영리법인 면제가 바뀌면 아래에서 배부를 다시 돌린다)
      foreignTaxCredit: creditResult.foreignTaxCredit,
      shortTermReinheritCredit: creditResult.shortTermReinheritCredit,
      // 조특법 특례 증여세 중 요약 경로가 공제하지 않은 금액 — 배부표 비환급 고지의 상한(영리법인 몫 부족분과 구별)
      specialTreatmentNonRefundable: creditResult.specialTreatmentNonRefundable ?? 0,
      specialTreatmentCredit: creditResult.specialTreatmentCredit,
      creditCutByCap: creditResult.creditCutByCap,
      // §69①1호 — 징수유예 상속인별 몫(⑭ 기준 차감)
      culturalDeferral: {
        deferredTax: culturalHeritageDeferral.deferredTax,
        itemIds: (culturalHeritageDeferral.detail?.items ?? []).map((it) => it.estateItemId),
        surchargeShares: culturalHeritageDeferral.detail?.surchargeShares,
        deductedByHeir: culturalHeritageDeferral.deductedByHeir,
      },
    });
    heirAllocationResult = runAllocation();
    const giftOnly = giftOnlyLegateeNotice(input.heirs, heirAllocationResult.perHeir);
    if (giftOnly) allWarnings.push(giftOnly);
    const corporateDebt = corporateBequestUnassignedDebtNotice(input, estate);
    if (corporateDebt) allWarnings.push(corporateDebt);

    // STEP 13.0: 유증받은 영리법인의 사전증여 — 공제액은 ⑪에만 달려 있어 §29·§30과 무관하다(아래 재배부에도 같은 값)
    const legateeGift = addCorporateLegateeGiftCredit(corporateExemption, heirAllocationResult, input.heirs, {
      deathDate: input.deathDate,
      hasOtherCredits: creditResult.foreignTaxCredit + creditResult.shortTermReinheritCredit > 0,
    });
    const hasLegateeGift = legateeGift.breakdown.length > 0;
    if (hasLegateeGift) {
      corporateExemption = legateeGift.corporateExemption;
      allBreakdown.push(...legateeGift.breakdown);
      allWarnings.push(...legateeGift.warnings);
      allLaws.add(TAX_CREDIT.GIFT_TAX_CREDIT);
      if (reportedTaxBase !== undefined) {
        corporateCreditNotFiled += omittedCorporateLegateeGiftTax(cutoffFilteredGifts, corporateLegatees, heirAllocationResult);
      }
    }

    // STEP 13.1: §28② 후단 — 상속인·수유자가 받은 증여는 상속인별 한도((⑪ + *4 할증) × 증여 과세표준 / 과세표준 상당액)의
    //   합으로 공제한다(전단 합산 한도 아님). 상속인별 값은 배부 결과에서만 나오므로 배부 후 §28~§69를 다시 계산.
    //   §28이 바뀌면 §29·§30 잔액 클램프가 바뀔 수 있어, 그 값이 달라졌을 때만 배부(⑬ 안분)를 다시 돌린다.
    const basis = heirGiftCreditBasisFrom(heirAllocationResult);
    if (hasLegateeGift || (creditInputForCredits.priorGifts ?? []).some((g) => g.doneeId && basis.has(g.doneeId))) {
      heirGiftCreditBasis = basis;
      const prev = creditResult;
      creditResult = runCredits(corporateExemption?.amount ?? 0);
      allBreakdown.splice(creditBreakdownAt, prev.breakdown.length, ...creditResult.breakdown);
      for (const law of creditResult.appliedLaws) allLaws.add(law);
      totalTaxCredit = creditResult.totalCredit;
      finalTax = Math.max(
        0,
        computedTax + generationSkipSurcharge - (corporateExemption?.amount ?? 0) - totalTaxCredit,
      );
      if (allocationCreditsChanged(prev, creditResult)) heirAllocationResult = runAllocation();
    }

    // STEP 13.2: 영리법인 유증분 면제 합산 → §69 기준·결정세액 재산정
    const bequest = mergeCorporateBequestExemption(
      corporateExemption,
      heirAllocationResult,
      input.heirs,
      input.deathDate,
    );
    if (bequest.bequestExemptionTotal > 0) {
      corporateExemption = bequest.corporateExemption;
      allWarnings.push(...bequest.warnings);
      allLaws.add(corporateExemptionLawRef(input.deathDate));
      const prev = creditResult;
      creditResult = runCredits(corporateExemption?.amount ?? 0);
      allBreakdown.splice(creditBreakdownAt, prev.breakdown.length, ...creditResult.breakdown);
      totalTaxCredit = creditResult.totalCredit;
      finalTax = Math.max(
        0,
        computedTax + generationSkipSurcharge - (corporateExemption?.amount ?? 0) - totalTaxCredit,
      );
      // 유증분 면제만큼 §29·§30 한도가 줄면(Q-8) 배부표의 안분액도 다시 계산한다
      if (allocationCreditsChanged(prev, creditResult)) heirAllocationResult = runAllocation();
    }
    allBreakdown.push(...heirAllocationResult.breakdown, ...bequest.breakdown);
  }

  // STEP 13.5: §69 신고세액공제를 배부표 Σ⑭와 일치 (가드 충족 시 — 같은 총액 반올림이라 보정 0).
  //   상세 근거·가드: inheritance-summary-reconcile.ts
  const filedDetail = creditResult.filingCreditReported;
  if (heirAllocationResult) {
    // 과소신고 — 신고분 기준은 세액공제 재계산(13.1·13.2) 뒤에 정해진다. ⑭만 신고분 비율로 다시 나눈다(그 사이 ⑭를 읽는 곳은 없다).
    // 신고분 기준이 결정 전체 기준과 같으면 이미 나눈 ⑭가 맞다(기준 0원에 음수 ⑬ 상속인이 있는 경우 포함).
    if (filedDetail && filedDetail.base !== creditResult.filingCreditBase) {
      const { perHeir } = heirAllocationResult;
      allocateFilingCreditByLargestRemainder({
        perHeir,
        payerIds: input.heirs.map((h) => h.id).filter((id) => perHeir[id]?.isTaxPayer),
        isFiledOnTime: input.creditInput.isFiledOnTime,
        filingRatePct: ratePercent(creditResult.filingCreditRate!),
        filedPortion: { base: filedDetail.base, total: creditResult.filingCreditBase ?? 0 },
      });
    }
    const r = reconcileSummaryWithAllocation(heirAllocationResult, creditResult, finalTax);
    creditResult.filingCredit = r.filingCredit;
    creditResult.filingCreditBase = r.filingCreditBase;
    creditResult.totalCredit = r.totalCredit;
    totalTaxCredit = r.totalCredit;
    finalTax = r.finalTax;
    if (r.warning) allWarnings.push(r.warning);
  }

  if (creditResult.creditLimitCorporateExemption) allWarnings.push(CORPORATE_EXEMPTION_CREDIT_LIMIT_NOTICE);
  if (creditResult.foreignTaxCredit > 0) allWarnings.push(INH_FOREIGN_CREDIT_NOT_CROSS_CHECKED_NOTICE);

  allWarnings.push(...specialPriorGiftZeroTaxWarnings(input.creditInput.priorGifts));
  const wholeNotice = wholeReinheritNotice(creditResult.shortTermReinheritDetail);
  if (wholeNotice) allWarnings.push(wholeNotice);

  if (filedDetail) {
    allWarnings.push(
      ...reportedFilingWarnings(filedDetail, {
        deathDate: input.deathDate,
        foreignTaxCredit: creditResult.foreignTaxCredit,
        shortTermReinheritCredit: creditResult.shortTermReinheritCredit,
        culturalDeferral: creditResult.filingCreditCulturalDeferral ?? 0,
        bequestExemption:
          (corporateExemption?.amount ?? 0) -
          (corporateExemption?.priorGiftCreditAmount ?? 0) -
          (corporateExemption?.legateeGiftExcess ?? 0),
        generationSkipSurcharge,
      }),
    );
  }

  allBreakdown.push({
    label: "결정세액",
    amount: finalTax,
    note: `= 산출세액 + 세대생략할증${(corporateExemption?.amount ?? 0) > 0 ? " - 영리법인 공제·면제" : ""} - 세액공제`,
  });

  // Phase B5: summaryTable 조립 (PDF 표8 합계행 echo, 산식 변경 0)
  // heir-allocation-summary-table.engine.design.md §B5
  //   분자는 법인 열(inheritance-allocation.ts priorGiftLimit)·실제 공제(inheritance-corporate-exemption-step.ts)와
  //   같은 집합 — §13 가산 기간 안(cutoffFilteredGifts). 제척기간 만료 증여도 한도 분자에 남는다(§28② 「가산한 증여재산」 —
  //   만료분은 공제할 세액에서만 빠진다).
  //   유증도 받은 영리법인은 §28② 후단 한도(배부 산출세액 몫)라 따로 더한다 — 법인별 ⑩b 열의 합과 같게.
  const corporateGiftTaxBaseForSummary = withoutCorporateLegateeGifts(cutoffFilteredGifts, corporateLegatees).reduce(
    (sum, g) => sum + (g.beneficiaryType === "corporate" ? (g.giftTaxBase ?? g.giftAmount) : 0),
    0,
  );
  // ⑩b 합계열 — §3의2① 영리법인 면제 한도 = floor(산출세액 × 영리법인 과세표준 / 상속세 과세표준).
  //   영리법인은 §27 세대생략 할증 무관(상증령 §3① 면제 비율 산식에 할증 근거 없음, 세대 개념 부재).
  //   → generationSkipSurcharge 미포함 = perHeir corpLimit(inheritance-allocation.ts:492)와 단일화.
  //   (GAP-1 2026-06-07: 기존 PDF 표8 재현 anchor가 ⑨소계 할증포함을 곱한 277,943,123이었으나,
  //    사용자 결정 "법령 정합" → 할증 미포함 272,874,251로 정정. KoreanLaw 상증령 §3① mst283637.)
  const corporateExemptionLimitDisplay =
    (corporateGiftTaxBaseForSummary > 0 && taxBase > 0
      ? safeMultiplyThenDivide(computedTax, corporateGiftTaxBaseForSummary, taxBase)
      : 0) +
    Object.values(heirAllocationResult?.perHeir ?? {}).reduce((s, p) => s + (p.corporateLegateeGiftTaxShare ?? 0), 0);
  const categoryTotals = (() => {
    const t = { financial: 0, realEstate: 0, stock: 0, other: 0 };
    for (const item of input.estateItems ?? []) {
      const cat = buildSummaryCategory(item);
      const valuated =
        valuationResults.find((v) => v.estateItemId === item.id)
          ?.valuatedAmount ?? 0;
      t[cat] += valuated;
    }
    return t;
  })();
  const summaryTable = heirAllocationResult
    ? {
        distributableTaxBase: heirAllocationResult.indirectDistributionBase,
        surchargeTargetTaxableValue:
          taxableEstateValue - nonHeirNonLegateeGifts,
        // *3 상속인등(영리법인 제외) — 배부 분모에 남은 영리법인 과세표준상당액도 뺀다(⑪ 배부 대상과 일치)
        distributableTaxBaseAfterGifts:
          heirAllocationResult.computedTaxShareDenominator -
          Object.values(heirAllocationResult.perHeir).reduce(
            (s, p) =>
              s +
              ((p.corporateBequestExemption ?? 0) > 0 || p.corporateLegateeGiftTaxShare !== undefined
                ? corporateTaxBaseInAllocation(p)
                : 0),
            0,
          ),
        corporateExemptionLimitDisplay,
        categoryTotals,
        totalExcludedFromTaxation: exemptAmount,
      }
    : undefined;

  // 가업상속공제 사후관리 트래킹 메타 (PR-2) — 가업공제 > 0 시 prefill 소스 set (계산 영향 0)
  const familyBusinessPostMgmtMeta = buildFamilyBusinessPostMgmtMeta({
    familyBusinessDeduction: deductionResult.familyBusinessDeduction,
    familyBusinessDetail: deductionResult.familyBusinessDetail,
    estateItems: input.estateItems,
    deathDate: input.deathDate,
    foreignAddressHeir: input.foreignAddressHeir,
    // §18의2⑤ 추징 재계산 base (가업공제 적용 후 과세표준). 산입액을 더할 과세표준이라 §25② 과세최저한 적용 전 값(raw)을
    //   넘기고, 재계산 쪽(calcFamilyBusinessPostMgmt)이 전·후 세액 모두에 최저한을 적용한다(raw 미만이면 당초 세액 0).
    baseTaxableAmount: rawTaxBase,
  });

  // STEP 12.5: §74 징수유예 breakdown — 계산은 STEP 10.5. 결정세액에서는 빼지 않고(echo) §69 기준에서만 뺐다.
  if (culturalHeritageDeferral.lawApplied) {
    allBreakdown.push(...culturalHeritageDeferral.breakdown);
    allLaws.add(INH.CULTURAL_HERITAGE_DEFERRAL);
  }

  // STEP 12.6: 🔴 G-07 B1 — 신고불성실가산세 (「국세기본법」 §47의2·§47의3).
  //
  //   ⭐ **신고 단위 1회**다 — 상속인별로 안분하지 않는다. §47의2①의 base 는 「그 신고로
  //      납부하여야 할 세액」이고 상속세는 **1건의 신고**이므로, 가산세도 그 신고에 1회 붙는다.
  //      ⇒ `inheritance-allocation.ts`(상속인별 배부표)는 건드리지 않는다.
  //
  //   🔑 `finalTax`(결정세액)는 **불변**이다 — 별지9호 ㉕ − ㉘ 축이다. 분납·연부연납·물납 base 는 결정세액이 아니라
  //      결정세액 − §74 징수유예(상증법 §70①1호 → §69①1호, `lib/calc/inheritance-split-payment.ts`
  //      inheritancePayableBaseTax — 분납은 ㊸ 물납 신청액도 뺀다, §70①6호). 연부연납(§71①)·물납(§73①) 「납부세액」에서
  //      징수유예를 빼는 것은 명문 정의 없이 재산상속46014-1877에 기댄 해석이라 확인 필요.
  //      가산세는 별지9호 ㊴·㊵ 와 `totalPayableWithPenalty`(= 결정세액 + 가산세)로만 나간다.
  //
  //   🔴 기준 금액 = 결정세액 − §74 징수유예(0 하한, 별지9호 ㊲ 축) + 별지9호 ㊱ 면제분 납부세액(영리법인 유증 §3의2② 지분상당액).
  //      징수유예 차감은 사용자 결정 5-1 B(2026-12-09): 국기법 §47의2① 「그 신고로 납부하여야 할 세액」·§47의3①
  //      「과소신고한 납부세액」을 상증법 §70①1호(신고 납부할 금액에서 징수유예액을 뺌)와 같은 축으로 본다.
  //      신고불성실가산세 기준에서 징수유예를 빼는지 직접 답한 해석례·심판례·판례는 0건 — «확인 필요» 경고.
  //      ㊱은 상속인 등이 같은 신고로 납부할 상속세(별지9호 ㊲ = ㉕+㉖−㉗−㉘+㊱ 뒤에 ㊴·㊵ 가산세 칸 ·
  //      국기법 §47의2① 「그 신고로 납부하여야 할 세액」). 직접 해석례는 nts·조세심판원·판례·재정경제부
  //      모두 0건이라 사용자 결정(2026-12-01)으로 포함하고 «확인 필요» 경고를 낸다 — finalTax 자체는 불변.
  const exemptedPayable = bequestExemptedPayableTotal(corporateExemption, heirAllocationResult?.perHeir);
  const penaltyInput = input.filingPenalty ?? { filingStatus: "on_time" as const };
  const deferredForPenalty = culturalHeritageDeferral.deferredTax;
  const filingPenaltyResult = calcInheritanceGiftFilingPenalty(
    netTaxAfterCulturalDeferral(finalTax, deferredForPenalty) + exemptedPayable,
    penaltyInput,
    // 2015.6.30. 이전 개시분의 기준 금액은 산출세액이다 (inheritance-gift-penalty-era.ts)
    {
      baseDate: input.deathDate,
      filingAddress: { decedentType: input.decedentType, foreignAddressHeir: input.foreignAddressHeir },
      taxes: {
        computedTax,
        surcharge: generationSkipSurcharge,
        corporateExemption: corporateExemption?.amount,
        priorGiftTaxCredit: creditResult.giftTaxCredit,
        taxBase,
        reportedTaxBase,
        culturalDeferredTax: deferredForPenalty,
      },
    },
  );
  const penaltyAxisOn = penaltyInput.filingStatus !== "on_time" || !!penaltyInput.isUnderReported;
  // 같은 문구를 징수유예 카드 고지(detail.notices)에도 싣는다 — 결과 화면 「주의 사항」은 그 고지와 겹치는 문구를 뺀다
  //   (lib/calc/inheritance-result-warnings.ts). PDF는 징수유예 고지(inheritance-cultural-deferral-notes.tsx)로 싣는다.
  let culturalHeritageDeferralDetail = culturalHeritageDeferral.detail ?? undefined;
  // 2015.6.30. 이전 개시분은 「납부하여야 할 세액」 문언이 없어 아래 두 고지(징수유예 차감 근거·㊱ 포함)를 내지 않는다
  const currentBaseRule = input.deathDate >= "2015-07-01";
  if (currentBaseRule && deferredForPenalty > 0 && penaltyAxisOn && !filingPenaltyResult.exclusionApplied) {
    const penaltyBaseNotice = `신고불성실가산세 기준 금액에서 문화유산 등 징수유예세액(${INH.CULTURAL_HERITAGE_DEFERRAL}) ${deferredForPenalty.toLocaleString("ko-KR")}원을 뺐습니다 — 신고로 납부할 금액에서 징수유예액을 빼는 ${TAX_CREDIT.PAYABLE_EXCLUDES_CULTURAL_DEFERRAL}를 ${PENALTY.NON_FILING}① 「그 신고로 납부하여야 할 세액」·${PENALTY.UNDER_FILING}① 「과소신고한 납부세액」에 맞춘 것입니다. 가산세 기준에서 징수유예를 빼는지 직접 다룬 해석례는 없어 확인 필요입니다.`;
    allWarnings.push(penaltyBaseNotice);
    if (culturalHeritageDeferralDetail) {
      culturalHeritageDeferralDetail = {
        ...culturalHeritageDeferralDetail,
        notices: [...(culturalHeritageDeferralDetail.notices ?? []), penaltyBaseNotice],
      };
    }
  }
  if (currentBaseRule && exemptedPayable > 0 && filingPenaltyResult.filingPenalty > 0) {
    allWarnings.push(
      `신고불성실가산세 ${filingPenaltyResult.filingPenalty.toLocaleString("ko-KR")}원의 기준 금액에 면제분 납부세액(별지 제9호서식 ㊱) ${exemptedPayable.toLocaleString("ko-KR")}원을 포함했습니다 — 지분상당액도 같은 신고로 납부할 상속세이기 때문입니다(국세기본법 §47의2①). 다만 지분상당액에 가산세가 붙는지를 직접 다룬 해석례는 없어 확인 필요입니다.`,
    );
  }

  // 🔴 G-07 B3 — 납부지연가산세(「국세기본법」 §47의4). 신고불성실과 **독립**이다:
  //    §47의4①1호는 「법정납부기한까지 납부하지 아니한」 사실만 요건으로 하므로,
  //    정기·정확 신고를 했어도 납부가 늦으면 붙는다.
  const latePaymentResult = calcInheritanceGiftLatePayment(
    input.filingPenalty ?? { filingStatus: "on_time" },
  );
  allWarnings.push(...inheritanceGiftPenaltyNotices(filingPenaltyResult, latePaymentResult));
  allWarnings.push(...duplicateHeirWarnings(input.heirs ?? []));
  const totalPenalty = filingPenaltyResult.filingPenalty + latePaymentResult.penalty;

  const assigned = assignedHeirIds({ ...input, debtItems: allocationDebtItems(input, collateralDebts) });
  const pikGifts = derivePaymentInKindGifts(
    cutoffFilteredGifts ?? [],
    input.heirs,
    new Set(input.heirs.filter((h) => isInheritanceTaxPayer(h, input.heirs, assigned)).map((h) => h.id)),
    corporateLegateeIds(input.heirs, input), // 위 corporateLegatees는 배부표 없는 입력에서 비어 있다
  );
  // 비거주자의 무담보 채무는 과세가액에서 빼지 않으므로(§14②) 물납 한도②에서도 세지 않는다 — 상증령 §10①은 §14④의 「빼는 채무」를 증명하는 규정이다
  const financialInstitutionDebtRows = sumFinancialInstitutionDebtRows(
    input.decedentType === "non_resident" ? input.debtItems?.filter((d) => !isNonResidentExcludedDebt(d)) : input.debtItems,
  );

  return {
    decedentType: input.decedentType, // M-17: 신고기한 §67④ 비거주자 9개월 표시용 echo
    ...(input.foreignAddressHeir ? { foreignAddressHeir: true } : {}), // §67④ 외국 주소 상속인 9개월·별지9호 ⑦
    ...inheritanceFilingForm9Echo(input, heirAllocationResult, presumedDetail, cutoffFilteredGifts), // 계산 불변
    grossEstateValue,
    exemptAmount,
    exemptionDetail,
    deductedBeforeAggregation,
    priorGiftAggregated,
    priorGiftToHeirTotal: heirOnlyGifts, // 물납 §73①1호 분모 echo (계산 불변)
    // 물납 요건·한도 echo (계산 불변)
    ...(pikGifts.gifts ? { paymentInKindGifts: pikGifts.gifts } : {}),
    ...(pikGifts.giftsAllDonees ? { paymentInKindGiftsAllDonees: pikGifts.giftsAllDonees } : {}),
    ...(financialInstitutionDebtRows > 0 ? { financialInstitutionDebtRows } : {}),
    taxableEstateValue,
    // §13① — 2000.1.1. 이후 개시분 공과금·채무 등이 상속재산을 넘어 없는 것으로 본 금액 (echo · 표시 자기일관용)
    ...(estate.debtExcessDisregarded > 0 ? { debtExcessDisregarded: estate.debtExcessDisregarded } : {}),
    totalDeduction,
    taxBase,
    ...(belowTaxBaseMinimum ? { belowTaxBaseMinimum } : {}),
    appraisalFeeDeduction: appraisalFee.total,
    appraisalFeeDetail: appraisalFee,
    computedTax,
    computedTaxAppliedRate,
    computedTaxProgressiveDeduction,
    generationSkipSurcharge,
    generationSkipDetail,
    totalTaxCredit,
    finalTax,
    deductionDetail: deductionResult,
    creditDetail: creditResult,
    valuationResults,
    familyBusinessPostMgmtMeta,
    breakdown: allBreakdown,
    appliedLaws: Array.from(allLaws),
    warnings: allWarnings,
    appliedLawDate,
    // 종합사례 PDF 확장
    presumedInheritanceDetail: presumedDetail,
    corporateExemption,
    heirAllocationResult,
    collateralDebtDetail: collateralDebts.length > 0 ? collateralDebts : undefined,
    // Phase B5 echo
    summaryTable,
    // §74 징수유예 (echo — 결정세액에서는 빼지 않음 · §69 기준에서만 차감, 별지9호 ㉗·㊲)
    culturalHeritageDeferredTax: culturalHeritageDeferral.deferredTax,
    culturalHeritageDeferralDetail,
    // 🔴 G-07 B1 — 신고불성실가산세 (별지9호 ㊴). 입력이 없으면 0(종전 동작 보존).
    underreportPenalty: filingPenaltyResult.filingPenalty,
    ...(filingPenaltyResult.filingPenalty > 0 || filingPenaltyResult.exclusionApplied
      ? { filingPenaltyDetail: filingPenaltyResult }
      : {}),
    // 🔴 G-07 B3 — 납부지연가산세 (별지9호 ㊵)
    latePaymentPenalty: latePaymentResult.penalty,
    ...(latePaymentResult.penalty > 0 || latePaymentResult.exclusionApplied
      ? { latePaymentPenaltyDetail: latePaymentResult }
      : {}),
    ...(totalPenalty > 0 ? { totalPayableWithPenalty: finalTax + totalPenalty } : {}),
  };
}
