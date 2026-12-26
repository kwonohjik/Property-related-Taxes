/**
 * 증여세 신고서 양식 표 행 빌더 (12행 사례 1 / 18행 사례 2)
 *
 * Phase A — 결과 카드 `GiftTaxFilingFormTable` 가 사용.
 * 단독 신고 (priorGifts=0) 시 산식 무의미 행은 display="dash" 로 마킹.
 */

import { ratePercent } from "./tax-utils";
import { GIFT } from "./legal-codes";
import type {
  FilingFormRow,
  GenerationSkipSurchargeDetail,
  PriorGiftCreditDetail,
  CalculationStep,
} from "./types/inheritance-gift.types";

export interface FilingFormRowsInput {
  grossGiftValue: number;             // ①
  debtAmount: number;                 // ②
  priorTotal: number;                 // ③
  totalDeduction: number;             // ④
  taxBase: number;                    // ⑤
  bracketRateLabel: string;           // ⑥
  computedTax: number;                // ⑦
  generationSkipDetail: GenerationSkipSurchargeDetail | null;
  /** 상증법 §45의5② 한도가 걸렸을 때만 — 한도 후 할증세액(`generationSkipDetail`은 한도 전, ⑦은 한도 후) */
  cappedSurcharge?: number;
  priorGiftCreditDetail: PriorGiftCreditDetail | null;
  reportingCredit: number;            // ⑪ or ⑰
  finalTax: number;                   // ⑫ or ⑱
  hasPriorGifts: boolean;
  /**
   * 신고세액공제 산정 기준 금액 (§69).
   * = 산출세액합계 − §58 기납부세액공제 − §59 외국납부세액공제 − 특례 공제.
   * formula 표시에서 "신고세액공제 대상금액 × 3%"의 기준으로 사용.
   * 미전달 시 종전 formula(⑬−⑯ 또는 ⑦−⑩) 유지.
   */
  filingCreditBase?: number;
  /**
   * §69 적용 신고세액공제율 (연도별, 증여일 기준). 미전달 시 현행 3%.
   * formula "× N%" 표시에 사용 (2018 증여 = 5% 등).
   */
  filingCreditRate?: number;
  /** 과소신고 — 신고세액공제가 신고한 과세표준분 기준이면 산식 문구를 바꾼다(credits/gift-filing-credit.ts) */
  filingCreditReported?: boolean;
  /**
   * §59 외국납부세액공제액.
   * filingCreditBase가 전달된 경우 formula에 반영.
   */
  foreignTaxCredit?: number;
  /** 구 §41의2② 초과배당 소득세 상당액 공제 — 0 초과 시 결정세액·§69 산식에 차감 항 표기 */
  excessDividendCredit?: number;
  /** 조특법 §71 농지 감면세액 — 0 초과 시 결정세액·§69 산식에 차감 항 표기 */
  farmlandReduction?: number;
  /**
   * 비과세재산가액 합계 (§46) — ⑤ formula 표시 정합용.
   * 0 초과 시 ⑤ 산식에 "− 비과세재산가액" 표기 (①은 비과세 차감 전 가액이므로).
   */
  exemptTotal?: number;
  /** §54 재해손실공제액 — 0 초과 시 ⑤ 산식에 "− 재해손실공제" 표기(수수료 앞 — §55①·별지 제10호 ㉛ → ㉝). */
  disasterLossTotal?: number;
  /**
   * 감정평가수수료 공제액 (§55①·시행령 §46의2) — ⑤ formula 표시 정합용.
   * 0 초과 시 ⑤ 산식에 "− 감정평가수수료" 표기.
   */
  appraisalFeeTotal?: number;
}

