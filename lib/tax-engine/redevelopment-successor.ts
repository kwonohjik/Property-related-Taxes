/**
 * 재개발/재건축 양도소득세 — 승계조합원 분기 (사례 48)
 *
 * 관리처분계획인가일 이후 입주권을 상속·증여·매매로 승계 취득한 자가 신축APT 양도 시
 * §166 인가전·인가후 안분 산식을 우회하고 단순 차감 산식을 적용한다.
 *
 * 산식:
 *   양도차익 = transferPrice − 승계취득가액(actualAcquisitionPrice) − postApprovalExpenses
 *   보유기간 = completionDate ~ transferDate  (사용검사필증 교부일 기산)
 *   LTHD    = 표1 (3년 미만 0, 3년차 6%, 매년 +2%, 15년+ 30% 캡)
 *
 * 결과 구조:
 *   preApproval = 0 fill (안분 우회)
 *   postApprovalExistingHouse = primary
 *   settlement = 0 fill (settlement 미지원 — validate 차단)
 *
 * 법령 근거:
 *  - 사전-2019-법령해석재산-0649 (2020.02.11.) ★ 직접
 *  - 소법 시행령 §162①4호 (자가건설 의제 — 사용승인서 교부일)
 *  - 소법 §95② 본문 괄호 (입주권 LTHD 0 — 신축APT 양도 시 부동산 보유기간 적용)
 *
 * Pre-Do 환류 (2026-05-14): PDF 예제 양도소득금액 계산명세서 자산종류 = "일반주택(3)".
 * 인가전·인가후 안분 미표시 — 단순 housing 양도와 동치 처리.
 */

import { addYears } from "./utc-date";
import { calculateHoldingPeriod } from "./tax-utils";
import { calculateEstimatedAcquisitionPrice } from "./tax-utils";
import { computeEstimatedDeduction } from "./tax-utils";
import { estimatedDeductionRate } from "./legal-codes";
import { buildingPenaltyMethodApplies } from "./transfer-tax-building-penalty";
import { applyLthdToGain, computeLthdRateSplit } from "./redevelopment-lthd";
import { resolveAptResidenceMonths, resolveSuccessorOwnResidenceMonths } from "./redevelopment-lthd";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import type {
  RedevelopmentBranchDetail,
  RedevelopmentResult,
} from "./types/transfer-redevelopment.types";
import type { RedevelopmentOrchestratorInput } from "./redevelopment";

/**
 * 승계조합원 분기 — 단순 차감 산식 + 준공일 기산 LTHD/세율.
 */
