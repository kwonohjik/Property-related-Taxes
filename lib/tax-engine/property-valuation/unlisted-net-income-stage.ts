/**
 * 비상장주식 V2 — 순손익 단계 (별지 부표3 6쪽 다~차 · STEP 1~5) — unlisted-orchestrator.ts에서 분리(PR-0d · 파일 크기 정책).
 *
 *   STEP 1 — 사업연도별 다.순손익액 (fiscal-year-net-income.ts)
 *   STEP 2 — 라.유상증자·감자 조정 (capital-increase-adjustment.ts)
 *   STEP 3 — 마.최종 순손익액 = 다 + 라
 *   STEP 4 — 바.환산주식수 (converted-shares.ts)
 *   STEP 5 — 사.1주당 순손익액 / §17의3② 연환산 / 합병 합산 / 아.가중평균 (weighted-avg.ts)
 *
 * warnings·appliedRules는 호출자 배열에 같은 순서로 push한다(분리 전과 같은 순서).
 */

import type {
  UnlistedStockValuationInput,
  UnlistedStockValuationResult,
  FiscalYearBreakdown,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { calcFiscalYearNetIncome } from "./fiscal-year-net-income";
import { calcConvertedShares } from "./converted-shares";
import { annualizePerShareNetIncome } from "./fiscal-year-annualize";
import { fiscalYearMonths } from "./fiscal-year-annualize";
import { computeMergerPerShareNetIncome } from "./merger-net-income";
import { acquirerYearHasTargetOverlap } from "./merger-net-income";
import { convertMergerAcquirerShares } from "./merger-share-conversion";
import { filterWindowCapitalChanges } from "./converted-shares";
import { VALUATION } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { calcWeightedAvg3y } from "./weighted-avg";
import { calcCapitalIncreaseAdjustment } from "./capital-increase-adjustment";
import { truncateTowardZero } from "@/lib/tax-engine/tax-utils";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { hasSection56PaidInRule } from "./section-56-paid-in-era";
import { hasSection56FreeReductionRule } from "./section-56-paid-in-era";

export interface UnlistedNetIncomeStage {
  /** 사. 1주당 순손익액 (연환산 전) */
  perShareNetIncomes: [number, number, number];
  /** §17의3② 연환산 후 1주당 순손익액 */
  annualizedPerShare: [number, number, number];
  annualizationApplied: [boolean, boolean, boolean];
  /** 영업권 가.(§59③) 회사 전체 순손익액 — 연환산 후 · 합병이면 합산값 */
  companyNetIncomes: [number, number, number];
  mergerResult: UnlistedStockValuationResult["mergerResult"];
  /** 아. 1주당 가중평균 (§56①, 음수 시 0) */
  weightedNetIncomePerShare: number;
  /** 가중평균이 음수라 §56① 후단으로 0이 됐는가 — 한 해만 음수여도 가중평균이 양수면 false */
  weightedNegativeFloored: boolean;
  /** 별지 6쪽 사업연도별 내역 */
  fiscalYearBreakdowns: [FiscalYearBreakdown, FiscalYearBreakdown, FiscalYearBreakdown];
}

export function computeUnlistedNetIncomeStage(
  input: UnlistedStockValuationInput,
  effectiveTotalShares: number,
  capRate: number,
  warnings: string[],
  appliedRules: string[],
): UnlistedNetIncomeStage {
  // STEP 1: 사업연도별 다.순손익액
  const adjustedIncomes = input.fiscalYears.map((fy) => calcFiscalYearNetIncome(fy));

  // STEP 2: 라.유상증자·감자 조정
  // 방어: sessionStorage/이력 복원 시 날짜가 string으로 도달하면 capital-increase·converted-shares의
  //       raw Date 비교(`>=`/`>`)가 silent false가 되어 §56⑤ 조정·환산주식수가 0으로 떨어진다
  //       (CLAUDE.md date-coerce 함정). 하위 모듈 진입 전 toOptionalDate로 Date 정규화한다.
  //       invalid(미입력 등)는 원본을 유지해 비교에서 안전하게 제외(0)된다.
  const fiscalYearEndDates: [Date, Date, Date] = [
    toOptionalDate(input.fiscalYears[0].fiscalYearEndDate) ?? input.fiscalYears[0].fiscalYearEndDate,
    toOptionalDate(input.fiscalYears[1].fiscalYearEndDate) ?? input.fiscalYears[1].fiscalYearEndDate,
    toOptionalDate(input.fiscalYears[2].fiscalYearEndDate) ?? input.fiscalYears[2].fiscalYearEndDate,
  ];
  const normalizedCapitalChanges = input.capitalChanges.map((c) => ({
    ...c,
    changeDate: toOptionalDate(c.changeDate) ?? c.changeDate,
  }));
  // H-26: 사업연도 개시일 명시 입력(§17의3② 1년미만 사업연도) — §56⑤ 월할·범위판정에 실제 개시일 사용.
  //   미입력 항목은 undefined → 하위 모듈이 "종료일−1년+1일" 역산 fallback.
  const fiscalYearStartDates: [Date | undefined, Date | undefined, Date | undefined] = [
    toOptionalDate(input.fiscalYears[0].fiscalYearStartDate),
    toOptionalDate(input.fiscalYears[1].fiscalYearStartDate),
    toOptionalDate(input.fiscalYears[2].fiscalYearStartDate),
  ];
  // §56③·⑤ 개정규정은 2011.7.25. 이후 상속·증여분부터(부칙 <제23040호> 제5조) — 그 전은 유상 변동 가산·환산 없음.
  const paidInEra = hasSection56PaidInRule(toOptionalDate(input.evaluationDate));
  // §56② 단서 무상감자는 2000.1.1. 이후 상속·증여분부터(대통령령 제16660호 부칙 제2조) — 그 전은 무상주 발행만 환산.
  const freeReductionEra = hasSection56FreeReductionRule(toOptionalDate(input.evaluationDate));
  const capitalAdjustments = calcCapitalIncreaseAdjustment(
    paidInEra ? normalizedCapitalChanges : [],
    fiscalYearEndDates,
    capRate,
    fiscalYearStartDates,
  );

  // STEP 3: 마.최종 순손익액 = 다 + 라
  const finalNetIncomes: [number, number, number] = [
    adjustedIncomes[0].adjustedNetIncome + capitalAdjustments[0],
    adjustedIncomes[1].adjustedNetIncome + capitalAdjustments[1],
    adjustedIncomes[2].adjustedNetIncome + capitalAdjustments[2],
  ];

  // STEP 4: 바.환산주식수 (§17의3⑤ 충실 — 연도별 누적 환산 + 3년 윈도우 필터)
  //   정상 complete-chain → [totalShares, totalShares, totalShares] (telescoping 항등식)
  const conversionResult = calcConvertedShares({
    totalShares: effectiveTotalShares,
    fiscalYearEndDates,
    evaluationDate: toOptionalDate(input.evaluationDate) ?? input.evaluationDate,
    capitalChanges: normalizedCapitalChanges,
    convertPaidChanges: paidInEra,
    convertFreeReductions: freeReductionEra,
  });
  const convertedShares = conversionResult.convertedShares;
  warnings.push(...conversionResult.warnings);
  appliedRules.push(
    `상증규 §17의3⑤ 환산주식수 — 평가기간(3년) 내 자본변동 ${conversionResult.windowChangeCount}건 반영`,
  );

  // STEP 5: 사.1주당 순손익액 — 원 미만 끝수 버림(결손도 0 쪽: △106.24 → △106, 교재 종합평가사례)
  const perShareNetIncomes: [number, number, number] = [
    convertedShares[0] > 0 ? truncateTowardZero(finalNetIncomes[0] / convertedShares[0]) : 0,
    convertedShares[1] > 0 ? truncateTowardZero(finalNetIncomes[1] / convertedShares[1]) : 0,
    convertedShares[2] > 0 ? truncateTowardZero(finalNetIncomes[2] / convertedShares[2]) : 0,
  ];

  // §17의3② 1년 미만 사업연도 연환산 (1주당 산출 후·가중평균 직전, §56④→⑤→환산주식수→1주당→§17의3②→§56①)
  const annualizedPerShare: [number, number, number] = [
    annualizePerShareNetIncome(perShareNetIncomes[0], input.fiscalYears[0].fiscalYearStartDate, input.fiscalYears[0].fiscalYearEndDate),
    annualizePerShareNetIncome(perShareNetIncomes[1], input.fiscalYears[1].fiscalYearStartDate, input.fiscalYears[1].fiscalYearEndDate),
    annualizePerShareNetIncome(perShareNetIncomes[2], input.fiscalYears[2].fiscalYearStartDate, input.fiscalYears[2].fiscalYearEndDate),
  ];
  const annualizationApplied: [boolean, boolean, boolean] = [
    fiscalYearMonths(input.fiscalYears[0].fiscalYearStartDate, input.fiscalYears[0].fiscalYearEndDate) < 12,
    fiscalYearMonths(input.fiscalYears[1].fiscalYearStartDate, input.fiscalYears[1].fiscalYearEndDate) < 12,
    fiscalYearMonths(input.fiscalYears[2].fiscalYearStartDate, input.fiscalYears[2].fiscalYearEndDate) < 12,
  ];

  // 합병 후 3년 미경과 순손익 합산 (상증통 63-56…12 제2호 · 사업연도 다르면 개월수 안분 서면4팀-1071). 설정 시 1주당 순손익액(사) 대체(연환산 포함).
  let perShareForWeighted: [number, number, number] = annualizedPerShare;
  // U-20: 영업권 가.(§59③)는 §56① 계산식을 준용하므로 그 계산식의 상증칙 §17의3②(1년 미만 사업연도 1년 환산)도
  //   회사 전체 순손익액에 연도별로 적용한다. 합병 경로는 아래에서 합산값으로 대체(연환산은 합병 모듈이 합병법인 사업연도로 판정, 1주당과 같다).
  let companyNetIncomes: [number, number, number] = [
    annualizePerShareNetIncome(finalNetIncomes[0], input.fiscalYears[0].fiscalYearStartDate, input.fiscalYears[0].fiscalYearEndDate),
    annualizePerShareNetIncome(finalNetIncomes[1], input.fiscalYears[1].fiscalYearStartDate, input.fiscalYears[1].fiscalYearEndDate),
    annualizePerShareNetIncome(finalNetIncomes[2], input.fiscalYears[2].fiscalYearStartDate, input.fiscalYears[2].fiscalYearEndDate),
  ];
  let mergerResult: UnlistedStockValuationResult["mergerResult"];
  if (input.mergerContext) {
    // 피합병 사업연도 없는 연도 분모 = 그 연도말 실제 주식수의 §17의3⑤ 환산(합병신주 제외) — merger-share-conversion.ts
    const evalDate = toOptionalDate(input.evaluationDate) ?? input.evaluationDate;
    // 날짜 정규화(위 normalizedCapitalChanges와 같은 방어) — string 도달 시 utc-date 헬퍼가 throw한다.
    const mc = input.mergerContext;
    const nd = (v: Date) => toOptionalDate(v) ?? v;
    const mergerCtx: typeof mc = {
      ...mc,
      mergerRegistrationDate: nd(mc.mergerRegistrationDate),
      acquirer: mc.acquirer.map((a) => ({ ...a, startDate: nd(a.startDate), endDate: nd(a.endDate) })) as typeof mc.acquirer,
      targetFiscalYears: mc.targetFiscalYears.map((t) => ({ ...t, startDate: nd(t.startDate), endDate: nd(t.endDate) })),
    };
    const hasOverlap = acquirerYearHasTargetOverlap(mergerCtx);
    const mergerConversion = convertMergerAcquirerShares({
      ctx: mergerCtx,
      hasOverlap,
      windowChanges: filterWindowCapitalChanges(normalizedCapitalChanges, fiscalYearEndDates, evalDate).inWindow,
      totalShares: input.totalShares,
      evaluationDate: evalDate,
      convertPaidChanges: paidInEra,
      convertFreeReductions: freeReductionEra,
    });
    // 환산 불가 경고는 비합병 calcConvertedShares와 같은 문구가 나올 수 있다 — 같은 문구는 한 번만
    warnings.push(...mergerConversion.warnings.filter((w) => !warnings.includes(w)));
    mergerResult = computeMergerPerShareNetIncome(mergerCtx, mergerConversion.shares);
    if (mergerConversion.appliedChangeCount > 0) {
      appliedRules.push(
        `${VALUATION.UNLISTED_SHARE_CONVERSION_FORMULA} 합병 합산 분모 환산 — 피합병 사업연도 없는 연도 = 그 사업연도말 합병법인 ` +
          `발행주식총수에 그 종료일 뒤 자본변동마다 변동 직후 발행주식총수를 곱하고 변동 직전 발행주식총수로 나눈 주식수 ` +
          `(${mergerConversion.appliedChangeCount}건) · 합병신주 환산 제외(${VALUATION.UNLISTED_MERGER_NO_TARGET_YEAR_RULING})`,
      );
    }
    perShareForWeighted = mergerResult.perShare;       // §17의3②: 합병법인 1년 미만 사업연도만 환산(합병 모듈)
    companyNetIncomes = mergerResult.combined;          // 영업권 companyWeighted도 합산값 일관 적용
    appliedRules.push(
      `${VALUATION.UNLISTED_MERGER_COMBINE_RULE} 합병 후 3년 미경과 — 합병법인·피합병법인 순손익액 합계를 ` +
        `합병후 발행주식총수로 나눈 1주당 순손익액 · 사업연도가 다르면 피합병법인 순손익액을 겹치는 개월수로 안분 ` +
        `(${VALUATION.UNLISTED_MERGER_TARGET_APPORTION_RULING})`,
    );
    if (mergerResult.breakdown.some((b) => b.annualization)) {
      appliedRules.push("상증규 §17의3② 합병 합산 — 합병법인의 1년 미만 사업연도 순손익액 1년 환산");
    }
  }
  // 아.1주당 가중평균 (§56①, 음수 시 0)
  const weightedNetIncomePerShare = calcWeightedAvg3y(perShareForWeighted);
  const weightedNegativeFloored =
    perShareForWeighted[0] * 3 + perShareForWeighted[1] * 2 + perShareForWeighted[2] < 0;

  // 별지 6쪽 fiscalYearBreakdowns 조립
  const fiscalYearBreakdowns: [
    FiscalYearBreakdown,
    FiscalYearBreakdown,
    FiscalYearBreakdown,
  ] = [
    buildBreakdown(input, 0, adjustedIncomes[0], capitalAdjustments[0], finalNetIncomes[0], convertedShares[0], perShareNetIncomes[0]),
    buildBreakdown(input, 1, adjustedIncomes[1], capitalAdjustments[1], finalNetIncomes[1], convertedShares[1], perShareNetIncomes[1]),
    buildBreakdown(input, 2, adjustedIncomes[2], capitalAdjustments[2], finalNetIncomes[2], convertedShares[2], perShareNetIncomes[2]),
  ];

  return {
    perShareNetIncomes,
    annualizedPerShare,
    annualizationApplied,
    companyNetIncomes,
    mergerResult,
    weightedNetIncomePerShare,
    weightedNegativeFloored,
    fiscalYearBreakdowns,
  };
}

function buildBreakdown(
  input: UnlistedStockValuationInput,
  idx: 0 | 1 | 2,
  adjusted: { addTotal: number; subTotal: number; adjustedNetIncome: number },
  capitalAdj: number,
  finalNetIncome: number,
  convertedShares: number,
  perShareNetIncome: number,
): FiscalYearBreakdown {
  const fy = input.fiscalYears[idx];
  return {
    label: fy.fiscalYearLabel,
    taxableIncome: fy.taxableIncome,
    addTotal: adjusted.addTotal,
    subTotal: adjusted.subTotal,
    adjustedNetIncome: adjusted.adjustedNetIncome,
    capitalIncreaseAdjustment: capitalAdj,
    finalNetIncome,
    convertedShares,
    perShareNetIncome,
    // 별지 6쪽 ②~㉒ echo (산식 무관 — 표시용 pass-through)
    addRefundInterest: fy.addRefundInterest,
    addLossFromDividend: fy.addLossFromDividend,
    addCarriedDonation: fy.addCarriedDonation,
    addCarriedCarPayment: fy.addCarriedCarPayment,
    addForexValuationGain: fy.addForexValuationGain,
    addOtherByOrdinance: fy.addOtherByOrdinance,
    subCorporateTax: fy.subCorporateTax,
    subAdditionalTaxes: fy.subAdditionalTaxes,
    subFines: fy.subFines,
    subCompulsoryPublicCharges: fy.subCompulsoryPublicCharges,
    subPunitiveDamages: fy.subPunitiveDamages,
    subWithholdingPenalty: fy.subWithholdingPenalty,
    subExcessiveExpenses: fy.subExcessiveExpenses,
    subDonationExcess: fy.subDonationExcess,
    subEntertainmentExcess: fy.subEntertainmentExcess,
    subNonBusinessExpenses: fy.subNonBusinessExpenses,
    subNonBusinessCarExpenses: fy.subNonBusinessCarExpenses,
    subInterestPayment: fy.subInterestPayment,
    subDepreciationShortage: fy.subDepreciationShortage,
    subForexValuationLoss: fy.subForexValuationLoss,
    subOtherByOrdinance: fy.subOtherByOrdinance,
  };
}
