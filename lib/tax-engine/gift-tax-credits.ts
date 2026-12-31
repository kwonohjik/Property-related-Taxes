/**
 * 증여세 세액공제 통합 (상증법 §58·§59·§69 + 조특법 특례)
 *
 * `inheritance-gift-tax-credit.ts`에서 분리(파일 크기 정책, 2026-12-25) — 그쪽이 같은 이름으로 다시 내보낸다.
 */
import { TAX_CREDIT, GIFT as GIFT_LAW } from "./legal-codes";
import { resolveExcessDividendIncomeTaxCredit } from "./excess-dividend-gift-tax-credit";
import { startupNoFilingCreditCitation } from "./special-treatment-citation";
import { familyBusinessAppliesStartupCitation } from "./special-treatment-citation";
import { calcGiftFilingCredit } from "./credits/gift-filing-credit";
import type { GiftReportedFiling } from "./credits/gift-filing-credit";
import { calcForeignTaxCredit } from "./credits/foreign-tax-credit";
import { calcSpecialTaxTreatment } from "./credits/special-tax-treatment";
import { giftPriorTaxCreditLimit } from "./inheritance-gift-credit-value-ratio";
import type {
  CalculationStep,
  EstateItem,
  GiftTaxCreditInput,
  TaxCreditResult,
} from "./types/inheritance-gift.types";

export interface GiftTaxCreditParams {
  creditInput: GiftTaxCreditInput;
  /** 산출세액 (세대생략 할증 포함 前) */
  computedTax: number;
  /** 세대생략 할증액 */
  generationSkipSurcharge: number;
  /** 증여일 — §69 연도별 신고세액공제율 결정. required(GiftTaxInput.giftDate도 required) —
   *  optional일 때 2-스트림·합산배제 스트림 호출부가 침묵 누락해 3% 고정되던 버그 방지 (H-21·H-22). */
  giftDate: string;
  /** @deprecated 도달 불가 — 미사용 (gift §59 한도 미적용). */
  foreignPropertyRatio?: number;
  /** 증여재산가액 (특례 절감액 계산용) */
  giftAmount?: number;
  /**
   * @deprecated Phase A — `priorGiftComputedTax` + `priorGiftAddedTaxBase` + `aggregatedTaxBase` 사용 권장.
   * Legacy: 산출세액 한도 단순 차감. §58 안분 한도식 미적용.
   */
  priorGiftTaxPaid?: number;
  // ===== Phase A: §58 안분 한도식 적용 =====
  /**
   * 가장 최근 합산 회차의 산출세액 ⑦ (= 사례 1·2 PDF 표의 ⑧/⑭).
   * priorAggregation.totalComputedTax 값을 그대로 전달.
   */
  priorGiftComputedTax?: number;
  /**
   * 가장 최근 합산 회차의 합산과세표준 ⑤_prior (§58 한도 분자).
   * priorAggregation.priorAddedTaxBase 값을 그대로 전달.
   */
  priorGiftAddedTaxBase?: number;
  /**
   * 금번 합산과세표준 ⑤ (§58 한도 분모).
   * Phase A: priorGiftComputedTax > 0 일 때만 한도 산식 적용.
   */
  aggregatedTaxBase?: number;
  /**
   * 2001.1.1. 전 증여분의 구 §58② 재산가액 비율 한도용 — 가산한 증여재산가액 합계·10년 합산 증여가액 ③.
   * 둘 다 주고 증여일이 2001.1.1. 전이면 한도 = 산출세액 × 가산 증여재산가액 ÷ 합산 증여가액(giftPriorTaxCreditLimit).
   */
  priorGiftAddedValue?: number;
  aggregatedGiftValue?: number;
  /**
   * 조특법 §71 농지 감면세액 (gift-farmland-reduction-71).
   * §69 신고세액공제 기준(remainingTax)에서 §58·외국납부와 함께 차감 (G-5).
   * 미입력/0 = 농지 감면 없음(기존 동작 불변).
   */
  farmlandReductionAmount?: number;
  /**
   * 구 §41의2② 초과배당 소득세 상당액(이관 항목) — §58·§59 차감 후 잔액 한도로 공제하고 §69 기준에서도 뺀다
   * (§69②2호 「산출세액에서 공제되거나 감면되는 금액」). ③ 판정은 §58 차감 후 세액으로 한다.
   */
  excessDividend?: { items: EstateItem[]; giftDate: string };
  /** 과소신고(일반분·합산배제분) — 신고세액공제를 신고분에만 준다 (resolveGiftReportedFiling) */
  reportedFiling?: GiftReportedFiling;
}

/**
 * 증여세 세액공제 전체 계산 (적용 순서 강제)
 *
 * 순서: 외국납부 → 신고세액공제 → (조특법 특례 절감액)
 * 단, 조특법 특례 선택 시 computedTax 자체가 특례세액이므로 filingCredit은 특례세액 기준
 */