export function runSuccessorMember(
  input: RedevelopmentOrchestratorInput,
): RedevelopmentResult {
  const { redevelopment, transferDate, transferPrice } = input;

  // validate 보장 — completionDate 필수, settlementDirection !== "receive"|"pay" 차단.
  // 방어적 fallback: completionDate 부재 시 acquisitionDate (실제로는 validate 차단됨).
  const completionDate = redevelopment.completionDate ?? input.acquisitionDate;

  // 사례 48 — 승계조합원 취득가액은 자산 카드의 통합 acquisitionPrice(=actualAcquisitionPrice) 우선 사용.
  // 상속·증여·매매 어느 취득원인이든 자산 카드의 검증된 acquisitionPrice 도출 경로를 활용(상속은 STEP 0.45 `inheritedAcquisition`).
  // §166④1호 평가액(`redevelopment.rightsValue`)으로 대신하지 않는다 — 아래 2026-10-26 주석.
  // ★ 모순 해소 — "권리가액(§166④, 인가일 평가액)" 슬롯에 "취득시점 평가액"을 강제 매핑하던 이중 입력 제거.
  /**
   * 🔴 **`??` → `> 0` 판정으로 교체 (2026-08-25 — E2-01).**
   *
   * `??`는 nullish 연산자라 **0을 그대로 통과**시킨다. 그런데 화면 경로에서는 두 소스가 모두
   * 0으로 도달할 수 있었다:
   *   · `RedevelopmentBlockCards`의 승계조합원 토글 핸들러가 `redevRightsValue: ""`를 **강제로 비우고**
   *   · `RedevelopmentBlock`이 §166 ⑤「인가전 분 종전 부동산 취득가액」 섹션을 승계 모드에서 숨기며
   *   · 그 자리를 대신한다고 안내하는 상단 자산 카드 취득가액은 `CompanionAcqPurchaseBlock`이
   *     `assetKind === "redevelopment_apt"`이면 렌더하지 않았다 (**두 안내 카드가 서로를 가리키는 순환**)
   * ⇒ 취득원인 **매매**에는 취득가액 입력 경로가 어디에도 없어 `acquisitionPrice = 0`이 전송됐고,
   *   `??`가 0을 통과시켜 **양도가액 전액이 양도차익**이 됐다(실측 산출세액 315,000,000원 과대).
   *
   * 「소득세법」 §97①1호는 취득가액을 **가목 실지거래가액** 아니면 **나목 매매사례가액·감정가액·
   * 환산취득가액**으로 정한다 — 0은 어느 쪽도 아니다. 그래서 0은 「취득가액 0원」이 아니라
   * **「미입력」**으로 읽고, 확인 가능한 소스가 하나도 없으면 **계산을 중단**한다.
   * 조용히 숫자를 만들어 내면 화면에는 아무 경고 없이 세액만 3억 넘게 부풀어 오른다.
   *
   * 정상 경로에서는 도달하지 않는 상태다 — ⑧ `validateRedevelopmentAsset`과 ⑫ Zod refine이
   * 먼저 막는다(같은 배치에서 함께 추가). 이 throw는 그 두 관문이 뚫렸을 때 울리는 **트립와이어**이며,
   * 형제 엔진 `redevelopment-land-contribution.ts`가 §166③ 분모 부재에 대해 이미 쓰는 방식과 같다.
   * 호출자 입력의 결함이라 `INVALID_INPUT`(400)으로 던진다 — 종전 `TaxRateNotFoundError`는 500이라, 주 자산 ⑫에
   * 이 검사가 없던 동안 API 직접 호출·증여 승계(⑧도 통과)가 서버 결함처럼 응답했다(계획서 redev-successor-acq-price-required.plan.md).
   */
  /**
   * §166④1호 평가액(`rightsValue`)으로 대신하지 않는다(2026-10-26 — 계획서 redev-successor-bg-acq-method Q-2 a).
   * 그 값은 원조합원 종전자산의 관리처분 가격이지 승계인의 취득가액(§97①1호 가목 · 시행령 §163⑨)이 아니다. 대체가 있던 동안
   * 감정·매매사례 플래그가 취득가액을 0으로 만든 화면 경로가 숨은 칸 값으로 조용히 계산됐고, API로 임의 평가액을 보내면 세액이 0이 됐다.
   */
  const estimate = input.successorEstimate;
  const bgEstimate = input.successorBurdenedGiftEstimate;
  const estimated = estimate
    ? resolveSuccessorEstimate(estimate, transferPrice, input)
    : bgEstimate && bgEstimate.value > 0
      ? resolveBurdenedGiftSuccessorEstimate(bgEstimate, input)
      : undefined;
  const successorAcquisitionPrice = estimated
    ? estimated.acquisition
    : (input.actualAcquisitionPrice ?? 0) > 0
      ? input.actualAcquisitionPrice!
      : (() => {
          throw new TaxCalculationError(
            TaxErrorCode.INVALID_INPUT,
            "승계조합원 신축주택 취득가액을 확인할 수 없습니다 — " +
              "취득가액(매매는 실지거래가액 · 증여는 증여 신고가액 · 상속은 상속개시일 평가액)이 필요합니다. " +
              "(소득세법 §97①1호 · 시행령 §163⑨)",
          );
        })();
  // 추계면 필요경비는 개산공제다(§97②2호 본문) — 환산이 단서(가목 < 나목)에 걸리면 자본적지출·양도비 등(인가 후 필요경비)이다.
  const postApprovalExpenses = estimated ? estimated.expenses : (redevelopment.postApprovalExpenses ?? 0);

  // ─ Step 1: 단순 차감 양도차익 ─
  const gain = transferPrice - successorAcquisitionPrice - postApprovalExpenses;

  // ─ Step 2: 보유기간 = 준공일 ~ 양도일 ─
  const holdingPeriod = calculateHoldingPeriod(completionDate, transferDate);
  const holdingMonths = holdingPeriod.years * 12 + holdingPeriod.months;
  const holdingDays = holdingPeriod.days;

  /**
   * ─ Step 3: LTHD ─ §95② 표1/표2 (시행령 §159의4)
   *
   * 🔴 2026-08-25 정정(E1-08 — **세액 변경**): 종전에는 이 파일이 **표1 전용 함수를 자체 정의**해
   *    `isOneHouseSingle`·거주월수를 한 번도 읽지 않았다. 그런데 이 파일 헤더는 이 분기를
   *    「단순 housing 양도와 **동치** 처리」라고 선언하고, **상위 오케스트레이터는 같은 입력을
   *    1세대1주택으로 인정해 §95③ 12억 안분을 발동**시킨다 — 한 계산 안에서 1세대1주택 여부가
   *    두 개의 답을 가졌고, 방향은 납세자에게 불리했다(표1 0.22 vs 표2 0.80).
   *
   *    §95②의 「조합원으로부터 취득한 것은 제외한다」 괄호는 **§94①2호가목 조합원입주권**에 붙은
   *    것이다. 승계조합원이 **준공 후 신축주택**을 양도하면 그 자산은 §94①**1호**(건물)이므로
   *    그 괄호가 걸리지 않는다 — 표 판단은 §159의4 축(양도일 현재 1주택 + 거주 2년)을 그대로 탄다.
   *
   * ⚠️ 거주월수는 **신축주택 거주월수**(`newHouseResidenceMonths`)다 — 이 분기의 보유기간이
   *    **준공일 기산**(시행령 §162①4호)이라 그 구간 안의 거주만 §159의4의 「보유기간 중 거주기간」에
   *    해당한다. 종전주택 거주월수(`priorHouseResidenceMonths`)는 승계 전 타인의 거주라 무관하다 —
   *    **단 증여자와 계속 같은 세대였다고 선언한 증여 승계**(`successorGiftSameHousehold`)는 그 세대의 종전주택 거주가
   *    「1세대로서 거주한 기간」이라 표2 대상 판정에 통산한다(사전-2020-법령해석재산-0691). 공제율의 거주분은 본인 신축 거주만이다.
   */
  //
  // 🔑 §154① 비과세 판정과 **같은 leaf**다(OH-48·OH-50) — 신축 거주 입력이 비면 Step4 거주값
  //    (⑧이 「입주일 ≥ 준공일」로 막아 둔 값)을 쓴다. 종전에는 여기만 `?? 0`이라 한 계산 안에서
  //    비과세는 Step4 거주를, 표2는 0개월을 봤다.
  const residenceMonthsInput = {
    newHouseResidenceMonths: redevelopment.newHouseResidenceMonths,
    residencePeriodMonths: input.residencePeriodMonths,
  };
  // 표2 **대상 판정**(거주 2년)은 증여 승계의 종전주택 거주 통산을 포함하고(사전-2020-법령해석재산-0691), 공제율의 거주분은 본인의 신축주택 거주만 쓴다(#38-9).
  const successorGateYears = Math.floor(
    resolveAptResidenceMonths({
      ...residenceMonthsInput,
      isSuccessorMember: true,
      successorGiftSameHousehold: redevelopment.successorGiftSameHousehold,
      priorHouseResidenceMonths: redevelopment.priorHouseResidenceMonths,
    }) / 12,
  );
  const successorResidenceYears = Math.floor(resolveSuccessorOwnResidenceMonths(residenceMonthsInput) / 12);
  const lthdSplit = computeLthdRateSplit(
    holdingPeriod.years,
    input.isOneHouseSingle ?? false,
    successorGateYears,
    successorResidenceYears,
    transferDate, // 표2 연혁 축(2009~2020 양도분은 보유 연 8% 단일축)
  );
  const lthdRate = lthdSplit.total;
  const lthdAmount = gain > 0 && lthdRate > 0 ? applyLthdToGain(gain, lthdRate) : 0;
  // 보유분·거주분(표시용) — 원조합원 분기(`splitLthdAmount`)와 같은 식이다. 종전에는 표2 80%도 전액 보유분이라 카드가 「표1 (보유만)」으로 적었다.
  const lthdHoldingPart = lthdAmount > 0 ? applyLthdToGain(gain, lthdSplit.holding) : 0;

  // ─ Step 4: 단기세율 구간 표지 — 적용 세율은 결과의 `appliedRate` · `rateClause`가 말한다(SR1225-39 — 보유 개월만 본 라벨은 중과 · 2021.6.1. 전 세율과 어긋났다) ─
  const totalMonthsForRate = holdingPeriod.years * 12 + holdingPeriod.months;

  // ─ Step 5: RedevelopmentBranchDetail 3분기 (preApproval·settlement = 0 fill) ─
  const zeroBranch: RedevelopmentBranchDetail = {
    apportionedTransfer: 0,
    apportionedAcquisition: 0,
    gain: 0,
    holdingMonths: 0,
    holdingDays: 0,
    lthd: 0,
    lthdRate: 0,
    branchAcqDate: completionDate,
    branchTransferDate: transferDate,
    expenses: 0,
    lthdHoldingPart: 0,
    lthdResidencePart: 0,
  };

  const postApprovalExistingHouse: RedevelopmentBranchDetail = {
    apportionedTransfer: transferPrice,
    // ★ P8 — 결과 카드 표시값과 실제 차감값 일치 (successorAcquisitionPrice 단일 출처)
    apportionedAcquisition: successorAcquisitionPrice,
    gain,
    holdingMonths,
    holdingDays,
    lthd: lthdAmount,
    lthdRate,
    branchAcqDate: completionDate, // ★ 보유기간 기산일 = 준공일
    branchTransferDate: transferDate,
    expenses: postApprovalExpenses,
    ...(lthdSplit.holdingOnly ? { lthdHoldingOnlyTable2: true as const } : {}),
    lthdHoldingPart,
    lthdResidencePart: lthdAmount - lthdHoldingPart,
  };

  // ─ Step 6: 합계 ─
  const totalLthd = lthdAmount;
  const taxableIncome = Math.max(0, gain - totalLthd);

  return {
    preApproval: { ...zeroBranch },
    postApprovalExistingHouse,
    settlement: { ...zeroBranch },
    total: {
      gain,
      lthd: totalLthd,
      taxableIncome,
    },
    salePriceTotal: undefined, // 분양가 개념 미적용
    receiveOnlyMode: undefined,
    valuationMeta: {
      method: "successor_member_decree_162_1_4",
      numerator: undefined,
      denominator: undefined,
      rationale:
        "사전-2019-법령해석재산-0649 (승계조합원) + 시행령 §162①4호 (자가건설 의제)",
    },
    estimatedLumpDeduction: undefined,
    successorMemberApplied: true,
    successorMemberDetail: {
      applied: true,
      completionDate,
      holdingDaysFromCompletion:
        holdingPeriod.years * 365 + holdingPeriod.months * 30 + holdingPeriod.days, // approx
      shortTermRateApplied: totalMonthsForRate < 24,
      acquisitionMethod: estimate?.method ?? "actual",
      ...(estimate && estimated
        ? {
            estimatedDeduction: estimated.deduction,
            estimatedValue: estimated.value,
            standardPriceAtAcquisition: estimate!.standardPriceAtAcquisition,
            ...(estimated.swap ? { necessaryExpenseSwap: estimated.swap } : {}),
            ...(estimated.swap?.chosen !== "direct" && (input.redevelopment.postApprovalExpenses ?? 0) > 0
              ? { notDeductedExpense: input.redevelopment.postApprovalExpenses }
              : {}),
            ...(successorPenalty114_2Applies(estimate!.method, completionDate, transferDate) ? { penalty114_2Unapplied: true } : {}),
          }
        : {}),
      ...(!estimate && bgEstimate && estimated
        ? { burdenedGiftExpense: { method: bgEstimate.method, value: estimated.value, deduction: estimated.deduction, ...(estimated.swap ? { swap: estimated.swap } : {}) } }
        : {}),
    },
  };
}

