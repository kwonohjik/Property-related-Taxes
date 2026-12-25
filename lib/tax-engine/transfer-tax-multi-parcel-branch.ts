/**
 * 다필지 분리 계산 분기 (「소득세법 시행령」 §166) — 오케스트레이터 조기 반환 경로.
 *
 * `transfer-tax-rate-calc.ts`에서 분리(2026-08-11 — §104① 후단 배선으로 800줄 초과, 800줄 정책).
 * 세율 결정(§104)이 아니라 **필지별로 나눠 계산한 뒤 합치는 조립 절차**라 축이 다르다.
 *
 * ⚠️ **재수출하지 않는다** — 이 모듈이 `calcTax`(rate-calc)를 쓰므로 rate-calc이 되받으면
 *   순환 의존이 된다. 소비처(`transfer-tax.ts`)가 이 경로에서 직접 import한다.
 */

import { applyRate, truncateToWon } from "./tax-utils";
import { localIncomeTaxDetailEcho, localIncomeTaxFormula, resolveLocalIncomeTax } from "./transfer-local-income-tax";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
import type { ParsedRates } from "./transfer-tax-helpers";
import { calcBasicDeduction } from "./transfer-tax-helpers";
import type { TransferTaxInput, CalculationStep, TransferTaxResult } from "./types/transfer.types";
import { TRANSFER } from "./legal-codes";
import { calculateMultiParcelTransfer } from "./multi-parcel-transfer";
import { type TransferTaxPenaltyResult, calculateTransferTaxPenalty } from "./transfer-tax-penalty";
import { computeLocalIncomePenalty, localIncomePenaltySteps } from "./transfer-tax-local-income-penalty";
import type { Pre1990LandValuationResult } from "./pre-1990-land-valuation";
import type { CarryoverTaxationDetail } from "./types/transfer-carryover.types";
import type { TransferTaxAcquisitionOptions } from "./transfer-tax-acquisition-override";
import { buildCalculatedTaxStep } from "./transfer-tax-split-rate";
import { resolveSplitAwareTax } from "./transfer-tax-split-rate";
import { resolveTaxAfterReduction } from "./transfer-tax-104-5-after-reduction";
import { splitPartRateClauses } from "./transfer-tax-split-part-rate-clause";
import { hasPartialNonBusinessLand } from "./transfer-tax-split-part-seeds";
import { buildParcelRateParts } from "./transfer-tax-parcel-rate-parts";
import { parcelRatesDiffer } from "./transfer-tax-parcel-rate-parts";
import { parcelRateBasisText } from "./transfer-tax-parcel-rate-parts";
import { withNblPartNetShare } from "./transfer-tax-lthd-nbl-part";
import { isNblLthdExclusionEra } from "./data/lthd-non-business-land-era";
import { calcReductions } from "./transfer-tax-reductions-calc";
import { buildParcelReductionParts } from "./transfer-tax-parcel-reduction-parts";
import { parcelReductionNotices } from "./transfer-tax-parcel-reduction-parts";
import { splittingParcelReduction } from "./transfer-tax-parcel-reduction-parts";
import { expropriationAcquisitionDate } from "./public-expropriation-reduction";
import { calculateBuildingPenalty } from "./transfer-tax-building-penalty";
import { applyReductionStatutoryCap } from "./transfer-tax-reduction-cap";
import { resolveTaxCreditRuralSurtax, HYBRID_ARTICLE } from "./transfer-tax-rural-surtax";
import { ruralSurtaxUnknownStep } from "./transfer-tax-rural-surtax";
import { ruralSurtaxDeductionBasis } from "./rural-surtax-basis";
import { filingRateEcho } from "./transfer-tax-rate-clause";
import { resolveLthdTable2OneHouseAxis } from "./lthd-table2-subject";
import type { NonBusinessLandJudgment } from "./non-business-land";

// ============================================================
// H-MP: handleMultiParcelBranch — 다필지 분리 계산 (소령 §166)
// rawInput.parcels가 있으면 필지별 분리 계산 후 조기 반환.
// 없으면 null 반환 → 오케스트레이터가 단일 자산 경로로 계속 진행.
// ============================================================

export interface MultiParcelBranchContext {
  rawInput: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  input: TransferTaxInput;
  parsedRates: ParsedRates;
  multiHouseSurchargeResult: MultiHouseSurchargeResult | undefined;
  pre1990LandResult: Pre1990LandValuationResult | undefined;
  carryoverDetail: CarryoverTaxationDetail | undefined;
  nonBusinessLandJudgment: NonBusinessLandJudgment | undefined;
  /** 다필지 필지별 취득가액 override (options.acquisitionOverridesByAssetId). 없으면 기존 동작. */
  options?: TransferTaxAcquisitionOptions;
}