export function calcGiftTaxCredits(params: GiftTaxCreditParams): TaxCreditResult {
  const {
    creditInput,
    computedTax,
    generationSkipSurcharge,
    giftDate,
    giftAmount = 0,
    priorGiftTaxPaid = 0,
    priorGiftComputedTax = 0,
    priorGiftAddedTaxBase = 0,
    aggregatedTaxBase = 0,
    priorGiftAddedValue,
    aggregatedGiftValue,
    farmlandReductionAmount = 0,
    excessDividend,
    reportedFiling,
  } = params;

  const totalComputedTax = computedTax + generationSkipSurcharge;

  const allBreakdown: CalculationStep[] = [
    {
      label: "증여세 산출세액 (할증 포함)",
      amount: totalComputedTax,
      lawRef: GIFT_LAW.TAX_RATE,
    },
  ];
  const appliedLaws: Set<string> = new Set();

  // 0. §58 ① 기납부세액공제 — Phase A 안분 한도식 우선 적용
  //    한도 = floor(⑦(할증 전) × ⑤_prior / ⑤)  [PDF 사례 1·2 ⑨/⑮]
  //    공제액 = Min(가장 최근 합산 회차 ⑦, 한도)  [⑩/⑯]
  let priorPaidCredit = 0;
  const usePhaseAFormula =
    priorGiftComputedTax > 0 && aggregatedTaxBase > 0 && priorGiftAddedTaxBase > 0;

  if (usePhaseAFormula) {
    // 2001.1.1. 전 증여분은 구 §58② 재산가액 비율(inheritance-gift-credit-value-ratio.ts)
    const { limit: limit58, valueRatio } = giftPriorTaxCreditLimit({
      giftDate,
      computedTax,
      priorAddedTaxBase: priorGiftAddedTaxBase,
      aggregatedTaxBase,
      priorAddedValue: priorGiftAddedValue,
      aggregatedValue: aggregatedGiftValue,
    });
    priorPaidCredit = Math.min(priorGiftComputedTax, limit58);
    const [num58, den58] = valueRatio ? [priorGiftAddedValue ?? 0, aggregatedGiftValue ?? 0] : [priorGiftAddedTaxBase, aggregatedTaxBase];
    allBreakdown.push({
      label: valueRatio
        ? `${GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_PRE2001} 한도 — ⑦ × (가산한 증여재산가액) / (합산 증여재산가액) (2001.1.1. 전 증여분, 분모 구성 확인 필요)`
        : `§58 ① 한도 — ⑦ × ⑤_prior / ⑤`,
      amount: limit58,
      lawRef: valueRatio ? GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_PRE2001 : GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_FORMULA,
      note: `${computedTax.toLocaleString("ko-KR")} × ${num58.toLocaleString("ko-KR")} / ${den58.toLocaleString("ko-KR")}`,
    });
    allBreakdown.push({
      label: `§58 ① 공제액 — 가산 산출세액과 한도 중 작은 금액`,
      amount: -priorPaidCredit,
      lawRef: GIFT_LAW.PRIOR_TAX_CREDIT,
      note: `가산 산출세액 ${priorGiftComputedTax.toLocaleString("ko-KR")}, 한도 ${limit58.toLocaleString("ko-KR")}`,
    });
    appliedLaws.add(GIFT_LAW.PRIOR_TAX_CREDIT);
    appliedLaws.add(valueRatio ? GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_PRE2001 : GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_FORMULA);
  } else if (priorGiftTaxPaid > 0) {
    // Legacy: priorGiftTaxPaid 매개변수 (deprecated, 단순 산출세액 한도)
    priorPaidCredit = Math.min(priorGiftTaxPaid, totalComputedTax);
    allBreakdown.push({
      label: `기납부세액공제 (${GIFT_LAW.PRIOR_TAX_CREDIT} ①) — 종전 단순 차감`,
      amount: -priorPaidCredit,
      lawRef: GIFT_LAW.PRIOR_TAX_CREDIT,
      note: `과거 납부액 ${priorGiftTaxPaid.toLocaleString("ko-KR")}, 산출세액 한도 적용`,
    });
    appliedLaws.add(GIFT_LAW.PRIOR_TAX_CREDIT);
  }

  // 1. 외국납부세액공제 (§59) — 상증령 §48→§21① 점유비 한도 (H-32).
  //    foreignGiftTaxBase(국외 증여재산 과세표준) 입력 시 한도 = 산출세액 × (국외분 ÷ 전체 과세표준),
  //    미입력 시 overallTaxBase undefined → 산출세액 전액 한도(하위호환·validate가 입력 요구).
  //    한도 기준 = 증여세산출세액(할증 前) — §59 「증여세산출세액에서 공제」·§57 「산출세액에 가산」(§58 ①과 같은 기준).
  //    집행기준 59-0-1. 할증 포함(totalComputedTax)을 넣으면 세대생략 증여에서 한도가 부풀려진다.
  //    분자는 해당 외국의 법령에 따른 증여세 과세표준(상증령 §21① 괄호) — 국내 §53·§54를 다시 빼지 않는다.
  const foreignResult = calcForeignTaxCredit({
    foreignTaxPaid: creditInput.foreignTaxPaid ?? 0,
    computedTax,
    foreignInheritanceTaxBase: creditInput.foreignGiftTaxBase,
    overallTaxBase:
      creditInput.foreignGiftTaxBase !== undefined ? aggregatedTaxBase : undefined,
    mode: "gift",
  });
  //    실제 공제는 공제 순서(별지 제10호 ㊷ 기납부 → ㊸ 외국납부)상 남은 산출세액(할증 제외) − §58 공제를 넘지 않는다 —
  //    §59 「증여세산출세액에서 공제」이므로 §57 할증에서는 빼지 않는다(상속 §29와 같은 기준, 사용자 결정 2026-12-28 Q-2). 국외 과세표준이 국내 과세표준보다 크면
  //    (§53 공제는 국내 분모만 줄인다) 한도가 산출세액을 넘을 수 있다 — 그대로 두면 ㊸가 ㊳보다 크게 찍힌다.
  const foreignRemainingTax = Math.max(0, computedTax - priorPaidCredit);
  const foreignTaxCredit = Math.min(foreignResult.creditAmount, foreignRemainingTax);
  allBreakdown.push(...foreignResult.breakdown);
  if (foreignTaxCredit < foreignResult.creditAmount) {
    const taxLabel = generationSkipSurcharge > 0 ? "산출세액(세대생략 할증 제외)" : "산출세액";
    allBreakdown.push({
      label: priorPaidCredit > 0
        ? `외국납부세액공제 — 기납부세액공제 뒤 남은 ${taxLabel}까지만 공제`
        : `외국납부세액공제 — ${taxLabel}까지만 공제`,
      amount: foreignTaxCredit,
      lawRef: TAX_CREDIT.GIFT_FOREIGN,
      note: `한도 계산액 ${foreignResult.creditAmount.toLocaleString("ko-KR")}, 남은 산출세액 ${foreignRemainingTax.toLocaleString("ko-KR")}`,
    });
  }
  if (foreignTaxCredit > 0) appliedLaws.add(TAX_CREDIT.GIFT_FOREIGN);

  // §58 ① 기납부세액과 외국납부세액을 먼저 차감한 후 신고세액공제(3%) 기준 산정.
  // 신고세액공제는 "기납부 및 외국납부 공제 후 남은 세액"의 3%이므로
  // priorPaidCredit를 반드시 remainingTax에서 차감해야 함.
  let remainingTax = Math.max(0, totalComputedTax - priorPaidCredit - foreignTaxCredit);

  // 1.2 구 §41의2② 초과배당 소득세 상당액 공제
  //     2017.12.31. 이전은 §59와 같은 §56 산출세액에서 빠진다 — §59(㊸)를 먼저 빼고 남은 만큼만(별지 제10호 ㊸ → ㊺).
  const dividend = excessDividend
    ? resolveExcessDividendIncomeTaxCredit({ ...excessDividend, giftTaxAmount: Math.max(0, totalComputedTax - priorPaidCredit), generationSkipSurcharge, foreignTaxCredit })
    : { amount: 0, warning: undefined };
  const dividendIncomeTaxCredit = Math.min(dividend.amount, remainingTax);
  if (dividendIncomeTaxCredit > 0) {
    remainingTax -= dividendIncomeTaxCredit;
    allBreakdown.push({
      label: "초과배당 소득세 상당액 공제",
      amount: -dividendIncomeTaxCredit,
      lawRef: GIFT_LAW.EXCESS_DIVIDEND_OLD_INCOME_TAX_CREDIT,
    });
    appliedLaws.add(GIFT_LAW.EXCESS_DIVIDEND_OLD_INCOME_TAX_CREDIT);
  }

  // 1.5 조특법 §71 농지 감면세액 — §69 기준에서 차감 (G-5). 산식·산출세액 영향 없음(§69 base만 축소).
  if (farmlandReductionAmount > 0) {
    remainingTax = Math.max(0, remainingTax - farmlandReductionAmount);
    allBreakdown.push({
      label: "조특법 §71 농지 감면세액 (§69 신고세액공제 기준 차감)",
      amount: -farmlandReductionAmount,
      lawRef: GIFT_LAW.FARMLAND_REDUCTION,
    });
    appliedLaws.add(GIFT_LAW.FARMLAND_REDUCTION);
  }

  // 2. 조특법 특례 절감액 계산 (선택 시)
  let specialTreatmentCredit = 0;
  if (creditInput.specialTreatment && giftAmount > 0) {
    const specialResult = calcSpecialTaxTreatment({
      type: creditInput.specialTreatment,
      giftAmount,
      normalComputedTax: totalComputedTax,
      startupInvestmentCompleted: creditInput.startupInvestmentCompleted,
      startupNewHiresAtLeast10: creditInput.startupNewHiresAtLeast10,
    });
    specialTreatmentCredit = specialResult.creditAmount;
    allBreakdown.push(...specialResult.breakdown);
    if (specialTreatmentCredit > 0) {
      appliedLaws.add(
        creditInput.specialTreatment === "startup"
          ? TAX_CREDIT.STARTUP_FUND
          : TAX_CREDIT.FAMILY_BUSINESS,
      );
    }
    // 특례 선택 시 remainingTax도 특례 절감 반영
    remainingTax = Math.max(0, remainingTax - specialTreatmentCredit);
  }

  // D5: §30의5 신고세액공제 배제(증여일 시행본 — 2022.12.31.까지 ⑩·2023.1.1.부터 ⑪) — 특례 적용 시 §69 배제.
  // 가업승계는 §30의6 준용 항(증여일 시행본 ③·④·⑤)으로 같은 배제. 항 번호: special-treatment-citation.ts
  // 미적격(투자미완료·10년미만) 폴백 시 specialTreatmentCredit=0 → §69 정상 적용
  const isSpecialTreatmentApplied = specialTreatmentCredit > 0;

  // 3. 신고세액공제 (§69) — 남은 금액의 3% (D5: 특례 적격 시 배제)
  const filingResult = calcGiftFilingCredit({
    isFiledOnTime: creditInput.isFiledOnTime && !isSpecialTreatmentApplied,
    giftDate,
    computedTax,
    filingCreditBase: Math.max(0, remainingTax),
    priorTaxCredit: priorPaidCredit,
    otherCredits: foreignTaxCredit + dividendIncomeTaxCredit + farmlandReductionAmount,
    reported: reportedFiling,
  });
  const filingCredit = filingResult.filingCredit;
  allBreakdown.push(...filingResult.breakdown);
  // D5: 특례 적격 + 기한 내 신고 시 배제 사유 echo
  if (isSpecialTreatmentApplied && creditInput.isFiledOnTime) {
    const noFilingRef = startupNoFilingCreditCitation(giftDate);
    const viaFamilyBusiness = creditInput.specialTreatment === "family_business"
      ? ` (가업승계는 ${familyBusinessAppliesStartupCitation(giftDate)} 준용)`
      : "";
    allBreakdown.push({
      label: noFilingRef + " 적용 — 신고세액공제 배제",
      amount: 0,
      lawRef: noFilingRef,
      note: `${noFilingRef}${viaFamilyBusiness}: 과세특례를 적용받는 증여에는 ${TAX_CREDIT.FILING_CREDIT} 신고세액공제를 적용하지 아니함`,
    });
  }
  if (filingCredit > 0) appliedLaws.add(TAX_CREDIT.FILING_CREDIT);

  const totalCredit =
    priorPaidCredit + foreignTaxCredit + dividendIncomeTaxCredit + specialTreatmentCredit + filingCredit;

  allBreakdown.push({
    label: "세액공제 합계",
    amount: totalCredit,
  });

  return {
    giftTaxCredit: priorPaidCredit, // §58 기납부세액공제 (상속세 §28과 유사)
    foreignTaxCredit,
    shortTermReinheritCredit: 0, // 증여세: 단기재상속 없음
    filingCredit,
    specialTreatmentCredit,
    ...(dividendIncomeTaxCredit > 0 ? { excessDividendIncomeTaxCredit: dividendIncomeTaxCredit } : {}),
    ...(dividend.warning ? { excessDividendWarning: dividend.warning } : {}),
    totalCredit,
    breakdown: allBreakdown,
    appliedLaws: Array.from(appliedLaws),
    // §69 산식 노출용 echo (UI TaxCreditBreakdownCard 산출근거 펼침)
    filingCreditBase: Math.max(0, remainingTax),
    ...(filingResult.reportedDetail ? { filingCreditReported: filingResult.reportedDetail } : {}),
    filingCreditRate: filingResult.appliedRate,
    totalComputedTaxWithSurcharge: totalComputedTax,
    // 🔴 G-07: 결과 화면 「가산세 미포함」 고지 게이트 (표시 전용 echo)
    isFiledOnTime: creditInput.isFiledOnTime,
  };
}