/**
 * 승계조합원 완공 APT 취득가액 추계(감정가액·매매사례가액·환산취득가액) — 매매 승계만 싣는다(계획서 `redev-successor-apt-estimate.plan.md` Q-1 a).
 * 취득일은 사용승인일(시행령 §162①4호)이라 「취득 당시 기준시가」는 사용승인일 당시 값이다.
 */
export interface SuccessorEstimateInput {
  method: "appraisal" | "salesCase" | "converted";
  /** 감정가액·매매사례가액(④가 지분 스케일 적용) — 환산은 엔진이 구한다 */
  value?: number;
  /** 사용승인일 당시 기준시가(물건 전체 100%) — 환산 분자 · 개산공제 base(§163⑥ — 지분 축소는 `computeEstimatedDeduction`) */
  standardPriceAtAcquisition: number;
  /** 환산 분모 — 양도 당시 기준시가(§164⑧·⑨ 반영 후 · `resolveConversionDenominatorAtTransfer`) */
  conversionDenominator?: number;
}

function resolveSuccessorEstimate(
  estimate: SuccessorEstimateInput,
  transferPrice: number,
  input: RedevelopmentOrchestratorInput,
): {
  acquisition: number;
  expenses: number;
  deduction: number;
  value: number;
  swap?: { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" };
} {
  const value =
    estimate.method === "converted"
      ? calculateEstimatedAcquisitionPrice(transferPrice, estimate.standardPriceAtAcquisition, estimate.conversionDenominator ?? 0)
      : (estimate.value ?? 0);
  if (!(value > 0)) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "승계조합원 신축주택 취득가액 추계값을 확인할 수 없습니다 — 감정가액·매매사례가액 또는 환산에 쓰는 취득·양도 당시 기준시가가 필요합니다. " +
        "(소득세법 시행령 §176의2③ · §162①4호)",
    );
  }
  // 개산공제(§163⑥) — 승계 APT는 건물(2호)이라 3/100, 미등기 3/1000. base는 지분 기준시가(일반 경로 `calcTransferGain`과 같다).
  const deduction = computeEstimatedDeduction(
    estimate.standardPriceAtAcquisition,
    estimatedDeductionRate(input.isUnregistered),
    input.ownershipRatio,
  );
  return chooseEstimatedOrDirect(estimate.method === "converted", value, deduction, input);
}

