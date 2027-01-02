/**
 * 양도세 STEP 4.5~6 — 양도소득금액 · 차감형 감면(§99의3·§99·§98의8) · 기본공제 · 과세표준.
 *
 * `transfer-tax.ts` 800줄 정책 분리 — 로직은 오케스트레이터에서 **그대로** 옮겼다(동작 불변).
 */
import { TRANSFER } from "./legal-codes";
import { basicDeductionFormula, judgeLongResidence, longResidenceExcess, longResidenceOutcome, ownSalePriceOf } from "./long-residence-basic-deduction";
import { excludedLandIncomeOf, nonHousingIncomeOf } from "./transfer-tax-split-part-seeds";
import { calcBasicDeduction } from "./transfer-tax-helpers";
import { safeMultiplyThenDivide } from "./tax-utils";
import { excluded992LandIncome } from "./transfer-reductions/excess-land-scope";
import type { ParsedRates } from "./transfer-tax-helpers";
import { buildIncomeDeductionStep, resolveIncomeDeduction } from "./transfer-reductions/income-deduction-router";
import type { New993Result } from "./transfer-reductions/new-99-3";
import { reductionAcquisitionCauseOf } from "./transfer-reductions/new-99-acquisition-cause";
import { withUnsold982LthdEcho, type Unsold982LthdEcho } from "./transfer-reductions/unsold-hybrid-p4";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { CalculationStep, TransferTaxInput } from "./types/transfer.types";