export function buildFilingFormRows(input: FilingFormRowsInput): FilingFormRow[] {
  const {
    grossGiftValue,
    debtAmount,
    priorTotal,
    totalDeduction,
    taxBase,
    bracketRateLabel,
    computedTax,
    generationSkipDetail,
    cappedSurcharge,
    priorGiftCreditDetail,
    reportingCredit,
    finalTax,
    hasPriorGifts,
    filingCreditBase,
    filingCreditRate,
    filingCreditReported,
    foreignTaxCredit,
    excessDividendCredit,
    farmlandReduction,
    exemptTotal,
    appraisalFeeTotal,
    disasterLossTotal,
  } = input;
  // ⑮(⑨) 한도 산식 — 2001.1.1. 전 증여분은 구 §58② 재산가액 비율(echo valueRatio)
  const limitFormula = priorGiftCreditDetail?.valueRatio
    ? { formula: "⑦ × (가산한 증여재산가액) / (합산 증여재산가액)", lawRef: GIFT.PRIOR_TAX_CREDIT_LIMIT_PRE2001 }
    : { formula: "⑦ × (직전 ⑤) / (⑤)", lawRef: GIFT.PRIOR_TAX_CREDIT_LIMIT_FORMULA };
  // 이 표에 행이 없는 공제·감면 — 결정세액과 신고세액공제 산식에 같은 항을 적어야 금액이 재현된다
  const otherTerms = [
    (foreignTaxCredit ?? 0) > 0 ? " − §59 외국납부세액" : "",
    (excessDividendCredit ?? 0) > 0 ? " − 초과배당 소득세 상당액" : "",
    (farmlandReduction ?? 0) > 0 ? " − 농지 감면세액" : "",
  ].join("");

  // §69 적용율 (연도별, 미전달 이력 호환 fallback 3%).
  const filingRatePct = ratePercent(filingCreditRate ?? 0.03);

  // §69 신고세액공제 formula 문자열 빌드.
  // filingCreditBase가 전달된 경우: "신고세액공제 대상금액 × N%" 풀어쓰기로 base를 echo.
  function buildFilingCreditFormula(baseRow: string): string {
    if (filingCreditReported) return `신고한 과세표준에 대한 세액 × ${filingRatePct}%`;
    // 기한후신고·무신고 — 기준 세액은 있는데 공제가 0원이다
    if (reportingCredit === 0 && (filingCreditBase ?? 0) > 0) return "신고기한 안에 신고하지 않아 공제 없음";
    if (filingCreditBase !== undefined) return `(${baseRow}${otherTerms}) × ${filingRatePct}%`;
    // filingCreditBase 미전달 시 종전 formula
    return baseRow;
  }

  const rows: FilingFormRow[] = [];
  const useEighteen = generationSkipDetail !== null;

  // ①~⑥ 공통
  rows.push({
    number: "①",
    label: "증여재산가액",
    amount: grossGiftValue,
    display: "amount",
    lawRef: GIFT.TAXABLE_VALUE,
  });
  rows.push({
    number: "②",
    label: "채무",
    amount: debtAmount,
    display: "amount",
  });
  rows.push({
    number: "③",
    label: "증여재산가산액",
    amount: priorTotal,
    display: "amount",
    lawRef: GIFT.AGGREGATION_SAME_PERSON,
  });
  rows.push({
    number: "④",
    label: "증여재산공제",
    amount: totalDeduction,
    display: "amount",
    lawRef: GIFT.GIFT_DEDUCTION,
  });
  // ⑤ formula 표시 정합 — ①은 비과세 차감 전 가액, 엔진 ⑤ = (① − 비과세) − ② + ③ − ④ − 감정평가수수료.
  // 비과세·수수료가 0인 일반 케이스는 "① − ② + ③ − ④"로 표기 (② 채무 행 포함).
  const taxBaseFormula = [
    "①",
    ...((exemptTotal ?? 0) > 0 ? ["− 비과세재산가액"] : []),
    "− ②",
    "+ ③",
    "− ④",
    ...((disasterLossTotal ?? 0) > 0 ? ["− 재해손실공제"] : []),
    ...((appraisalFeeTotal ?? 0) > 0 ? ["− 감정평가수수료"] : []),
  ].join(" ");
  rows.push({
    number: "⑤",
    label: "합산과세표준",
    amount: taxBase,
    display: "amount",
    formula: taxBaseFormula,
    lawRef: GIFT.TAX_BASE,
  });
  rows.push({
    number: "⑥",
    label: "세율",
    amount: 0, // placeholder; 표시는 bracketRateLabel
    display: "rate",
    formula: bracketRateLabel,
    lawRef: GIFT.TAX_RATE,
  });
  rows.push({
    number: "⑦",
    label: "산출세액",
    amount: computedTax,
    display: "amount",
    formula: "§55 누진세율(⑤)",
    lawRef: GIFT.TAX_RATE,
  });

  if (useEighteen) {
    // ⑧~⑬ 할증 행
    const d = generationSkipDetail!;
    rows.push({
      number: "⑧",
      label: "할증과세",
      amount: d.surchargeBase,
      display: "amount",
      formula: `${cappedSurcharge === undefined ? "⑦" : "한도 적용 전 산출세액"} × ${(d.nonParentLinealRatio * 100).toFixed(0)}% × ${(d.surchargeRate * 100).toFixed(0)}%`,
      lawRef: GIFT.GENERATION_SKIP,
    });
    rows.push({
      number: "⑨",
      label: "누적 기할증과세액",
      amount: d.priorAdditionalCumulative,
      display: "amount", // priorGifts=0 이면 0 표기 (옵션 A)
      formula: "직전 ⑫의 합계",
    });
    // 2016.2.5. 이후 증여는 ⑩ 한도 없음(상증령 §46의3②) — ⑩ 빈칸, ⑪ = ⑨
    const noLimit = d.surchargeCreditLimit === null;
    rows.push({
      number: "⑩",
      label: "공제한도",
      amount: d.surchargeCreditLimit ?? 0,
      display: hasPriorGifts && !noLimit ? "amount" : "dash",
      formula: noLimit ? "2016.2.5. 이후 증여는 한도 없음" : "⑦ × (직전 ⑤) / (⑤) × 할증율",
      lawRef: noLimit ? GIFT.SURCHARGE_PRIOR_PAID_DEDUCTION : GIFT.GENERATION_SKIP_LIMIT_FORMULA,
    });
    rows.push({
      number: "⑪",
      label: "차감 기할증과세액",
      amount: d.priorSurchargeCredit,
      display: hasPriorGifts ? "amount" : "dash",
      formula: noLimit ? "⑨ 전액" : "⑨와 ⑩ 중 적은 금액",
    });
    rows.push({
      number: "⑫",
      label: "추가 할증세액",
      amount: cappedSurcharge ?? d.additionalSurcharge,
      display: "amount",
      formula: cappedSurcharge === undefined ? "⑧ − ⑪" : `⑧ − ⑪에서 ${GIFT.SPECIFIC_CORP_LIMIT} 한도 초과액을 뺀 금액`,
      lawRef: GIFT.GENERATION_SKIP,
    });
    rows.push({
      number: "⑬",
      label: "산출세액합계",
      amount: cappedSurcharge === undefined ? d.totalComputedTaxWithSurcharge : computedTax + cappedSurcharge,
      display: "amount",
      formula: "⑦ + ⑫",
    });

    // ⑭~⑱
    rows.push({
      number: "⑭",
      label: "가산 증여재산 산출세액",
      amount: priorGiftCreditDetail?.priorComputedTax ?? 0,
      display: hasPriorGifts ? "amount" : "dash",
    });
    rows.push({
      number: "⑮",
      label: "한도",
      amount: priorGiftCreditDetail?.creditLimit ?? 0,
      display: hasPriorGifts ? "amount" : "dash",
      ...limitFormula,
    });
    rows.push({
      number: "⑯",
      label: "공제액",
      amount: priorGiftCreditDetail?.priorPaidCredit ?? 0,
      display: "amount", // 0 표기 옵션 A
      formula: "⑭와 ⑮ 중 적은 금액",
      lawRef: GIFT.PRIOR_TAX_CREDIT,
    });
    rows.push({
      number: "⑰",
      label: "신고세액공제",
      amount: reportingCredit,
      display: "amount",
      formula: buildFilingCreditFormula("⑬ − ⑯"),
    });
    rows.push({
      number: "⑱",
      label: "차가감자진납부세액",
      amount: finalTax,
      display: "amount",
      formula: `⑬ − ⑯${otherTerms} − ⑰`,
    });
  } else {
    // 12행 매핑: ⑧~⑫ (사례 1)
    rows.push({
      number: "⑧",
      label: "가산 증여재산 산출세액",
      amount: priorGiftCreditDetail?.priorComputedTax ?? 0,
      display: hasPriorGifts ? "amount" : "dash",
    });
    rows.push({
      number: "⑨",
      label: "한도",
      amount: priorGiftCreditDetail?.creditLimit ?? 0,
      display: hasPriorGifts ? "amount" : "dash",
      ...limitFormula,
    });
    rows.push({
      number: "⑩",
      label: "공제액",
      amount: priorGiftCreditDetail?.priorPaidCredit ?? 0,
      display: hasPriorGifts ? "amount" : "dash",
      formula: "⑧과 ⑨ 중 적은 금액",
      lawRef: GIFT.PRIOR_TAX_CREDIT,
    });
    rows.push({
      number: "⑪",
      label: "신고세액공제",
      amount: reportingCredit,
      display: "amount",
      formula: buildFilingCreditFormula("⑦ − ⑩"),
    });
    rows.push({
      number: "⑫",
      label: "차가감자진납부세액",
      amount: finalTax,
      display: "amount",
      formula: `⑦ − ⑩${otherTerms} − ⑪`,
    });
  }

  return rows;
}

/** breakdown 형태로 변환 (legacy 호출자 호환) */
export function rowsToBreakdown(rows: FilingFormRow[]): CalculationStep[] {
  return rows.map((r) => ({
    label: `${r.number} ${r.label}`,
    amount: r.amount,
    lawRef: r.lawRef,
    note: r.formula,
  }));
}