type ResolvedSuccessorEstimate = ReturnType<typeof resolveSuccessorEstimate>;

/**
 * §97②2호 — 추계면 필요경비는 개산공제(본문)이고, 환산취득가액에만 단서가 붙는다:
 * 가목(환산 + 개산공제) < 나목(자본적지출·양도비 등)이면 나목만 필요경비(취득가액은 빼지 않는다).
 * 나목은 이 분기의 인가 후 필요경비(양도비 안분 포함)다. 일반 경로 `calcNecessaryExpense`와 같은 비교식(동률은 본문).
 */
function chooseEstimatedOrDirect(
  converted: boolean,
  value: number,
  deduction: number,
  input: RedevelopmentOrchestratorInput,
): ResolvedSuccessorEstimate {
  const directSide = input.redevelopment.postApprovalExpenses ?? 0;
  if (converted && directSide > 0) {
    const estimatedSide = value + deduction;
    if (directSide > estimatedSide)
      return { acquisition: 0, expenses: directSide, deduction, value, swap: { estimatedSide, directSide, chosen: "direct" } };
    return { acquisition: value, expenses: deduction, deduction, value, swap: { estimatedSide, directSide, chosen: "estimated" } };
  }
  return { acquisition: value, expenses: deduction, deduction, value };
}