export function handleMultiParcelBranch(
  ctx: MultiParcelBranchContext,
  steps: CalculationStep[],
): TransferTaxResult | null {
  // A20(2026-09-02): `pre1990LandResult`·`carryoverDetail`은 컨텍스트 타입에 선언돼 있고
  // 호출부(`transfer-tax.ts`)가 실제로 넘기는데 **구조분해에 없어 쓰이지 않았다**.
  // TypeScript는 이를 잡지 못한다(구조분해에서 빼면 unused 경고조차 없다).
  const {
    rawInput,
    effectiveInput,
    input,
    parsedRates,
    multiHouseSurchargeResult,
    pre1990LandResult,
    carryoverDetail,
    nonBusinessLandJudgment,
    options,
  } = ctx;

  if (!rawInput.parcels || rawInput.parcels.length === 0) return null;

  // acquisitionOverridesByAssetId: 필지 ID별 취득가액 override 적용 (없는 필지는 기존값 유지)
  const overrides = options?.acquisitionOverridesByAssetId;
  const parcelsWithOverride = overrides
    ? rawInput.parcels.map((p) =>
        p.id !== undefined && Object.prototype.hasOwnProperty.call(overrides, p.id)
          // 확정 취득가액 override — §163⑨ 단서 1호 비교 입력(§164④ 가액·부대비용)은 지운다(이미 정해진 값을 다시 비교하지 않는다).
          ? { ...p, acquisitionMethod: "actual" as const, acquisitionPrice: overrides[p.id], inheritedSec164Value: undefined, inheritedIncidentalCost: undefined }
          : p,
      )
    : rawInput.parcels;

  const mpResult = calculateMultiParcelTransfer({
    totalTransferPrice: effectiveInput.transferPrice,
    transferDate: effectiveInput.transferDate,
    // 공익수용 §164⑨ 1호 특례 게이트 — 필지별 판정에 필요(자산-수준 값).
    transferCause: effectiveInput.transferCause,
    propertyType: effectiveInput.propertyType,
    /**
     * A02(2026-09-02): 자산-수준 `isUnregistered`를 필지에 전파한다.
     *
     * 서브엔진은 미등기를 **이미 정확히 구현했다** — `calcLandLongTermRate`가
     * `if (isUnregistered) return 0`(§95② 본문 괄호: 미등기양도자산은 장특공제 대상에서 제외),
     * 개산공제는 `parcel.isUnregistered ? 0.003 : 0.03`(「소득세법 시행령」 §163⑥1호 괄호).
     * 그런데 `ParcelInput.isUnregistered`를 채우는 경로가 ①⑤⑫⑬ 어디에도 없어 항상 undefined였다.
     *
     * 같은 분기가 미등기를 **이미 알고 있다**는 점에서 내부 모순이었다 — 세율 70%와
     * 기본공제 0은 `effectiveInput.isUnregistered`로 이미 적용하면서 장특공제·개산공제만
     * 빠졌다(실측 129,360,000원 과소 + 개산공제 5,400,000원 필요경비 과대).
     *
     * ⚠️ `??` 필수 — `TransferTaxInput.isUnregistered`가 required boolean이라 그냥 덮으면
     *    자산 플래그가 false일 때 **필지별 축**(`ParcelInput.isUnregistered`)을 조용히 죽인다.
     */
    parcels: parcelsWithOverride.map((p) => ({
      ...p,
      isUnregistered: p.isUnregistered ?? effectiveInput.isUnregistered,
    })),
    ownershipRatio: effectiveInput.ownershipRatio,
    // 정밀판정까지 반영된 비사업용 사실 — 필지별 장기보유특별공제 배제·기산이 갈린다(`multi-parcel-lthd.ts`).
    ...(effectiveInput.isNonBusinessLand
      ? { nonBusinessLandRatio: hasPartialNonBusinessLand(effectiveInput) ? effectiveInput.nonBusinessLandAreaRatio : 1 }
      : {}),
    // 소득세법 시행령 §163⑨ 단서 1호 — 상속·증여 토지의 필지별 평가액 vs §164④ 가액(1990.8.30. 전 필지만 · `multi-parcel-sec163-9.ts`).
    //   부담부증여 양도(§159)·가업상속공제(§97의2④)는 산식이 달라 넘기지 않는다.
    // 함께 양도의 총 양도비 몫(`bundled-route.ts`가 넣는 엔진 내부 필드) — 필지로 나뉘지 않은 자산 단위 금액이라 엔진이 필지 안분 양도가액 비율로
    //   나눈다(계획서 parcel-bundled-common-expense Q-1 a). 함께 양도가 아니면 없다.
    commonTransferExpense: effectiveInput.parcelCommonTransferExpense,
    sec163_9Cause:
      (effectiveInput.acquisitionCause === "inheritance" || effectiveInput.acquisitionCause === "gift") &&
      effectiveInput.transferType !== "burdened_gift" &&
      !effectiveInput.familyBusinessInheritance
        ? effectiveInput.acquisitionCause
        : undefined,
  });
  for (let pi = 0; pi < mpResult.parcelResults.length; pi++) {
    const pr = mpResult.parcelResults[pi];
    const parcelLabel = `필지 ${pi + 1}`;
    const expenseDesc = pr.estimatedDeduction > 0
      ? `개산공제 ${pr.estimatedDeduction.toLocaleString("ko-KR")}`
      : pr.swapApplied
        ? `자본적지출+양도비 ${pr.expenses.toLocaleString("ko-KR")} (§97②단서)`
        : pr.expenses.toLocaleString("ko-KR");
    if (pr.sec163_9Proviso1) {
      const d = pr.sec163_9Proviso1;
      steps.push({ label: `[${parcelLabel}] ${pr.sec163_9Proviso1.selected === "converted" ? "취득가액 (의제취득일 전 상속·증여)" : "취득가액 (1990.8.30. 전 상속·증여 토지)"}`, formula: d.formula, amount: d.acquisitionPrice, legalBasis: d.legalBasis, sub: true });
    }
    steps.push({ label: `[${parcelLabel}] 양도차익`, formula: `안분가 ${pr.allocatedTransferPrice.toLocaleString("ko-KR")} - 취득가 ${pr.acquisitionPrice.toLocaleString("ko-KR")} - 경비 ${expenseDesc}`, amount: pr.transferGain });
    steps.push({ label: `[${parcelLabel}] 장특공제`, formula: pr.lthdBasis ?? `${(pr.longTermHoldingRate * 100).toFixed(0)}%`, amount: pr.longTermHoldingDeduction, sub: true });
  }
  const mpTaxableGain = mpResult.totalTransferGain;
  const mpLtd = mpResult.totalLongTermHoldingDeduction;
  const mpTransferIncome = mpResult.totalTransferIncome;
  // 명세서 «전체 양도차익» 산식이 이 step을 고른다 — 필지별 값을 그대로 적어 문구만으로 합계를 검산하게 한다(음수 필지는 뺀다).
  const mpGainFormula = mpResult.parcelResults
    .map((pr, pi) => {
      const term = `필지 ${pi + 1} ${Math.abs(pr.transferGain).toLocaleString("ko-KR")}`;
      if (pi === 0) return pr.transferGain < 0 ? `필지 1 -${Math.abs(pr.transferGain).toLocaleString("ko-KR")}` : term;
      return pr.transferGain < 0 ? ` - ${term}` : ` + ${term}`;
    })
    .join("");
  steps.push({ label: "양도차익 합계", formula: mpGainFormula, amount: mpTaxableGain, legalBasis: TRANSFER.TRANSFER_GAIN });
  steps.push({ label: "장기보유특별공제 합계", formula: mpResult.nblPartLthd?.formula ?? "필지별 합산", amount: mpLtd, legalBasis: TRANSFER.LONG_TERM_DEDUCTION, sub: true });
  steps.push({ label: "양도소득금액 합계", formula: `${mpTaxableGain.toLocaleString("ko-KR")} - ${mpLtd.toLocaleString("ko-KR")}`, amount: mpTransferIncome });

  const mpBasicDeduction = input.skipBasicDeduction
    ? 0
    : calcBasicDeduction(mpTaxableGain, mpLtd, input.annualBasicDeductionUsed ?? 0, input.isUnregistered, parsedRates.basicDeductionRules);
  const mpTaxBase = Math.max(0, mpTransferIncome - mpBasicDeduction);
  // 집계가 skipBasicDeduction으로 부르면 단계를 넣지 않는다 — 일반(`transfer-tax-income-steps.ts`)·재개발 경로와 같다(결과뷰 리뷰 후속 4번).
  if (!input.skipBasicDeduction) {
    steps.push({ label: "기본공제", formula: `${mpBasicDeduction.toLocaleString("ko-KR")}`, amount: mpBasicDeduction, legalBasis: TRANSFER.BASIC_DEDUCTION });
  }
  steps.push({ label: "과세표준", formula: `${mpTransferIncome.toLocaleString("ko-KR")} - ${mpBasicDeduction.toLocaleString("ko-KR")}`, amount: mpTaxBase, legalBasis: TRANSFER.TAX_BASE_CALC });

  const mpRateParts = buildParcelRateParts(mpResult.parcelResults, effectiveInput);
  const mpRatesDiffer = parcelRatesDiffer(mpResult.parcelResults, effectiveInput);
  // 한 필지 중 일부만 비사업용이면 §104⑤ 후단 파트 분리 — 일반 경로 STEP 7과 같은 함수·같은 몫(장특 차감 후 `netShare`)이다.
  // 종전에는 자산 단위 `calcTax`만 불러 «전체 누진 + 비사업용분 × 10%p»로 과대했다(5억/1억 · 80%: 122,620,000 — 비다필지 107,884,000).
  const resolveMpTax = (clauseAfterReduction?: "aggregate" | "per_asset", basicFirstPart?: number) => resolveSplitAwareTax({
    taxBase: mpTaxBase,
    transferIncome: mpTransferIncome,
    basicDeduction: mpBasicDeduction,
    splitDetail: undefined,
    // 취득일이 달라 세율 판정이 갈리는 필지는 필지별 세율(사용자 결정 2026-12-24) — 갈리지 않으면 undefined라 자산 단위 그대로다.
    parcelRateParts: mpRateParts,
    parsedRates,
    taxRateInput: withNblPartNetShare(effectiveInput, mpResult.nblPartLthd),
    multiHouseSurchargeResult,
    clauseAfterReduction,
    basicFirstPart,
  });
  const reduceMp = (tax: ReturnType<typeof resolveMpTax>) => calcReductions(
    tax.calculatedTax,
    input.reductions,
    parsedRates.selfFarmingRules,
    input.newHousingDetails,
    parsedRates.newHousingMatrix,
    input.transferDate,
    mpTransferIncome,
    mpBasicDeduction,
    mpTaxBase,
    input.acquisitionDate,
    input.standardPriceAtAcquisition,
    input.standardPriceAtTransfer,
    // F-6: §97의2·§97의5 시한·하이브리드 contractDate fallback — 메인 경로(finalize)와 동일 인자.
    // (마지막 positional 인자 — 순서 어긋남 없음. 다필지=토지라 numeric 영향은 사실상 없으나 일관성 확보)
    input.assetContractDate,
    input.isUnregistered,
    buildParcelReductionParts(effectiveInput, mpResult.parcelResults, mpRateParts, tax.splitPartDetail), // §77·§77의2·§77의3 취득 시기 필지별 판정
    expropriationAcquisitionDate(input), // §77⑨·§77의3③ — 상속 = 피상속인 취득일
    input.nonHeirBequest, // 수유자 — §69 피상속인 경작기간 미합산 · §77 불성립 고지
    undefined, // §97의5 감면대상 소득 — 이 경로는 합계 소득 그대로
    input.transferCause, // §77의2① 「시행자에게 양도」 요건의 대체값 (NBL2611-C11)
  );
  // 기본공제를 먼저 받을 필지를 바꿔 가며 끝까지 계산해 총 부담이 가장 작은 것을 쓴다 — 다건 집계의 동순위 후보 평가와 같은 기준(재일46014-1685).
  const burdenOf = ({ tax, reductions }: { tax: ReturnType<typeof resolveMpTax>; reductions: ReturnType<typeof reduceMp> }) => {
    const { reductionTypeApplied } = reductions;
    const reductionAmount = applyReductionStatutoryCap({
      reductionAmount: reductions.reductionAmount, reductionTypeApplied, transferYear: input.transferDate.getUTCFullYear(), priorUsage: input.priorReductionUsage ?? [],
    }).cappedAmount;
    const determinedTax = Math.max(0, tax.calculatedTax - reductionAmount);
    const local = resolveLocalIncomeTax({ localBasisTax: tax.local.calculatedTax, determinedTax, reductionAmount, section114_2Penalties: [] }).localIncomeTax;
    const rural = reductionTypeApplied && reductionAmount > 0
      ? resolveTaxCreditRuralSurtax({ reductionTypeApplied, reductionAmount, isSelfCultivatedExpropriatedLand: input.isSelfCultivatedExpropriatedLand }).surtax
      : 0;
    return determinedTax + local + rural;
  };
  const { tax: mpTaxResult, reductions: mpReductions } = [undefined, ...(mpBasicDeduction > 0 && mpRateParts ? mpRateParts.keys() : [])]
    .map((first) => resolveTaxAfterReduction(input, (clause) => resolveMpTax(clause, first), reduceMp))
    .reduce((best, c) => (burdenOf(c) < burdenOf(best) ? c : best));
  steps.push(buildCalculatedTaxStep(mpTaxResult, mpTaxBase));
  const mpPartRateClauses = splitPartRateClauses(mpTaxResult.splitPartDetail);
  const {
    reductionAmount: mpReduction,
    reductionType: mpReductionType,
    reductionTypeApplied: mpReductionTypeApplied,
    reducibleIncome: mpReducibleIncome,
    reducibleIncomeBuckets: mpReducibleIncomeBuckets,
    aggregateReductionRate: mpAggregateReductionRate,
    newHousingReductionDetail: mpNewHousingDetail,
    publicExpropriationDetail: mpExproDetail,
    selfFarmingReductionDetail: mpSelfFarmingDetail,
    // CB-07 — 종전에는 이 넷을 꺼내지 않아 결과에 근거가 남지 않았다.
    //   §77의2(대토보상)·§77의3(개발제한구역)·§97 시리즈·하이브리드를 다필지로 신청하면
    //   세액은 반영되는데 상세 카드·조문 근거가 통째로 사라졌다.
    gbDesignatedLandDetail: mpGbDetail,
    publicRentalLandDetail: mpRentalLandDetail,
    replacementLandDetail: mpReplacementDetail,
    rental97TaxDetail: mpRental97TaxDetail,
    hybridTaxDetail: mpHybridTaxDetail,
  } = mpReductions;
  /**
   * §133 5년 누적 한도 — 형제 4경로(finalize·redevelopment·rental-housing-step·mixed-use)와
   * **같은 단일 소스**를 부른다 (CB-04).
   *
   * evaluator 내부 캡은 **연간 한도뿐**이므로(§77 2억 · §69 1억), 이 호출이 없으면
   * 사용자가 입력한 `priorReductionUsage`가 이 경로에서 **구별력 0**이 된다 — 같은 입력을
   * 단필지로 넣으면 5년 한도가 깎는데 다필지면 안 깎이는 dual-truth였다.
   */
  const mpCap = applyReductionStatutoryCap({
    reductionAmount: mpReduction,
    reductionTypeApplied: mpReductionTypeApplied,
    transferYear: input.transferDate.getUTCFullYear(),
    priorUsage: input.priorReductionUsage ?? [],
  });
  const mpCappedReduction = mpCap.cappedAmount;
  const mpParcelNotices = parcelReductionNotices(mpReductions, mpReductionTypeApplied);
  const mpSplitReduction = splittingParcelReduction(effectiveInput, mpResult.parcelResults);
  if (mpCap.step) steps.push(mpCap.step);

  const mpDeterminedTax = truncateToWon(Math.max(0, mpTaxResult.calculatedTax - mpCappedReduction));

  /**
   * 농어촌특별세 (감면세액 × 20%) — 「농어촌특별세법」 §5①1호 (D10-02).
   *
   * 종전에는 이 분기가 감면을 결정세액에서 차감하면서도 농특세를 **아예 계산하지 않았다**.
   * 판정은 `transfer-tax-rural-surtax.ts` 단일 소스 — 비과세는 열거주의이고(농특세령 §4①1호)
   * §69는 무조건 비과세, §77은 「직접 경작한 토지」 조건부, 그 밖(§77의2·§77의3·§97 시리즈)은 과세다.
   * 하이브리드는 자체 경로가 계산하므로 여기서 제외한다(이중 부과 방지 — finalize와 동일 규약).
   */
  let mpRuralSurtax = 0;
  /** CB-07 — 하이브리드 상세 echo (자체 농특세 포함). 결과 카드가 근거를 잃지 않게 한다. */
  const mpHybridEcho: Partial<TransferTaxResult> = {};
  if (
    mpReductionTypeApplied !== undefined &&
    HYBRID_ARTICLE[mpReductionTypeApplied] !== undefined &&
    mpCappedReduction > 0
  ) {
    // 농특세 비과세(농특세령 §4⑦1호): §98의3·§98의5 — evaluator의 exempt 플래그 단일 진실.
    const isExemptTax = mpHybridTaxDetail?.ruralSurtaxExempt === true;
    mpRuralSurtax = isExemptTax ? 0 : applyRate(mpCappedReduction, 0.2);
    if (mpRuralSurtax > 0) {
      steps.push({
        label: `${HYBRID_ARTICLE[mpReductionTypeApplied]} 농어촌특별세 (감면세액 × 20%)`,
        formula: `감면세액 ${mpCappedReduction.toLocaleString("ko-KR")} × 20% = ${mpRuralSurtax.toLocaleString("ko-KR")}`,
        amount: mpRuralSurtax,
        legalBasis: ruralSurtaxDeductionBasis(effectiveInput.transferDate),
      });
    }
    if (mpHybridTaxDetail && mpHybridTaxDetail.id === mpReductionTypeApplied) {
      const merged = {
        ...mpHybridTaxDetail,
        reductionAmount: mpCappedReduction,
        taxReductionForRuralSurtax: isExemptTax ? 0 : mpCappedReduction,
        ruralSurtax: mpRuralSurtax,
      };
      if (merged.id === "unsold_98_7") mpHybridEcho.unsold987Detail = merged;
      else if (merged.id === "unsold_99_2") mpHybridEcho.unsold992Detail = merged;
      else if (merged.id === "unsold_98_3") mpHybridEcho.unsold983Detail = merged;
      else if (merged.id === "unsold_98_5") mpHybridEcho.unsold985Detail = merged;
      else if (merged.id === "unsold_98_4") mpHybridEcho.unsold984Detail = merged;
      else mpHybridEcho.unsold986Detail = merged;
    }
  }
  if (
    mpReductionTypeApplied !== undefined &&
    HYBRID_ARTICLE[mpReductionTypeApplied] === undefined &&
    mpCappedReduction > 0
  ) {
    const verdict = resolveTaxCreditRuralSurtax({
      reductionTypeApplied: mpReductionTypeApplied,
      reductionAmount: mpCappedReduction,
      isSelfCultivatedExpropriatedLand: input.isSelfCultivatedExpropriatedLand,
    });
    mpRuralSurtax = verdict.surtax;
    if (verdict.surtax > 0) {
      steps.push({
        label: "농어촌특별세 (감면세액 × 20%)",
        formula: `감면세액 ${mpCappedReduction.toLocaleString("ko-KR")} × 20% = ${verdict.surtax.toLocaleString("ko-KR")} — ${verdict.reason}`,
        amount: verdict.surtax,
        legalBasis: verdict.legalBasis,
      });
    } else if (verdict.verdict === "unknown") {
      steps.push(ruralSurtaxUnknownStep(verdict));
    }
  }
  const mpPenaltyBase = effectiveInput.acquisitionMethod === "appraisal"
    ? (effectiveInput.appraisalValue ?? 0)
    : 0;
  const mpPenaltyResult = calculateBuildingPenalty(effectiveInput, mpPenaltyBase);
  const mpPenaltyTax = mpPenaltyResult?.penalty ?? 0;
  const mpDeterminedTaxWithPenalty = mpDeterminedTax + mpPenaltyTax;
  // 지방세법 §103의9② 가산분은 결정세액과 따로 절사한다(`localIncomeTaxOf`).
  const mpLocal = resolveLocalIncomeTax({
    localBasisTax: mpTaxResult.local.calculatedTax, determinedTax: mpDeterminedTax, reductionAmount: mpCappedReduction, section114_2Penalties: [mpPenaltyTax],
  });
  const mpLocalIncomeTax = mpLocal.localIncomeTax;
  // 이 경로는 지방소득세 단계를 싣지 않는다 — 소득세의 10%와 갈릴 때만 근거를 남긴다.
  if (mpLocal.detail) steps.push({ label: "지방소득세", formula: localIncomeTaxFormula(mpLocal, mpDeterminedTax, mpPenaltyTax), amount: mpLocalIncomeTax, legalBasis: TRANSFER.LOCAL_INCOME_TAX });

  let mpFilingDelayedPenalty = 0;
  let mpPenaltyDetail: TransferTaxPenaltyResult | undefined;
  if (input.filingPenaltyDetails || input.delayedPaymentDetails) {
    mpPenaltyDetail = calculateTransferTaxPenalty({
      filing: input.filingPenaltyDetails,
      delayedPayment: input.delayedPaymentDetails,
    });
    mpFilingDelayedPenalty = mpPenaltyDetail?.totalPenalty ?? 0;
  }
  // US-29 — 지방소득세 가산세(지방세기본법 §53~§55) — 정상 경로 finalize와 같은 leaf
  const mpLocalIncomePenalty = computeLocalIncomePenalty(input.filingPenaltyDetails, mpPenaltyDetail, {
    delayed: input.delayedPaymentDetails,
    own: { determinedTax: mpDeterminedTax, basisDelta: mpLocal.basisDelta },
  });
  if (mpLocalIncomePenalty) steps.push(...localIncomePenaltySteps(mpLocalIncomePenalty));

  return {
    isExempt: false,
    transferGain: mpTaxableGain,
    taxableGain: mpTaxableGain,
    usedEstimatedAcquisition: false,
    /**
     * [echo] 표시 전용 — 세액 불변. 필요경비 = Σ(필지 `expenses` + `estimatedDeduction`).
     *
     * 🔴 종전에는 싣지 않아 신고서·명세서가 「취득가액 = 양도가액 − 양도차익 − 필요경비」 역산에서 필요경비를 0으로 보고
     *   필요경비만큼 취득가액을 부풀렸다(두 필지 취득 2억·경비 3백만: 406,000,000 / 비어 있음 — 진짜 400,000,000 / 6,000,000).
     * 필지별 값은 `multi-parcel-transfer.ts`가 이미 상호 배타로 만든다 — 환산 필지는 개산공제(`estimatedDeduction`), swap 필지는
     * 직접 지출(`expenses`, 개산공제 0), 실가 필지는 `expenses` — 그래서 합이 이중 계상되지 않는다.
     * `estimatedBase`는 싣지 않는다(환산·실가 혼합이라 단일 환산 근거가 없다).
     */
    expenses: mpResult.parcelResults.reduce((sum, pr) => sum + pr.expenses + pr.estimatedDeduction, 0),
    penaltyBase: 0, // 다필지 분기: 가산세는 §114조의2 건물 한정으로 토지 다필지 경로에 미적용
    longTermHoldingDeduction: mpLtd,
    longTermHoldingRate: mpTaxableGain > 0 ? mpLtd / mpTaxableGain : 0,
    /**
     * [표시 전용 · 세액 불변] 표2 「1주택」 축 표지 — 일반 반환과 같은 리졸버(일반 경로는 `deemedOneHouseBy155`를 넘기지만 이 분기는 그보다 먼저 반환한다).
     * 다필지는 토지 전용이라 공제율은 언제나 표1(`multi-parcel-transfer.ts` `table1RateAt`)이다. 종전에는 표지도 sub-step도 없어 화면이 옛 결과로 보고
     * 화면 거주 ≥ 24개월이면 「1세대1주택 표2 적용」·보유/거주 재안분(13,000,000 → 10,000,000 / 3,000,000)을 그렸다(계획서
     * `one-house-display-remaining-4.plan.md` §2 · 사용자 결정 2026-12-24 P4-Q3 (a)). 표지가 있으면 화면 대체 판정이 꺼진다 — 값(true/false)은 소비처가 토지 결과에서 읽지 않는다.
     */
    lthdTable2OneHouseAxis: resolveLthdTable2OneHouseAxis(effectiveInput, undefined),
    lthdStartDate: rawInput.acquisitionDate, // 다필지: 용도변경 분기 적용 안 됨, 당초 취득일
    basicDeduction: mpBasicDeduction,
    taxBase: mpTaxBase,
    appliedRate: mpTaxResult.appliedRate,
    ...filingRateEcho(mpTaxResult), // 신고서 ③ — 종전에는 호를 싣지 않아 「-」였다(다필지 40%·70%·50% 실측 2026-11-23)
    ...(mpPartRateClauses ? { splitPartRateClauses: mpPartRateClauses } : {}),
    shortTermNote: mpTaxResult.shortTermNote,
    progressiveDeduction: mpTaxResult.progressiveDeduction,
    calculatedTax: mpTaxResult.calculatedTax,
    surchargeType: mpTaxResult.surchargeType,
    surchargeRate: mpTaxResult.surchargeRate,
    isSurchargeSuspended: mpTaxResult.surchargeSuspended,
    reductionAmount: mpCappedReduction,
    reductionType: mpReductionType,
    reductionTypeApplied: mpReductionTypeApplied,
    reducibleIncome: mpReducibleIncome,
    // 소득세법 §90①의 B(감면율 전)·E — 없으면 일괄 집계가 율이 곱해진 `reducibleIncome`을 B(율 1)로 합성해
    //   §103② 기본공제 흡수 잔여(C)를 율 없이 빼 감면이 과대해졌다(함께 양도한 자산 소득 < 기본공제일 때).
    reducibleIncomeBuckets: mpReducibleIncomeBuckets,
    aggregateReductionRate: mpAggregateReductionRate,
    determinedTax: mpDeterminedTax,
    penaltyTax: mpPenaltyTax,
    localIncomeTax: mpLocalIncomeTax,
    ...localIncomeTaxDetailEcho(mpLocal),
    ruralSurtax: mpRuralSurtax,
    totalTax:
      mpDeterminedTaxWithPenalty + mpLocalIncomeTax + mpFilingDelayedPenalty + mpRuralSurtax + (mpLocalIncomePenalty?.total ?? 0),
    ...(mpLocalIncomePenalty ? { localIncomePenalty: mpLocalIncomePenalty } : {}),
    steps,
    newHousingReductionDetail: mpNewHousingDetail,
    publicExpropriationDetail: mpExproDetail,
    selfFarmingReductionDetail: mpSelfFarmingDetail,
    gbDesignatedLandDetail: mpGbDetail,
    publicRentalLandDetail: mpRentalLandDetail,
    replacementLandDetail: mpReplacementDetail,
    rental97TaxDetail: mpRental97TaxDetail,
    ...mpHybridEcho,
    penaltyDetail: mpPenaltyDetail,
    parcelDetails: mpRateParts
      ? mpResult.parcelResults.map((p, i) => {
          return {
            ...p,
            ...(mpRatesDiffer ? { rateBasis: parcelRateBasisText(p, effectiveInput) } : {}),
            ...(mpSplitReduction && mpSplitReduction.type === mpReductionTypeApplied ? { reductionBasis: mpSplitReduction.basisTexts[i] } : {}),
          };
        })
      : mpResult.parcelResults,
    ...(mpParcelNotices.length > 0 ? { warnings: mpParcelNotices } : {}),
    ...(mpRateParts ? { parcelRateParts: mpRateParts } : {}),
    /**
     * A20(2026-09-02): 다필지 조기반환이 정상경로의 결과 조립을 건너뛰면서 상류 STEP의
     * 산출물을 하나도 싣지 않았다. 세율에는 STEP 0.6 재판정이 `effectiveInput`을 통해
     * 반영되는데 **판정 근거 카드는 화면에 뜨지 않는** 상태였다(세액은 움직였는데 근거가 없다).
     * 세액 불변 · 표시 전용.
     */
    ...(pre1990LandResult ? { pre1990LandValuationDetail: pre1990LandResult } : {}),
    ...(carryoverDetail ? { carryoverTaxationDetail: carryoverDetail } : {}),
    // 🔴 세액에 닿는 echo — 집계(`transfer-tax-aggregate-asset-records.ts` `nblOverride`)가 이 판정으로 세율군을 정한다. 빠지면 체크박스 원시값이 쓰여
    //   정밀판정이 «사업용»·«부분 초과»인 다필지 토지가 함께 양도에서 전량 비사업용으로 과세됐다(단건은 정상).
    // 파트별 장특이 갈린 자산의 «장특 차감 후» 비사업용 몫 — 집계가 같은 몫으로 소득을 나눈다.
    ...(mpResult.nblPartLthd ? { nblPartLthd: mpResult.nblPartLthd } : {}),
    ...(effectiveInput.isNonBusinessLand && !hasPartialNonBusinessLand(effectiveInput) && !effectiveInput.isUnregistered && isNblLthdExclusionEra(effectiveInput.transferDate)
      ? { lthdExclusionReason: "non_business_land_pre_2016" as const }
      : {}),
    ...(nonBusinessLandJudgment ? { nonBusinessLandJudgmentDetail: nonBusinessLandJudgment } : {}),
    ...(multiHouseSurchargeResult
      ? { multiHouseSurchargeDetail: multiHouseSurchargeResult }
      : {}),
    ...(mpTaxResult.nblSurchargeExcluded
      ? { nblSurchargeExcluded: true, nblSurchargeExcludedBy: mpTaxResult.nblSurchargeExcludedBy }
      : {}),
  };
}
