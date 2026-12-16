/**
 * STEP 3 — 과세 양도차익 결정 (1세대1주택 고가주택 기준 초과분 안분 + 부수토지 비과세 제외).
 *
 * [법령 근거]
 * - 「소득세법」 제89조 제1항 제3호 단서 · 같은 법 시행령 제160조 제1항 — 고가주택(양도 당시
 *   실지거래가액이 기준금액 초과)은 양도차익 × (양도가액 − 기준금액) ÷ 양도가액 만큼만 과세한다.
 *   기준금액은 **양도일** 기준이다 — 6억 / 9억(2008-10-07~) / 12억(2021-12-08~). G-5.
 * - 「소득세법」 시행령 제154조 제1항 — 1세대1주택 비과세의 보유요건(2년).
 *
 * `transfer-tax.ts` 800줄 정책으로 분리했다. 분기 순서·산식 문자열은 종전 그대로다.
 */
import { calcOneHouseProration } from "./transfer-tax-helpers";
import {
  resolveHighValueHouseThreshold,
  formatHighValueThresholdLabel,
} from "./one-house/threshold";
import {
  applyHousingLandExclusions,
  hasHousingLandExemptExclusion,
} from "./transfer-tax-split-rate";
import { highValueExcessLandTaxableGain } from "./high-value-excess-land";
import { TRANSFER } from "./legal-codes";
import { housingExcessNeedsStdInputsOfInput } from "./housing-excess-split";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { buildSplitGainFormula } from "./transfer-tax-split-display";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { TransferTaxInput, CalculationStep } from "./types/transfer.types";