/**
 * 승계조합원 완공 APT × 부담부증여 × 환산(K-5)·기준시가 — 취득가액·개산공제는 §159가 정한 값(채무비율 안분 후 · `buildBurdenedGiftBreakdown`)이다.
 * 필요경비 규칙은 일반 주택 부담부증여·매매 승계 추계와 같다(계획서 `remaining-4-measurements.plan.md` §F · Q-52 a):
 * 기준시가는 개산공제만, 환산은 §97②2호 단서 택일(나목 = β로 줄인 인가 후 필요경비). 실지(K-4)는 이 입력이 없다(종전 경로).
 */
export interface SuccessorBurdenedGiftEstimateInput {
  method: "converted" | "standard_price";
  /** §159 안분 취득가액(단서 택일 전) */
  value: number;
  /** §163⑥ 개산공제 = 취득시 기준시가 × 채무비율 × 율(단서 택일 전) */
  deduction: number;
}

function resolveBurdenedGiftSuccessorEstimate(
  estimate: SuccessorBurdenedGiftEstimateInput,
  input: RedevelopmentOrchestratorInput,
): ResolvedSuccessorEstimate {
  return chooseEstimatedOrDirect(estimate.method === "converted", estimate.value, estimate.deduction, input);
}

/**
 * 「소득세법」 §114의2① 가산세가 **일반 주택이라면** 걸렸을 조합인가 — 감정가액·환산취득가액 · 사용승인일부터 5년 이내(당일 포함).
 * 승계조합원에게는 적용하지 않는다(법문 「거주자가 건물을 신축」 · 해석 미확보 — 계획서 Q-2 a). 결과에 「확인 필요」를 고지하는 게이트일 뿐이다.
 */
export const SUCCESSOR_PENALTY_114_2_NOTICE =
  "확인 필요 — 「소득세법」 제114조의2(감정가액 또는 환산취득가액 적용에 따른 가산세): 건물을 신축하고 5년 이내에 감정가액·환산취득가액으로 양도하면 " +
  "그 가액의 5%를 가산세로 더합니다. 승계조합원 신축주택은 조합이 지은 건물을 받은 것이라(취득시기만 사용승인일 — 시행령 제162조 제1항 제4호) " +
  "이 가산세를 더하지 않았습니다. 적용 여부를 다룬 해석을 찾지 못했으니 신고 전에 관할 세무서나 세무사에게 확인하세요.";

function successorPenalty114_2Applies(method: SuccessorEstimateInput["method"], completionDate: Date, transferDate: Date): boolean {
  if (method === "salesCase") return false;
  if (!buildingPenaltyMethodApplies(method === "converted" ? "estimated" : "appraisal", transferDate)) return false;
  return transferDate.getTime() <= addYears(completionDate, 5).getTime();
}
