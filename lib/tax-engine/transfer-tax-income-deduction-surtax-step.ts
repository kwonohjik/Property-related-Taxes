/**
 * STEP 7.5 — 소득금액 차감형 감면의 농어촌특별세. `transfer-tax-finalize.ts`에서 분리(800줄 정책).
 */
import { selectActiveIncomeDeduction, applyIncomeDeductionSurtax } from "./transfer-tax-income-deduction-details";
import type { IncomeDeductionDetails } from "./transfer-tax-income-deduction-details";
import { resolveSplitAwareTax } from "./transfer-tax-split-rate";
import { ruralSurtaxDeductionBasis } from "./rural-surtax-basis";
import type { FinalizeArgs } from "./transfer-tax-finalize";
import type { BasicOrder } from "./transfer-tax-104-5-after-reduction";

/**
 * 소득금액 차감 **전**의 산출세액 — 농특세 기초(감면세액 = 전 − 후). split 자산에서 여기만 자산 단위 단일세율로 남으면 감면액이 틀어진다.
 * STEP 7의 순서 선택(`runCalculatedTaxStep`)과 STEP 7.5가 함께 쓴다.
 */
export function resolveTaxBeforeIncomeDeduction(
  args: Pick<
    FinalizeArgs,
    | "basicDeduction" | "longResidenceBasic" | "longResidenceBasicBeforeReduction" | "longResidenceHouseCapBeforeReduction"
    | "transferIncomeBefore993" | "splitDetailForRate" | "parsedRates" | "taxRateInput" | "multiHouseSurchargeResult"
  >,
  order?: BasicOrder,
) {
  const basicBefore993 = args.basicDeduction - args.longResidenceBasic + args.longResidenceBasicBeforeReduction;
  return resolveSplitAwareTax({
    taxBase: Math.max(0, args.transferIncomeBefore993 - basicBefore993),
    transferIncome: args.transferIncomeBefore993,
    basicDeduction: basicBefore993,
    longResidenceBasic: args.longResidenceBasicBeforeReduction,
    longResidenceHouseCap: args.longResidenceHouseCapBeforeReduction,
    splitDetail: args.splitDetailForRate,
    parsedRates: args.parsedRates,
    taxRateInput: args.taxRateInput,
    multiHouseSurchargeResult: args.multiHouseSurchargeResult,
    ...order,
  });
}

export function runIncomeDeductionSurtaxStep(args: FinalizeArgs): { incomeDeductionDetails: IncomeDeductionDetails; ruralSurtax993: number } {
  const {
    input, steps, taxResult, new993PreliminaryResult,
    new99PreliminaryResult, unsold988PreliminaryResult,
    unsold987PreliminaryResult, unsold992PreliminaryResult,
    unsold983PreliminaryResult, unsold985PreliminaryResult, unsold986PreliminaryResult,
    unsold982PreliminaryResult, unsold984PreliminaryResult, unsold98PreliminaryResult,
  } = args;

  // ── STEP 7.5: 차감형 감면(§99의3·§99·§98의8 + 하이브리드 5년 후) 농어촌특별세 — 2-pass 공통 ──
  // 농특세법 §2①1호 "소득공제" 해당 — 감면 전후 산출세액 차 × 20% (§99의3 선례 일반화, P1·P2)
  // 상세 확정은 §166 경로(`transfer-tax-redevelopment.ts`)와 같은 leaf다(`transfer-tax-income-deduction-details.ts`).
  // §98의2(특칙 전용)·§98 (세율 20% 특례)은 2-pass·STEP 8.7 비대상 — 그대로 echo, §98의4는 STEP 8.7
  let incomeDeductionDetails: IncomeDeductionDetails = {
    new993Detail: new993PreliminaryResult,
    new99Detail: new99PreliminaryResult,
    unsold988Detail: unsold988PreliminaryResult,
    unsold987Detail: unsold987PreliminaryResult,
    unsold992Detail: unsold992PreliminaryResult,
    unsold983Detail: unsold983PreliminaryResult,
    unsold985Detail: unsold985PreliminaryResult,
    unsold986Detail: unsold986PreliminaryResult,
    unsold982Detail: unsold982PreliminaryResult,
    unsold984Detail: unsold984PreliminaryResult,
    unsold98Detail: unsold98PreliminaryResult,
  };
  let ruralSurtax993 = 0;
  const activeIncomeDeduction = selectActiveIncomeDeduction(incomeDeductionDetails);
  if (activeIncomeDeduction) {
    // 감면 전 산출세액도 STEP 7과 같은 경로 · 같은 기본공제 순서로 구한다.
    const taxResultBefore993 = resolveTaxBeforeIncomeDeduction(args, args.basicOrder);
    const surtax = applyIncomeDeductionSurtax(incomeDeductionDetails, activeIncomeDeduction, {
      before: taxResultBefore993.calculatedTax,
      after: taxResult.calculatedTax,
    });
    incomeDeductionDetails = surtax.details;
    ruralSurtax993 = surtax.ruralSurtax;
    if (surtax.taxReduction > 0 && !activeIncomeDeduction.isExempt) {
      steps.push({
        label: `${activeIncomeDeduction.articleLabel} 농어촌특별세 (감면세액 × 20%)`,
        formula: `(감면 전 산출세액 ${taxResultBefore993.calculatedTax.toLocaleString("ko-KR")} − 감면 후 산출세액 ${taxResult.calculatedTax.toLocaleString("ko-KR")}) × 20% = ${ruralSurtax993.toLocaleString("ko-KR")}`,
        amount: ruralSurtax993,
        legalBasis: ruralSurtaxDeductionBasis(input.transferDate),
      });
    }
  }

  return { incomeDeductionDetails, ruralSurtax993 };
}