export function resolveTaxableGain(args: {
  effectiveInput: TransferTaxInput;
  splitDetail: SplitGainResult | undefined;
  transferGain: number;
  isExempt: boolean;
  isPartialExempt: boolean;
  /** 산출근거 — 호출부 steps에 push */
  steps: CalculationStep[];
}): number {
  const { effectiveInput, splitDetail, transferGain, isExempt, isPartialExempt, steps } = args;
  // 우선순위: burdenedGiftDenominator (부담부증여 — 해석 B) > totalPropertyTransferPrice (지분) > transferPrice (단독)
  const prorate = (g: number) =>
    calcOneHouseProration(
      effectiveInput.transferDate,
      g,
      effectiveInput.transferPrice,
      effectiveInput.totalPropertyTransferPrice,
      effectiveInput.burdenedGiftDenominator,
    );

  // G-2·G-3: 비과세 대상이 아닌 부수토지분(배율 초과분 · 보유 2년 미만분)을 12억 안분 대상에서
  // 빼고 전액 과세한다 (겸용주택 ①→② 패턴)
  // #17 — 같은 날 취득 주택의 배율 초과: 토지·건물 가액 구분 입력 경로가 있는 조합인데 구분 근거(기준시가)가 없어 분리하지 못했다.
  //   비과세로 끝내지도(초과분이 조용히 비과세) 한 덩어리로 과세하지도 않고 막는다 — ⑧이 같은 술어로 먼저 막으므로 API 직접 호출만 여기 온다.
  if (!splitDetail && housingExcessNeedsStdInputsOfInput(effectiveInput)) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "토지 면적이 건물 정착면적의 지역별 배율 한도를 넘는데 토지·건물 가액을 구분할 기준시가가 없습니다 — 초과분은 비사업용 토지로 분리해 과세해야 합니다. " +
        "취득 당시 개별주택가격·㎡당 개별공시지가·건물 기준시가와 양도 당시 ㎡당 개별공시지가·건물 기준시가를 입력하세요 (소득세법 §89①3호·§99①1호·시행령 §166⑥).",
      { housingExcessSplitInputsMissing: true },
    );
  }
  const exclusion = applyHousingLandExclusions({
    input: effectiveInput,
    splitDetail,
    isExempt,
    isPartialExempt,
    prorate,
  });
  if (exclusion) {
    steps.push(exclusion.step);
    return exclusion.taxableGain;
  }
  /**
   * 겸용 파트 카드 — 주택 부수토지 카드가 겸용 엔진이 낸 «증축 증가분» 몫을 받은 경우. 몫은 비과세에서 빠져 전액 과세하고, 나머지는 종전대로
   * (전액 비과세 0 · 일부 비과세는 안분 — 단위 배율 초과분 몫이 있으면 재산세제과-915 회신 방식). 겸용 엔진 `buildHousingPart`의 `proratedLandGain`과 같은 식이다.
   */
  const extShare = effectiveInput.houseExtensionLandShare ?? 0;
  if (extShare !== 0 && !splitDetail && (isExempt || isPartialExempt)) {
    const rest = transferGain - extShare;
    const unit = effectiveInput.highValueExcessShare ?? 0;
    const restTaxable = isExempt
      ? 0
      : unit !== 0 && rest !== 0
        ? highValueExcessLandTaxableGain({ landGain: rest + unit, excessGain: unit, prorate })
        : prorate(rest);
    const taxable = extShare + restTaxable;
    steps.push({
      label: "부수토지 비과세 제외 (증축 증가분)",
      formula:
        `증축으로 늘어난 한도 내 토지분 양도차익 ${extShare.toLocaleString("ko-KR")}은 비과세 대상이 아니라 전액 과세 + ` +
        `나머지 토지분 ${rest.toLocaleString("ko-KR")}은 ${isExempt ? "비과세" : "고가주택 안분 후 과세분 " + restTaxable.toLocaleString("ko-KR")}`,
      amount: taxable,
      legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
    });
    return taxable;
  }
  if (isExempt && hasHousingLandExemptExclusion(effectiveInput)) {
    // G-3 때문에 전액 비과세 조기 반환을 건너뛰었는데 분리 결과가 없다 — 비과세를 유지한다
    // (조용한 전액 과세 금지).
    // ⚠️ `isExempt`만으로 판정하면 안 된다 — §155⑳ 시나리오 B 성립은 `isExempt=true`인 채로
    //    STEP 2.5 §161 안분을 거쳐야 하는 별개의 조기반환 억제 경로다(`canEarlyReturnPrhp`).
    return 0;
  }
  if (!isPartialExempt) return transferGain;

  /**
   * #17-2 확장 — 토지·건물 분리 파트가 없는 한도 내 토지 카드(함께 양도 부수토지 카드 · 겸용 주택 토지 카드)가 같은 1세대1주택 단위의 배율 초과분 몫(X)을 받은 경우.
   * 기획재정부 재산세제과-915(2011.10.27.) 회신 방식 — 이 카드 양도차익에 X를 더한 «전체 부수토지»를 안분하고 X를 뺀다(음수면 0). 분리 파트가 있는 주택 카드는
   * 위 `applyHousingLandExclusions`가 같은 함수로 처리한다.
   */
  const unitShare = effectiveInput.highValueExcessShare ?? 0;
  //   토지 차손 단위(카드와 몫이 모두 음수)도 같은 식을 부호만 대칭으로 쓴다 — `resolveUnitExcessShares`가 이익 · 차손이 섞인 단위에는 음수 몫을 주지 않는다.
  if (unitShare !== 0 && !splitDetail && transferGain !== 0) {
    const taxable = highValueExcessLandTaxableGain({ landGain: transferGain + unitShare, excessGain: unitShare, prorate });
    const label = formatHighValueThresholdLabel(resolveHighValueHouseThreshold(effectiveInput.transferDate));
    const denom = effectiveInput.burdenedGiftDenominator ?? effectiveInput.totalPropertyTransferPrice ?? effectiveInput.transferPrice;
    const whole = transferGain + unitShare;
    const prorated = prorate(whole);
    steps.push({
      label: `과세 양도차익 (${label} 초과분 — 재산세제과-915 회신 방식)`,
      formula:
        `고가주택(기준금액 초과) + 배율 초과 부수토지 — 기획재정부 재산세제과-915(2011.10.27.) 회신 방식: 전체 부수토지 양도차익 ${whole.toLocaleString("ko-KR")}` +
        `(이 카드 ${transferGain.toLocaleString("ko-KR")} + 같은 단위 배율 초과분${unitShare < 0 ? " 양도차손" : ""} 몫 ${unitShare.toLocaleString("ko-KR")})의 안분 후 과세분 ${prorated.toLocaleString("ko-KR")} (분모 ${denom.toLocaleString("ko-KR")}, ${label}) − ` +
        `배율 초과분 ${unitShare.toLocaleString("ko-KR")} = 기준면적 이내 토지분 과세 양도차익 ${taxable.toLocaleString("ko-KR")}` +
        (taxable !== prorated - unitShare ? (whole < 0 ? " (토지 차손인데 양수여서 0)" : " (음수여서 0)") : ""),
      amount: taxable,
      legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
    });
    return taxable;
  }

  const taxableGain = prorate(transferGain);
  /**
   * OH-04 — 토지·건물 분리취득이면 **같은 `prorate`** 로 파트별 과세 양도차익을 역기입한다.
   * 장특공제(`calcLongTermHoldingDeduction`)는 파트별 보유연수로 공제율을 달리 곱하므로 파트 값이
   * 필요한데, 종전에는 거기서 「실제 1주택 && 파트 가액 > 기준」으로 안분을 **다시 판정**해
   * §155 의제 1주택·공유지분(물건 전체 분모)·비과세 미충족 세대에서 과세표준과 다른 기준으로 공제했다.
   * 안분 여부(`isPartialExempt`)와 분모(부담부증여 > 공유지분 전체 > 양도가액)는 이 STEP의 판정이 정본이다.
   */
  if (splitDetail) {
    // 차손 파트도 같은 비율로 안분한다 — 12억 초과분 차손만 12억 초과분 양도차익과 통산한다(계획서 `transfer-split-part-loss-offset-p2.plan.md` Q-1).
    //   자산 합계(`prorate(transferGain)`)는 이미 차손을 넣고 안분하므로 이제 Σ파트 = 자산이다(종전에는 차손 파트만 전액이라 어긋났다).
    splitDetail.land.taxableGainAfterProration ??= prorate(splitDetail.land.gain);
    splitDetail.building.taxableGainAfterProration ??= prorate(splitDetail.building.gain);
  }
  const denom =
    effectiveInput.burdenedGiftDenominator ??
    effectiveInput.totalPropertyTransferPrice ??
    effectiveInput.transferPrice;
  const isBurdened = effectiveInput.burdenedGiftDenominator !== undefined;
  const isFractional =
    !isBurdened &&
    effectiveInput.totalPropertyTransferPrice !== undefined &&
    effectiveInput.totalPropertyTransferPrice !== effectiveInput.transferPrice;
  const denomLabel = isBurdened ? "증여가액 C" : isFractional ? "총양도가" : "양도가";
  // G-5: 적힌 기준금액이 실제로 쓰인 값이어야 한다 — 「12억」을 리터럴로 적으면 과거 양도분에서
  //      산식이 자기 값을 만들지 못한다(2008-10-06 7억 양도: 적힌 대로면 음수).
  const thresholdLabel = formatHighValueThresholdLabel(
    resolveHighValueHouseThreshold(effectiveInput.transferDate),
  );
  steps.push({
    label: `과세 양도차익 (${thresholdLabel} 초과분)`,
    formula: `${transferGain.toLocaleString("ko-KR")} × (${denomLabel} ${denom.toLocaleString("ko-KR")} - ${thresholdLabel}) / (${denomLabel} ${denom.toLocaleString("ko-KR")})`,
    amount: taxableGain,
    legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
  });
  return taxableGain;
}

