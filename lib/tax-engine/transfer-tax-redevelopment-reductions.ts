/**
 * 재개발/재건축 양도세 — 감면 후처리 (Step F.2 ~ F.7) 분리본.
 *
 * `transfer-tax-redevelopment.ts`가 800줄 정책 때문에 750줄에서 기능 변경 0으로 떼어 낸 구간이다
 * (P-03-g 분리 커밋 · MHS2612-MS-20). 로직·순서·steps push는 원 위치 그대로다.
 *   F.2 차감형 감면 농특세(2-pass) → F.5 세액감면형 감면 → F.6 §133② 5년 누적한도 → F.7 농특세.
 */

import { reductionAcquisitionDatesOf } from "./public-expropriation-reduction";
import { applyReductionStatutoryCap } from "./transfer-tax-reduction-cap";
import { resolveTaxCreditRuralSurtax } from "./transfer-tax-rural-surtax";
import { ruralSurtaxUnknownStep } from "./transfer-tax-rural-surtax";
import { selectActiveIncomeDeduction } from "./transfer-tax-income-deduction-details";
import { pickIncomeDeductionDetails } from "./transfer-tax-income-deduction-details";
import { applyIncomeDeductionSurtax } from "./transfer-tax-income-deduction-details";
import { mergeHybridTaxDetail } from "./transfer-tax-income-deduction-details";
import { calcTax } from "./transfer-tax-rate-calc";
import { calcReductions } from "./transfer-tax-rate-calc";
import { getReductionLegalBasis } from "./transfer-tax-helpers";
import type { ParsedRates } from "./transfer-tax-helpers";
import { ruralSurtaxDeductionBasis } from "./rural-surtax-basis";
import type { resolveIncomeDeduction } from "./transfer-reductions/income-deduction-router";
import type { runRedevelopmentGainSteps } from "./transfer-tax-redevelopment-steps";
import type { MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";
import type { TransferTaxInput, CalculationStep } from "./types/transfer.types";
import { TRANSFER } from "./legal-codes";

export interface RedevelopmentReductionArgs {
  input: TransferTaxInput;
  parsedRates: ParsedRates;
  steps: CalculationStep[];
  incomeDeduction: ReturnType<typeof resolveIncomeDeduction>;
  transferIncomeBefore993: number;
  basicDeduction: number;
  /** 소득금액 차감형 감면 전 소득으로 구한 기본공제 — 장기거주주택 초과분만 다를 수 있다 */
  basicDeductionBeforeReduction: number;
  taxBase: number;
  taxResult: ReturnType<typeof calcTax>;
  taxRateInput: TransferTaxInput;
  multiHouseSurchargeResult?: MultiHouseSurchargeResult;
  redevAfterRight: ReturnType<typeof runRedevelopmentGainSteps>["redevAfterRight"];
}

export function applyRedevelopmentReductions(a: RedevelopmentReductionArgs) {
  const { input, parsedRates, steps, incomeDeduction, transferIncomeBefore993, basicDeduction, taxBase, taxResult, taxRateInput, multiHouseSurchargeResult, redevAfterRight } = a;
  /**
   * ─ Step F.2: **차감형** 감면의 농어촌특별세 (2-pass) ─ (E3-02)
   *
   * 차감형은 세액이 아니라 **양도소득금액**을 줄이므로 감면세액이 직접 드러나지 않는다.
   * 「농어촌특별세법」 §2①1호의 「소득공제」에 해당하므로, 과세표준을 **감면 전 소득금액으로
   * 다시 세워 산출세액을 한 번 더 구한 뒤 그 차액**을 감면세액으로 본다 —
   * 정상 경로 `transfer-tax-finalize.ts` STEP 7.5와 같은 2-pass다.
   *
   * ⚠️ Step C.5만 배선하고 이 블록을 빠뜨리면 **차감은 되는데 농특세만 0**이 된다 —
   *    감면 소실을 고치면서 새 과소과세를 만드는 셈이다.
   */
  // 상세 확정은 정상 경로와 같은 leaf다(`transfer-tax-income-deduction-details.ts`) — 종전에는 금액만 구하고 상세를 싣지 않아
  // 함께 양도 합산이 §166 자산의 차감형 감면을 0으로 봤다(계획서 `redev-income-deduction-detail-echo.plan.md`).
  let incomeDeductionDetails = pickIncomeDeductionDetails(incomeDeduction);
  let ruralSurtax993 = 0;
  const activeIncomeDeduction = selectActiveIncomeDeduction(incomeDeductionDetails);
  if (activeIncomeDeduction) {
    const taxBaseBefore993 = Math.max(0, transferIncomeBefore993 - a.basicDeductionBeforeReduction);
    const taxResultBefore993 = calcTax(
      taxBaseBefore993,
      parsedRates,
      taxRateInput,
      multiHouseSurchargeResult,
    );
    const surtax = applyIncomeDeductionSurtax(incomeDeductionDetails, activeIncomeDeduction, {
      before: taxResultBefore993.calculatedTax,
      after: taxResult.calculatedTax,
    });
    incomeDeductionDetails = surtax.details;
    ruralSurtax993 = surtax.ruralSurtax;
    if (ruralSurtax993 > 0) {
      steps.push({
        label: "차감형 감면 농어촌특별세 (감면세액 × 20%)",
        formula: `(감면 전 산출세액 ${taxResultBefore993.calculatedTax.toLocaleString("ko-KR")} − 감면 후 산출세액 ${taxResult.calculatedTax.toLocaleString("ko-KR")}) × 20% = ${ruralSurtax993.toLocaleString("ko-KR")}`,
        amount: ruralSurtax993,
        legalBasis: ruralSurtaxDeductionBasis(input.transferDate),
      });
    }
  }

  /**
   * ─ Step F.5: **세액감면형** 감면 (§77·§77의2·§77의3·§97 시리즈 등) ─ (E3-02)
   *
   * 정상 경로 `transfer-tax-finalize.ts` STEP 8과 같은 인자·같은 순서로 `calcReductions`를
   * 부른다. 조특법 §127⑦ 중복배제(후보 배열 max)·§133② 5년 누적한도도 그 함수/모듈이 담당하므로
   * 여기서 다시 판정하지 않는다 — **판정을 복사하면 두 번째 진실이 생긴다**.
   */
  const {
    reductionAmount,
    reductionType,
    reductionTypeApplied,
    reducibleIncome,
    reducibleIncomeBuckets,
    aggregateReductionRate,
    newHousingReductionDetail,
    publicExpropriationDetail,
    gbDesignatedLandDetail,
    replacementLandDetail,
    selfFarmingReductionDetail,
    rental97TaxDetail,
    hybridTaxDetail,
  } = calcReductions(
    taxResult.calculatedTax,
    input.reductions,
    parsedRates.selfFarmingRules,
    input.newHousingDetails,
    parsedRates.newHousingMatrix,
    input.transferDate,
    // 양도소득금액 = 과세양도차익 − 장기보유특별공제 (§77 감면 소득 안분 기준)
    Math.max(0, redevAfterRight.total.gain - redevAfterRight.total.lthd),
    basicDeduction,
    taxBase,
    input.acquisitionDate,
    input.standardPriceAtAcquisition,
    input.standardPriceAtTransfer,
    input.assetContractDate,
    input.isUnregistered,
    undefined, // 5B 파트별 판정 — 이 경로는 범위 밖
    reductionAcquisitionDatesOf(input), // §77⑨·§77의3③ — 상속 = 피상속인 · 이월과세 적용 = 증여자 취득일(§77만)
    input.nonHeirBequest, // 수유자 — §69 피상속인 경작기간 미합산 · §77 불성립 고지
    undefined, // §97의5 감면대상 소득 — 이 경로는 합계 소득 그대로
    input.transferCause, // §77의2① 「시행자에게 양도」 요건의 대체값 (NBL2611-C11)
  );
  steps.push({
    label: "감면세액",
    formula: reductionType ? `${reductionType} 감면 ${reductionAmount.toLocaleString("ko-KR")}` : "감면 없음",
    amount: reductionAmount,
    // D1-12 — **id**를 넘긴다(라벨 아님).
    legalBasis: getReductionLegalBasis(
      reductionTypeApplied,
      publicExpropriationDetail?.useLegacyRates,
    ),
  });

  // ─ Step F.6: 조특법 §133② 5년 누적 한도 ─
  const cap = applyReductionStatutoryCap({
    reductionAmount,
    reductionTypeApplied,
    transferYear: input.transferDate.getUTCFullYear(),
    priorUsage: input.priorReductionUsage ?? [],
  });
  const cappedReductionAmount = cap.cappedAmount;
  if (cap.step) steps.push(cap.step);

  /**
   * ─ Step F.7: 농어촌특별세 ─ 「농어촌특별세법」 §5①1호 (감면세액 × 20%)
   *
   * 하이브리드(5년 내 세액감면형 미분양)와 그 밖의 세액감면형을 **배타적으로** 가른다 —
   * 같은 감면에 두 번 부과하지 않기 위해서다. 과세/비과세 열거 판정은
   * `transfer-tax-rural-surtax.ts` 단일 소스이고, 판정 못 한 유형은 **부과하지 않되 사유를 남긴다**
   * (법 근거 없는 불리 적용 금지).
   */
  let ruralSurtax = 0;
  // 하이브리드 판정·§98의3·§98의5 비과세(농특세령 §4⑦1호)·상세 합치기는 정상 경로와 같은 leaf다 — 종전에는 비과세 판정 없이 20%를 부과했다.
  const hybridSurtax = mergeHybridTaxDetail(incomeDeductionDetails, {
    reductionTypeApplied,
    cappedReductionAmount,
    hybridTaxDetail,
  });
  incomeDeductionDetails = hybridSurtax.details;
  if (reductionTypeApplied !== undefined && cappedReductionAmount > 0) {
    if (hybridSurtax.applies) {
      ruralSurtax = hybridSurtax.ruralSurtax;
      if (!hybridSurtax.isExempt) {
        steps.push({
          label: `${hybridSurtax.articleLabel} 농어촌특별세 (감면세액 × 20%)`,
          formula: `감면세액 ${cappedReductionAmount.toLocaleString("ko-KR")} × 20% = ${ruralSurtax.toLocaleString("ko-KR")}`,
          amount: ruralSurtax,
          legalBasis: TRANSFER.RURAL_SURTAX_REDUCTION,
        });
      }
    } else {
      const verdict = resolveTaxCreditRuralSurtax({
        reductionTypeApplied,
        reductionAmount: cappedReductionAmount,
        isSelfCultivatedExpropriatedLand: input.isSelfCultivatedExpropriatedLand,
      });
      ruralSurtax = verdict.surtax;
      if (verdict.surtax > 0) {
        steps.push({
          label: "농어촌특별세 (감면세액 × 20%)",
          formula: `감면세액 ${cappedReductionAmount.toLocaleString("ko-KR")} × 20% = ${verdict.surtax.toLocaleString("ko-KR")} — ${verdict.reason}`,
          amount: verdict.surtax,
          legalBasis: verdict.legalBasis,
        });
      } else if (verdict.verdict === "unknown") {
        // 침묵 금지 — 근거를 못 찾아 부과하지 않았다는 사실 자체를 남긴다.
        steps.push(ruralSurtaxUnknownStep(verdict));
      }
    }
  }

  return {
    incomeDeductionDetails,
    ruralSurtax993,
    reductionType,
    reductionTypeApplied,
    reducibleIncome,
    reducibleIncomeBuckets,
    aggregateReductionRate,
    newHousingReductionDetail,
    publicExpropriationDetail,
    gbDesignatedLandDetail,
    replacementLandDetail,
    selfFarmingReductionDetail,
    rental97TaxDetail,
    cappedReductionAmount,
    ruralSurtax,
  };
}