export function runIncomeAndBaseSteps(args: {
  input: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  parsedRates: ParsedRates;
  taxableGain: number;
  longTermHoldingDeduction: number;
  steps: CalculationStep[];
  /** STEP 4.05 §98의2 특칙 장특 결과 — 4.6 라벨·결과 카드가 엔진이 실제 적용한 공제와 같은 값을 쓰게 한다(표시 전용). */
  lthd982Echo?: Unsold982LthdEcho;
  /** 주택분은 전액 비과세이고 토지 일부만 과세된다 — 장기거주주택 초과분을 뺄 주택 소득이 없다 */
  isHousingExempt: boolean;
  /** 토지 · 건물 분리 결과와 STEP 7 세율 판정 입력 — 양도소득금액 중 «그 주택의 소득»이 아닌 몫을 가른다(`nonHousingIncomeOf`) */
  splitDetail: SplitGainResult | undefined;
  taxRateInput: TransferTaxInput;
}) {
  const { input, effectiveInput, parsedRates, taxableGain, longTermHoldingDeduction, steps, splitDetail } = args;
  // STEP 4.5: 양도소득금액 = 양도차익 − 장기보유특별공제 (소득세법 §95 ①)
  const transferIncomeBefore993 = Math.max(0, taxableGain - longTermHoldingDeduction);
  steps.push({
    label: "양도소득금액",
    formula: `양도차익 ${taxableGain.toLocaleString("ko-KR")} - 장기보유특별공제 ${longTermHoldingDeduction.toLocaleString("ko-KR")}`,
    amount: transferIncomeBefore993,
    legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
  });

  // STEP 4.6: 차감형 감면(§99의3·§99·§98의8) — 양도소득금액 차감 방식 (income-deduction-router)
  // 5년 내 = 발생분 전액(§98의8은 50%) / 5년 후 = 기준시가 안분. 농특세는 finalize 2-pass.
  let transferIncome = transferIncomeBefore993;
  // 조특법 §129② — 미등기면 차감형도 적용하지 않는다(D15, `unregisteredReductionNotice`).
  const excluded992 = excluded992LandIncome(input.reductions, splitDetail);
  const incomeDeductionRaw = resolveIncomeDeduction(input.isUnregistered ? undefined : input.reductions, {
    transferDate: input.transferDate,
    acquisitionDate: input.reductionHouseAcquisitionDate ?? input.acquisitionDate,
    assetContractDate: input.assetContractDate,
    transferPrice: input.transferPrice,
    // 고가주택 가액 요건은 물건 전체 기준 — §89 12억 안분(:447-465)과 같은 소스를 쓴다.
    totalPropertyTransferPrice: input.totalPropertyTransferPrice,
    // 부담부증여는 `input.transferPrice`가 채무액 placeholder라 증여가액(STEP 0.48이 `effectiveInput`에 싣는다)이 우선한다 — §89 판정과 같은 소스 (NH-10).
    burdenedGiftDenominator: effectiveInput.burdenedGiftDenominator,
    // 토지만 본인 소유면 §99·§99의3 불성립 — STEP 0.45 중과 배제 선판정과 같은 값 (NH-08).
    selfOwns: effectiveInput.selfOwns,
    // 상속·증여(지분 포함)로 받은 주택은 §99·§99의3 불성립 (NH-03 · NH-17 · NH-40) — 이월과세 B는 실제 취득 원인 (NH-34)
    acquisitionCause: reductionAcquisitionCauseOf(input),
    standardPriceAtTransfer: input.standardPriceAtTransfer,
    // 겸용 비사업용 토지 카드 — 상가 토지에서 온 몫은 주택 감면 대상이 아니다(`incomeDeductionShare`)
    transferIncome: input.incomeDeductionShare
      ? safeMultiplyThenDivide(transferIncomeBefore993, input.incomeDeductionShare.numerator, input.incomeDeductionShare.denominator)
      : transferIncomeBefore993,
    excluded992LandIncome: excluded992?.income,
  });
  const incomeDeduction =
    args.lthd982Echo && incomeDeductionRaw.unsold982Detail
      ? { ...incomeDeductionRaw, unsold982Detail: withUnsold982LthdEcho(incomeDeductionRaw.unsold982Detail, args.lthd982Echo) }
      : incomeDeductionRaw;
  const new993PreliminaryResult: New993Result | undefined = incomeDeduction.new993Detail;
  if (incomeDeduction.appliedId) {
    transferIncome = Math.max(0, transferIncomeBefore993 - incomeDeduction.reducible);
    // 차감액을 파트에 나눌 때 배율 초과 토지에는 배분하지 않는다(조특령 §99의2③·④ — `prepareSplitParts`)
    if (excluded992 && splitDetail?.nonBusinessLandPart && incomeDeduction.appliedId === "unsold_99_2") {
      splitDetail.nonBusinessLandPart.reductionExcludedIncome = excluded992.income;
    }
  }
  if (incomeDeduction.stepLabel) {
    steps.push(buildIncomeDeductionStep(incomeDeduction, transferIncomeBefore993, transferIncome));
  }

  // STEP 5: 기본공제 (aggregate 엔진에서 호출 시 skipBasicDeduction=true로 스킵)
  const generalDeduction = effectiveInput.skipBasicDeduction
    ? 0
    : calcBasicDeduction(
        taxableGain,
        longTermHoldingDeduction,
        effectiveInput.annualBasicDeductionUsed,
        effectiveInput.isUnregistered,
        parsedRates.basicDeductionRules,
      );
  // §103① 단서 — 장기거주 1세대1주택은 250만원을 넘는 금액을 그 주택의 소득에서만 더 뺀다.
  // 이월과세의 «증여자와 같은 세대» 사실은 채택된 시나리오 입력에만 있다.
  const judged = judgeLongResidence({ ...input, giftHouseholdBasis: effectiveInput.giftHouseholdBasis, ownSalePrice: ownSalePriceOf(input.selfOwns, splitDetail) });
  const verdict = judged && args.isHousingExempt ? { applied: false, reasons: ["house_exempt" as const] } : judged;
  const houseIncomeAt = (income: number) => income - nonHousingIncomeOf(income, splitDetail, args.taxRateInput);
  // 주택이 아닌 몫은 파트 차손 통산 **전** 금액이다 — «그 주택의 소득»은 주택과 딸린 토지를 합친 값이라 건물 차손을 거기서 이미 뺐다.
  // 배율 초과 토지에 통산 뒤 금액을 쓰면 같은 차손을 두 번 빼, 주택 몫 + 그 밖의 몫이 양도소득금액보다 작아진다.
  const excessAt = (income: number) => {
    if (!verdict?.applied || effectiveInput.skipBasicDeduction) return 0;
    const nonHousingIncome = nonHousingIncomeOf(income, splitDetail, args.taxRateInput);
    return longResidenceExcess({ housingIncome: income - nonHousingIncome, nonHousingIncome, general: generalDeduction, used: effectiveInput.annualBasicDeductionUsed });
  };
  const longResidenceBasic = excessAt(transferIncome);
  const longResidenceBasicBeforeReduction = transferIncome === transferIncomeBefore993 ? longResidenceBasic : excessAt(transferIncomeBefore993);
  const basicDeduction = generalDeduction + longResidenceBasic;
  if (!effectiveInput.skipBasicDeduction) {
    steps.push({
      label: "기본공제",
      stepKey: "basic_deduction",
      formula: basicDeductionFormula(parsedRates.basicDeductionRules.annualLimit, effectiveInput.annualBasicDeductionUsed, generalDeduction, longResidenceBasic),
      amount: basicDeduction,
      legalBasis: TRANSFER.BASIC_DEDUCTION,
    });
  }

  // STEP 6: 과세표준 = 양도소득금액 − 기본공제 (소득세법 §92 — 원 단위, 절사 규정 없음)
  const taxBase = Math.max(0, transferIncome - basicDeduction);
  steps.push({
    label: "과세표준",
    formula: `양도소득금액 ${transferIncome.toLocaleString("ko-KR")} - 기본공제 ${basicDeduction.toLocaleString("ko-KR")}`,
    amount: taxBase,
    legalBasis: TRANSFER.TAX_BASE_CALC,
  });
  // 다건 · 함께 양도(`skipBasicDeduction`)는 집계가 신고 전체로 공제하고 사유도 거기서 정한다.
  const longResidenceDeduction =
    verdict && !effectiveInput.skipBasicDeduction
      ? longResidenceOutcome(verdict, { amount: longResidenceBasic, excludedLandIncome: excludedLandIncomeOf(transferIncome, splitDetail, args.taxRateInput), general: generalDeduction, used: effectiveInput.annualBasicDeductionUsed })
      : verdict;
  // 파트별 배분의 상한(`capHouseShare`) — 초과분이 있을 때만이다.
  const longResidenceHouseCap = longResidenceBasic > 0 ? houseIncomeAt(transferIncome) : undefined;
  const longResidenceHouseCapBeforeReduction = longResidenceBasicBeforeReduction > 0 ? houseIncomeAt(transferIncomeBefore993) : undefined;
  return { transferIncome, incomeDeduction, new993PreliminaryResult, basicDeduction, taxBase, transferIncomeBefore993, longResidenceBasic, longResidenceBasicBeforeReduction, longResidenceDeduction, longResidenceHouseCap, longResidenceHouseCapBeforeReduction };
}