/**
 * 양도차익 산출근거 문자열 — 취득가액 산정방식 3분기.
 *
 * ⚠️ 파생 입력(`effectiveInput`) 기준으로 통일한다. 원본 `input` 기준이면
 *    CB 환산은 취득가·개산공제가 0이고 §97② swap은 개산공제가 실제 경비와 어긋나
 *    산식이 금액과 불일치한다.
 */
export function buildGainFormula(args: {
  swapApplied: boolean | undefined;
  useEstimatedAcquisition: boolean | undefined;
  transferPrice: number;
  acquisitionPrice: number;
  estimatedBase: number;
  appliedExpenses: number;
  /** §97③ 감가상각비 — 있으면 취득가에서 공제한 값으로 표기한다(산식이 자기 값을 만들도록). */
  depreciation?: number;
  /**
   * 토지·건물 분리(split) 결과 — 있으면 **파트 합 기준**으로 쓴다(Phase C). split은 자산 단위
   * `acquisitionPrice`(=0)·`appliedExpenses`(=직접경비 합뿐, 개산공제 제외)가 실제 차감값이 아니라
   * 「양도가 − 0 − 0」이 찍혔다. 파트 echo가 없거나 항등식이 깨지면 종전 분기로 후퇴한다.
   */
  splitDetail?: SplitGainResult;
}): string {
  const { swapApplied, useEstimatedAcquisition, transferPrice, acquisitionPrice, estimatedBase, appliedExpenses, depreciation = 0, splitDetail } = args;
  if (splitDetail) {
    const splitFormula = buildSplitGainFormula(splitDetail);
    if (splitFormula) return splitFormula;
  }
  const depNote = depreciation > 0 && !swapApplied ? ` − 감가상각비 ${depreciation.toLocaleString("ko-KR")}` : "";
  const effectiveInput = { transferPrice, acquisitionPrice, useEstimatedAcquisition };
  let gainFormula: string;
  if (swapApplied) {
    // §97② 2호 단서: 필요경비 = 자본적지출+양도비 단독 → 환산취득가액은 차감·표시에서 제외.
    // 상가(CB) swap은 effectiveInput.useEstimatedAcquisition=false라 최상위에서 분기(환산·상가 공통).
    gainFormula = [
      `양도가(${effectiveInput.transferPrice.toLocaleString("ko-KR")})`,
      `필요경비(자본적지출+양도비 ${appliedExpenses.toLocaleString("ko-KR")})`,
    ].join(" - ");
  } else if (effectiveInput.useEstimatedAcquisition) {
    gainFormula = [
      `양도가(${effectiveInput.transferPrice.toLocaleString("ko-KR")})`,
      `취득가(환산 ${estimatedBase.toLocaleString("ko-KR")}${depNote})`,
      `경비(개산공제 ${appliedExpenses.toLocaleString("ko-KR")})`,
    ].join(" - ");
  } else {
    gainFormula = [
      `양도가(${effectiveInput.transferPrice.toLocaleString("ko-KR")})`,
      `취득가(${effectiveInput.acquisitionPrice.toLocaleString("ko-KR")}${depNote})`,
      `경비(${appliedExpenses.toLocaleString("ko-KR")})`,
    ].join(" - ");
  }
  return gainFormula;
}
