/**
 * 증여세 — 엔진이 읽는데 비우면 조용히 다른 세액이 되는 입력의 **공용 게이트** (⑧·⑫ 단일 소스).
 *
 * ⑧ `components/calc/gift-tax-form-validate.ts`와 ⑫ `lib/validators/inheritance-gift-required-refines.ts`가
 * 같은 술어를 부른다. 조건을 두 곳에 따로 적으면 한쪽만 바뀌어 「UI 통과 ↔ API 400」 모순이 생긴다.
 *
 * 2026-09-30 Zod↔엔진 필수 점검 2차(#16·#17·#18 + §4.3 동일인 합산 회차 존재 요구).
 */
import { isUnrealIsoDate } from "@/lib/calc/prior-gift-date-rule";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { isAggregationDonor } from "@/lib/tax-engine/gift-prior-aggregation";
import { needsSameDonorAnswer } from "@/lib/tax-engine/gift-prior-aggregation";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { roundTaxableValueProblem } from "@/lib/tax-engine/gift-prior-round-rules";
import { isReducedFarmlandRow } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundRowsOn } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-round-rules";
import { collectDroppedSubPriors } from "@/lib/tax-engine/gift-prior-aggregation";
import { droppedRoundAggregatedRows } from "@/lib/tax-engine/gift-prior-aggregation";
import { priorRowsForCurrentRound } from "@/lib/tax-engine/gift-prior-round-rules";
import { isDropoutCandidateDonor } from "@/lib/tax-engine/gift-prior-round-rules";
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-round-rules";
import type { PriorAggregationResult } from "@/lib/tax-engine/gift-prior-aggregation";
import { droppedRoundTaxableValueCheck } from "@/lib/calc/gift-dropped-round-taxable-value";
import { giftPriorSameDateIssue } from "@/lib/calc/gift-prior-same-date-rule";
import type { DropoutNeedsDirectInput } from "@/lib/tax-engine/gift-prior-aggregation";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { jointLiabilityStatutorilyExempt } from "@/lib/calc/gift-joint-liability-exempt";
import { nomineeAggregationGate } from "@/lib/tax-engine/gift-nominee-trust-era";
import { isNomineeGeneralStreamFiling } from "@/lib/tax-engine/gift-nominee-trust-era";
import { isMarriageBirthEligibleRelation } from "@/lib/tax-engine/deductions/gift-deductions";
import { isMarriageBirthEraDate } from "@/lib/tax-engine/deductions/gift-deductions";
import { isSameDeductionClause } from "@/lib/tax-engine/deductions/gift-deductions";
import { isSpouseTransitionDate } from "@/lib/tax-engine/deductions/gift-deductions";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { APPRAISAL_FEE_ERA_DATES } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { isBeforeAppraisalFeeDeductionEra, unlistedAppraisalFeeSum } from "@/lib/tax-engine/deductions/appraisal-fee-deduction";
import type { AppraisalFeeInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftDisasterLossApplicable } from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import { giftDisasterLossDeadlineIso } from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import type { GiftDisasterLossInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { parseAmount } from "@/lib/calc/number-parse";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import { giftPre2000GiftsOver30B } from "@/lib/calc/pre-2000-gift-rate-transition";
import { PRE_2000_GIFTS_OVER_30B_MESSAGE } from "@/lib/calc/pre-2000-gift-rate-transition";
import { roundMarriageBirthRequired } from "@/lib/calc/gift-round-marriage-birth";
import { roundMarriageBirthCumulativeIssue } from "@/lib/calc/gift-round-marriage-birth";
import { specialTreatmentEraMessage } from "@/lib/calc/special-treatment-era-rule";
import { priorGiftsSpecialTreatmentEraError } from "@/lib/calc/special-treatment-era-rule";

/** 사전증여 회차에서 누락을 판정하는 필드 — 반환 순서가 ⑧ 메시지 우선순위다. */
export type PriorRoundRequiredField =
  | "donor"
  | "farmlandReductionAmount"
  | "sameDonorAsCurrent"
  | "giftTaxBase"
  | "computedTax"
  | "additionalGenerationSkipSurcharge"
  | "roundMarriageBirthDeduction";

interface PriorRoundLike {
  /** 그 회차 증여일 — 「그 회차 혼인·출산 공제액」 필수 판정에만 읽는다 */
  giftDate?: string;
  giftAmount: number;
  donor?: GiftDonorRelation;
  sameDonorAsCurrent?: boolean;
  donorDeceasedDate?: string;
  specialTreatmentType?: "startup" | "family_business";
  giftTaxBase?: number;
  computedTax?: number;
  wasGenerationSkip?: boolean;
  additionalGenerationSkipSurcharge?: number;
  farmlandReductionApplied?: boolean;
  farmlandReductionAmount?: number;
  roundMarriageBirthDeduction?: number;
}

/**
 * 사전증여(§47② 합산) 회차의 누락 필수 입력.
 *
 * - 증여자 — 없으면 합산 그룹을 정할 수 없어 합산에서 빠진다.
 * - §71 농지 감면 회차의 감면세액 — 없으면 조세특례제한법 §133④ 5년간 1억원 한도 누계가 0으로
 *   읽혀 금번 감면이 커진다.
 *   「감면 적용」 회차의 감면세액은 정의상 0보다 크다(`> 0`).
 * - 관계 값만으로 사람을 구별할 수 없는 회차의 «이번 증여자와 같은 사람인가» — 비우면 같은 관계의
 *   다른 사람 증여가 §47②로 합산된다.
 * - 동일인 합산 회차(비특례)의 과세표준 ⑤·산출세액 ⑦·(세대생략 회차) 추가 할증세액 ⑫ —
 *   상속세 및 증여세법 §58①·② 납부세액공제·한도와 §57 할증 산식에 쓰인다. **값의 존재만** 요구한다:
 *   공제 범위 안의 회차는 과세표준·산출세액·할증세액이 실제로 0이다.
 * - 이번 증여의 §47② 합산 대상이면서 2024.1.1. 이후 직계존속 일반 회차의 「그 회차 혼인·출산 공제액」 — 별지 제10호서식 부표 3 ⑨.
 *   공란이면 엔진이 앞 회차에서 받은 혼인·출산 공제를 0으로 읽어 과세표준이 부풀므로 차단한다. 「0」은 통과(그 회차에 공제가 없었음).
 *   판정 단일 소스: `roundMarriageBirthRequired`(`gift-round-marriage-birth.ts`).
 * @param nomineeGeneralStream 이번 증여가 명의신탁 일반 스트림이면 true — 증여재산공제가 없어(§55①1호) 재차감을 읽지 않는다
 */
export function missingPriorRoundInputs(
  p: PriorRoundLike,
  currentDonor: GiftDonorRelation | "" | undefined,
  giftDate: string,
  nomineeGeneralStream = false,
): PriorRoundRequiredField[] {
  if (!(p.giftAmount > 0)) return [];
  if (!p.donor) return ["donor"];
  const missing: PriorRoundRequiredField[] = [];
  if (p.farmlandReductionApplied && !((p.farmlandReductionAmount ?? 0) > 0)) {
    missing.push("farmlandReductionAmount");
  }
  if (currentDonor && p.sameDonorAsCurrent === undefined && needsSameDonorAnswer(p, currentDonor, giftDate)) {
    missing.push("sameDonorAsCurrent");
  }
  if (currentDonor && isAggregationDonor(p, currentDonor) && !p.specialTreatmentType) {
    if (p.giftTaxBase == null) missing.push("giftTaxBase");
    if (p.computedTax == null) missing.push("computedTax");
    if (p.wasGenerationSkip && p.additionalGenerationSkipSurcharge == null) {
      missing.push("additionalGenerationSkipSurcharge");
    }
  }
  if (
    p.roundMarriageBirthDeduction === undefined &&
    p.giftDate !== undefined &&
    roundMarriageBirthRequired({ ...p, giftDate: p.giftDate }, currentDonor, giftDate, nomineeGeneralStream)
  ) {
    missing.push("roundMarriageBirthDeduction");
  }
  return missing;
}

/**
 * 상속세 및 증여세법 §59 외국납부세액공제 — 외국납부세액이 있으면 국외 증여재산 과세표준
 * (같은 법 시행령 §48이 준용하는 §21① 한도 산식의 분자)이
 * 필요하다. 없으면 엔진이 한도를 적용하지 않아 외국납부세액 전액을 공제한다.
 */
export function foreignGiftTaxBaseMissing(
  foreignTaxPaid: number | undefined,
  foreignGiftTaxBase: number | undefined,
): boolean {
  return (foreignTaxPaid ?? 0) > 0 && !((foreignGiftTaxBase ?? 0) > 0);
}

export interface GiftDisasterLossIssue {
  /** 어느 칸의 문제인가 — Zod 경로·⑧ 오류 위치 */
  field: "lossValue" | "compensatedValue" | "disasterDate";
  message: string;
}

/**
 * 상증법 §54(§23① 준용) 재해손실공제 입력 차단 — ⑧(`gift-tax-form-validate.ts`)과 ⑫(Zod superRefine)의 **단일 술어**.
 * 적용 대상(`giftDisasterLossApplicable`)이 아닌 재산은 검사하지 않는다(UI가 숨기고 ④가 strip, 직접 API 입력은 엔진이 무시+경고).
 *
 * 검사 순서(반환은 첫 위반): ① 손실가액 > 0 ② 재난 발생일 필수(상속처럼 「기한 내 가정」 없음) ③ 보전 가능액 ≤ 손실가액
 * (전액 보전 = 같은 값은 허용 — 엔진 max(0, …)와 동기화) ④ 증여일 ≤ 재난일 ≤ 신고기한(§68① 3개월, 국세기본법 §5① 연장 후 — 엔진과 같은 `giftDisasterLossDeadlineIso`)
 * ⑤ 손실가액 ≤ 그 재산 평가액(`valuatedAmount`를 넘겼을 때만 — 인수 채무를 뺀 상한은 엔진이 자르고 경고 — 서버·화면이 같은 평가를 할 수 있을 때).
 *
 * @param item 재산(손실 입력·표지·인수 채무·이름만 읽는다)
 * @param valuatedAmount 그 재산 평가액 — 모르면 생략(엔진이 어차피 상한을 건다)
 */
export function giftDisasterLossIssue(
  item: {
    id?: string;
    name?: string;
    isAggregationExcludedGift?: boolean;
    isStatutoryFormulaValue?: boolean;
    assumedDebtForGift?: number;
    giftDisasterLoss?: GiftDisasterLossInput;
  },
  giftDate: string,
  valuatedAmount?: number,
): GiftDisasterLossIssue | null {
  const loss = item.giftDisasterLoss;
  if (!loss || !giftDisasterLossApplicable(item)) return null;
  const who = item.name?.trim() || item.id || "재산";
  const tag = `재해손실공제(${GIFT.DISASTER_DEDUCTION}) — ${who}`;
  if (!(loss.lossValue > 0)) return { field: "lossValue", message: `${tag}: 재난으로 손실된 재산가액을 입력하세요.` };
  if (!loss.disasterDate) return { field: "disasterDate", message: `${tag}: 재난 발생일을 입력하세요.` };
  if ((loss.compensatedValue ?? 0) > loss.lossValue) {
    return { field: "compensatedValue", message: `${tag}: 보전 가능 금액이 손실가액을 초과합니다. 보전 가능 금액은 손실가액 이하여야 합니다.` };
  }
  if (giftDate) {
    if (loss.disasterDate < giftDate) {
      return { field: "disasterDate", message: `${tag}: 재난은 증여일(${giftDate}) 이후 발생해야 합니다.` };
    }
    const deadline = giftDisasterLossDeadlineIso(giftDate);
    if (deadline && loss.disasterDate > deadline) {
      return { field: "disasterDate", message: `${tag}: 신고기한(${deadline}) 이내 발생한 재난이어야 합니다 (${GIFT.DISASTER_DEDUCTION}가 준용하는 §23①).` };
    }
  }
  // 상한은 그 재산 평가액(영 §20② 「손실된 증여재산의 가액」 — 별지 제6호서식 ①에 적는 실제 손실). 인수 채무를 뺀 상한은
  //   엔진이 잘라 경고한다(calcGiftDisasterLoss) — 실제 손실가액 입력을 막지 않는다(사양 2026-12-19 「상한」).
  if (valuatedAmount !== undefined && loss.lossValue > valuatedAmount) {
    return { field: "lossValue", message: `${tag}: 손실가액이 그 재산 평가액(${valuatedAmount.toLocaleString("ko-KR")}원)을 초과합니다.` };
  }
  return null;
}

/**
 * 상증법 §53 후단 — §47② 1천만원 미달로 합산에서 빠진 동일인 회차가 있는데 「10년 내 기사용 공제」가
 * **공란**이면 그 회차 증여재산가액 합(> 0)을 돌려준다. 해당 없으면 0.
 *
 * 그 회차는 과세가액에 가산되지 않지만 그때 받은 증여재산공제는 10년 한도에 들어간다.
 * 엔진은 그 회차의 공제액을 알 수 없으므로(과세표준 칸·감정평가수수료 등이 섞임 — 자동 추정 금지)
 * 공란이면 한도 전액을 다시 공제해 조용히 과소과세가 된다(교재 사례: 과세표준 4,000,000 → 0).
 * 「0」 입력은 통과(그 회차에 공제가 없었던 경우).
 *
 * ⑧ 전용: ④가 `parseAmount(..) || undefined`로 「0」과 공란을 같은 undefined로 보내므로 ⑫에서는 구분할 수 없다.
 * 판정은 엔진 합산 헬퍼(`aggregatePriorGiftsForGift`)의 echo를 그대로 쓴다(단일 소스).
 */
export function belowThresholdPriorNeedsUsedDeduction(
  priorGifts: PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation | "",
  priorUsedDeductionText: string,
): number {
  if (!giftDate || !donor || priorGifts.length === 0) return 0;
  if (priorUsedDeductionText.trim() !== "") return 0;
  return aggregatePriorGiftsForGift(priorGifts, giftDate, donor).belowThresholdExcludedAmount;
}

/**
 * 상증법 §53 후단 — 다른 §47 동일인 그룹이라 합산에서 빠졌지만 §53 **같은 호**인 10년 내 사전증여
 * (예: 금번 부, 사전 조부 — 둘 다 직계존속. 2014.1.1. 전 금번 증여는 자녀에게서 받은 회차도 같은 호)가 있는데 「10년 내 기사용 공제」가 공란이면
 * 그 회차 증여재산가액 합(> 0)을 돌려준다. 해당 없으면 0. 「0」 입력은 통과.
 *
 * 공제 한도는 「수증자를 기준으로」 호마다 통산되므로 그 회차 공제는 한도에 들어간다. 엔진은 그 공제액을
 * 모르므로 공란이면 한도 전액을 다시 공제한다(실측: 부 4,500만 + 조부 2,000만 → 1,350,000원 과소).
 * 호 비교는 `deriveDonorRelation`(④와 같은 매핑) + `isSameDeductionClause`(금번 증여일의 호 구성 — Q-1).
 * 미성년 여부는 같은 호이므로 성년으로 맞춰 비교.
 * 같은 날(금번 증여일) 회차는 「증여를 받기 전」이 아니므로 제외(동시증여 경로).
 * ⑧ 전용인 이유는 `belowThresholdPriorNeedsUsedDeduction`과 같다.
 */
export function otherGroupSamePoolPriorNeedsUsedDeduction(
  priorGifts: PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation | "",
  priorUsedDeductionText: string,
): number {
  if (!giftDate || !donor || priorGifts.length === 0) return 0;
  if (priorUsedDeductionText.trim() !== "") return 0;
  const pool = deriveDonorRelation(donor, false);
  if (pool === "none") return 0;
  return aggregatePriorGiftsForGift(priorGifts, giftDate, donor)
    .otherGroupPriorGifts.filter(
      (p) =>
        p.giftDate < giftDate &&
        p.donor &&
        isSameDeductionClause(deriveDonorRelation(p.donor, false), pool, giftDate),
    )
    .reduce((s, p) => s + p.giftAmount, 0);
}

/**
 * 상증법 §53 후단 — 같은 동일인 그룹이지만 증여자가 금번 증여일 전 사망해 §47② 합산에서 빠진
 * 10년 내 회차가 있는데 「10년 내 기사용 공제」가 공란이면 그 회차 증여재산가액 합(> 0)을 돌려준다.
 * 해당 없으면 0. 「0」 입력은 통과. 같은 그룹이면 §53 같은 호이므로 호 비교는 필요 없다.
 *
 * 합산은 안 되지만 그 회차 공제는 10년 한도에 들어간다 — 조심2011서0221(부 사망 후 모 증여: 공제 배제 정당,
 * 가산세만 경정)·조심2019인2710(기각). 공란이면 엔진이 한도 전액을 다시 공제한다
 * (실측: 모 4,500만 + 사망한 부 2,000만 → 1,350,000원 과소). ⑧ 전용인 이유는 위 두 술어와 같다.
 */
export function deceasedDonorPriorNeedsUsedDeduction(
  priorGifts: PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation | "",
  priorUsedDeductionText: string,
): number {
  if (!giftDate || !donor || priorGifts.length === 0) return 0;
  if (priorUsedDeductionText.trim() !== "") return 0;
  return aggregatePriorGiftsForGift(priorGifts, giftDate, donor)
    .deceasedExcludedPriorGifts.filter((p) => p.giftDate < giftDate)
    .reduce((s, p) => s + p.giftAmount, 0);
}

/**
 * 상증법 §53 후단 — 조특법 §71 전액 감면 농지(㉯ 0)라 합산에서 빠진 10년 내 회차가 있는데 「10년 내 기사용 공제」가 공란이면
 * 그 회차 증여재산가액 합(> 0)을 돌려준다. 해당 없으면 0. 「0」 입력은 통과. 감면돼도 그 회차에서 공제받은 금액은 10년 한도에
 * 들어간다. ⑧ 전용인 이유는 위 술어들과 같다.
 */
export function fullyReducedFarmlandPriorNeedsUsedDeduction(
  priorGifts: PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation | "",
  priorUsedDeductionText: string,
): number {
  if (!giftDate || !donor || priorGifts.length === 0) return 0;
  if (priorUsedDeductionText.trim() !== "") return 0;
  return aggregatePriorGiftsForGift(priorGifts, giftDate, donor)
    .fullyReducedFarmlandPriorGifts.filter((p) => p.giftDate < giftDate)
    .reduce((s, p) => s + p.giftAmount, 0);
}

export const FULLY_REDUCED_FARMLAND_USED_DEDUCTION_MESSAGE =
  "전액 감면 농지 회차에서 새로 공제받은 증여재산공제(앞 회차에서 이미 쓴 금액 제외)를 「10년 내 기사용 공제」에 입력하세요(없으면 0). (상증법 §53 후단)";

function mixedFarmlandRoundTaxBaseMessage(roundDate: string): string {
  return (
    `가장 최근 사전증여 회차(${roundDate})의 과세표준 ⑤가 그 회차에 합산된 사전증여 가액 합계(감면 농지는 과세부분)보다 큽니다. ` +
    "감면받은 농지분이 들어 있으면 감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요. 감면분을 이미 뺀 값이면 그 ⑤에 포함된 " +
    "더 이전 증여(합산기간이 지난 회차 포함)를 사전증여 행으로 모두 입력하세요" +
    "(감면·과세 혼합 회차의 §58 공제액에 대한 직접 해석은 찾지 못함 — 확인 필요)"
  );
}

/**
 * 가장 최근 합산 회차의 합산 행에 §71 감면받은 농지(㉯ < 가액)가 있고 그 회차 ⑤가 그 회차 합산 행(탈락 회차·그 뒤 사망한 증여자
 * 행 포함)의 가액 합(농지는 ㉯)보다 크면 ⑤에 감면분이 남아 있다 — 그대로 두면 §58 공제가 가산하지 않는 감면분 세액까지 뺀다.
 * ⑤·⑦은 나누지 않고 직접 입력을 요구한다. 감면 농지는 같은 날 행뿐 아니라 앞 날 행도 본다 — 그 회차가 감면세액 0인 농지 증여
 * (5년 한도 소진)면 그 회차 행에 농지 표시가 없는데 앞 농지가액 전액이 ⑤에 들어 있다.
 * 같은 날 감면 농지 회차의 아래 두 조합은 ⑤·⑦을 고쳐도 겹치는 산식을 정할 근거가 없어 막는다(확인 필요): 그 회차에 합산된
 * 증여자가 이번 증여일 전 사망(감면분 제외 × 서일46014-11750 비율) · 합산기간이 지난 앞 회차에도 감면 농지(그 ⑦까지 뺄셈).
 * 행은 원 목록에서 본다(전액 감면 행은 합산 목록에 없다). 이번 증여가 감면 농지면 호출처가 ㉯를 떼고 넘긴다.
 * 한계(확인 필요): 감면분이 그 회차 공제 이하이면 ⑤가 합을 넘지 않아 가려내지 못한다. 증여자 대납 가산으로 ⑤가 커진 회차도 걸린다.
 */
function mixedFarmlandRoundTaxBaseIssue(
  agg: PriorAggregationResult,
  priorGifts: readonly PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation,
): string | undefined {
  const latest = agg.matchedPriorGifts[0];
  if (!latest) return undefined;
  const sameDayFarmland = roundRowsOn(priorGifts, latest.giftDate, giftDate, donor).some(isReducedFarmlandRow);
  if (!sameDayFarmland) {
    // 탈락 회차의 일부 감면 농지는 「계산 미지원」(farmland_partial)이 말한다 — ⑤를 고치라고 먼저 안내하지 않는다
    if (agg.dropoutNeedsDirectInput === "farmland_partial") return undefined;
    const latestDate = parseISO(latest.giftDate);
    const earlierFarmland = priorGifts.some(
      (g) =>
        isDropoutCandidateDonor(g, giftDate, donor) &&
        g.giftDate < latest.giftDate &&
        isWithinSec47Window(g.giftDate, latestDate) &&
        !(g.donorDeceasedDate !== undefined && g.donorDeceasedDate < latest.giftDate) &&
        isReducedFarmlandRow(g),
    );
    if (!earlierFarmland) return undefined;
  }
  if (sameDayFarmland && (latest.computedTax ?? 0) > 0) {
    const overlap = agg.priorRoundHadDeceasedExclusion
      ? "증여자가 이번 증여일 전에 사망한 증여가 함께 합산돼 있어"
      : collectDroppedSubPriors(priorGifts, latest.giftDate, giftDate, donor).some(isReducedFarmlandRow)
        ? "이번 합산기간이 지난 앞 회차에도 감면 농지가 있어"
        : undefined;
    if (overlap) {
      return (
        `가장 최근 사전증여 회차(${latest.giftDate})에 감면받은 농지가 있고 ${overlap} 공제할 산출세액을 정할 수 없습니다. ` +
        `이 조합은 계산을 지원하지 않습니다(확인 필요). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
      );
    }
  }
  const roundSum = droppedRoundAggregatedRows(priorGifts, latest, giftDate, donor).reduce((s, g) => s + priorAggregatedValue(g), 0);
  return (latest.giftTaxBase ?? 0) > roundSum ? mixedFarmlandRoundTaxBaseMessage(latest.giftDate) : undefined;
}

/**
 * 명의신탁 증여의제 차단(`nomineeAggregationGate`, ⑫와 같은 함수)의 ⑧ 호출 — 인자는 ④(`gift-api.ts`)와 같은 변환.
 * `includeCreditInputs`가 false면 4단계 입력(과세특례·대납)은 판정하지 않는다 — 그 단계에서만 고칠 수 있어
 * 3단계에서 막으면 「다음」으로 넘어갈 수 없다.
 */
export function giftNomineeBlockMessage(form: GiftSubFormState, includeCreditInputs: boolean): string | undefined {
  if (!form.donor) return undefined;
  const hasJointLiability = jointLiabilityStatutorilyExempt(form.giftItems, form.stockItems)
    ? false
    : form.donorHasJointLiability;
  return nomineeAggregationGate({
    giftItems: [...form.giftItems, ...form.stockItems],
    priorGifts: priorRowsForCurrentRound(form.priorGifts, form.giftItems, form.giftDate),
    giftDate: form.giftDate,
    donor: form.donor,
    specialTreatment: includeCreditInputs ? form.specialTreatment || undefined : undefined,
    grossUp: includeCreditInputs && form.donorPaysGiftTax === true && hasJointLiability !== true,
  })?.message;
}

// ============================================================
// 증여일 연혁 게이트 (⑧·⑫ 단일 소스) — docs/00-pm/gift-deduction-by-year.plan.md §6
// ============================================================

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 증여세 세액 계산이 지원하는 가장 이른 금번 증여일 (Q-3) */
export const GIFT_TAX_MIN_DATE = "2000-01-01";

export const PRE_2000_GIFT_TAX_MESSAGE =
  "증여일이 2000.1.1. 전인 증여세 계산은 지원하지 않습니다. 당시 세율은 과세표준 30억원을 넘는 구간이 현행과 다릅니다 (상속세 및 증여세법 §26).";

/** 금번 증여일이 세액 계산 하한 전인가. 상속세의 사전증여일에는 쓰지 않는다. */
export function giftDateBelowTaxFloor(giftDate: string): boolean {
  return ISO_DATE.test(giftDate) && giftDate < GIFT_TAX_MIN_DATE;
}

/**
 * 이번 증여일이 달력에 없는 날짜일 때의 문구 — ⑧(전 단계)·⑫·화면 고지 공통. 해당 없으면 null.
 * 날짜 칸은 월·일에 「0」만 치면 「2021-00-07」을 내보낸다 — ⑫ 안의 시기 판정이 예외를 던져 요청이 실패했고, 「2021-02-30」은 그대로 계산됐다.
 */
export function unrealGiftDateMessage(giftDate: string | undefined): string | null {
  return isUnrealIsoDate(giftDate) ? `이번 증여일(${giftDate})이 달력에 없는 날짜입니다 — 월·일을 확인하세요.` : null;
}

/**
 * 「2002.12.31. 이전 배우자 증여에서 공제받은 금액」을 물어야 하는 신고인가 (Q-2).
 * 명의신탁 일반 스트림은 증여재산공제가 없어(§55①1호) 묻지 않는다.
 */
export function spouseDeductedBefore2003Required(
  giftItems: Parameters<typeof isNomineeGeneralStreamFiling>[0],
  donorRelation: DonorRelation,
  giftDate: string,
): boolean {
  return (
    donorRelation === "spouse" &&
    ISO_DATE.test(giftDate) &&
    isSpouseTransitionDate(giftDate) &&
    !isNomineeGeneralStreamFiling(giftItems, giftDate)
  );
}

export const SPOUSE_BEFORE_2003_MISSING_MESSAGE =
  `2002.12.31. 이전 배우자 증여에서 공제받은 금액을 입력하세요. 없었다면 0을 입력합니다 (${GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA}).`;
export const SPOUSE_BEFORE_2003_OVER_MESSAGE =
  "2002.12.31. 이전 배우자 증여공제액은 당시 한도 5억원을 넘을 수 없습니다.";
/** 2002.12.31. 이전 배우자 공제 한도 */
export const SPOUSE_BEFORE_2003_MAX = resolveGiftDeductionRule("2002-12-31").limits.spouse;

/**
 * `spouseDeductedBefore2003Required`가 참일 때의 값 검사. 문제가 없으면 undefined.
 * @param value 공란은 undefined — 0은 「없었음」으로 통과한다. 합산 회차에서 역산하지 않는다.
 */
export function spouseDeductedBefore2003Issue(value: number | undefined): string | undefined {
  if (value === undefined) return SPOUSE_BEFORE_2003_MISSING_MESSAGE;
  return value > SPOUSE_BEFORE_2003_MAX ? SPOUSE_BEFORE_2003_OVER_MESSAGE : undefined;
}

export const MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE =
  `2024.1.1. 전 증여에는 혼인·출산 증여재산공제가 없습니다 (${GIFT.MARRIAGE_BIRTH_ERA_ADDENDA}). 입력한 혼인·출산 공제액을 지워 주세요.`;

/**
 * 2024.1.1. 전 증여에 §53의2 공제액이 남아 있는가 (Q-4). 직계존속 증여가 아니면 엔진이 읽지 않으므로
 * 막지 않는다(그 관계에서는 입력칸도 없다). 기공제액만 남은 경우는 ④가 싣지 않는다.
 */
export function marriageBirthBeforeEra(
  giftDate: string,
  donorRelation: DonorRelation,
  marriageExemption: number | undefined,
  birthExemption: number | undefined,
): boolean {
  return (
    ISO_DATE.test(giftDate) &&
    !isMarriageBirthEraDate(giftDate) &&
    isMarriageBirthEligibleRelation(donorRelation) &&
    (marriageExemption ?? 0) + (birthExemption ?? 0) > 0
  );
}

/** 폼 문자열 → `spouseDeductedBefore2003`. 공란은 undefined, 「0」은 0 — ④·⑧ 공용(「0」 보존) */
export function parseSpouseDeductedBefore2003(text: string | undefined): number | undefined {
  return (text ?? "").trim() === "" ? undefined : parseAmount(text);
}

/**
 * ⑧ — 위 연혁 게이트를 폼 1건에 적용한다. 관계·재산은 ④(`gift-api.ts`)와 같은 변환.
 * 동시증여 추가 건은 호출처가 증여일을 첫 번째 건의 것으로 바꿔 넘긴다(④와 동일).
 */
export function giftDeductionEraError(form: GiftSubFormState): string | undefined {
  if (giftDateBelowTaxFloor(form.giftDate)) return PRE_2000_GIFT_TAX_MESSAGE;
  // 조특법 §30의5·§30의6 신설 전 증여 + 특례 — ⑫ `refineGiftDateEraInputs`와 같은 술어.
  // 사전증여 행은 Step 2(`priorGiftRowsError`)도 보지만, 단계 표시줄로 Step 2를 건너뛴 계산을 여기서 다시 막는다(⑫는 `priorGiftSchema`).
  const specialEra = specialTreatmentEraMessage(form.specialTreatment, form.giftDate);
  if (specialEra) return specialEra;
  const priorSpecialEra = priorGiftsSpecialTreatmentEraError(form.priorGifts);
  if (priorSpecialEra) return priorSpecialEra;
  if (!form.donor) return undefined;
  // 법률 제6048호 부칙 §5 1호 — ⑫ `refineGiftDateEraInputs`와 같은 술어
  if (giftPre2000GiftsOver30B(form.giftDate, form.donor, form.priorGifts)) return PRE_2000_GIFTS_OVER_30B_MESSAGE;
  const relation = deriveDonorRelation(form.donor, resolveIsMinorDonee(form));
  if (spouseDeductedBefore2003Required([...form.giftItems, ...form.stockItems], relation, form.giftDate)) {
    const issue = spouseDeductedBefore2003Issue(parseSpouseDeductedBefore2003(form.spouseDeductedBefore2003));
    if (issue) return issue;
  }
  if (
    marriageBirthBeforeEra(
      form.giftDate,
      relation,
      parseAmount(form.marriageExemption),
      parseAmount(form.birthExemption),
    )
  ) {
    return MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE;
  }
  return giftRoundMarriageBirthCumulativeIssue(form, relation);
}

/**
 * 사전증여 행의 「그 회차 혼인·출산 공제액」 합과 「이미 공제받은 혼인·출산 공제액(누계)」 정합 — ⑫ `refineGiftDateEraInputs`와 같은 술어.
 * 명의신탁 일반 스트림은 이번 증여에 증여재산공제가 없어 요청 규칙을 건너뛴다(한도 1억 합계 규칙은 유지).
 */
function giftRoundMarriageBirthCumulativeIssue(form: GiftSubFormState, relation: DonorRelation): string | undefined {
  const nominee = isNomineeGeneralStreamFiling([...form.giftItems, ...form.stockItems], form.giftDate);
  return roundMarriageBirthCumulativeIssue(
    form.priorGifts,
    parseAmount(form.marriageExemption) + parseAmount(form.birthExemption),
    parseAmount(form.priorUsedMarriageBirthDeduction),
    !nominee && isMarriageBirthEraDate(form.giftDate) && isMarriageBirthEligibleRelation(relation),
  );
}

/**
 * 증여세 §58② drop-out(직전 회차 합산에 들었다가 이번 합산기간이 지난 회차가 있음) — 「가산한 증여재산의 과세표준」
 * (법규과-2208 을설 · 엔진 `resolveEffectivePriorAggregation`)에 쓰는 직전 회차 공제를 입력만으로 구할 수 없는 경우의 문구.
 * 엔진 echo(`dropoutPriorRoundDeduction`·`matchedPriorGifts[0]`)를 그대로 읽는다(단일 소스). ⑧(2·3단계)·⑫ 공용.
 *   - 직전 회차 공제(역산) = 직전 회차 합산기간 입력 가액 합 − 직전 회차 ⑤ < 0: ⑤에 든 회차가 빠졌거나 ⑤를 잘못 옮겼다.
 *   - 직전 회차가 조특법 §71 감면 농지 회차: ⑤·⑦에 감면분이 남아 있으면 막는다(`mixedFarmlandRoundTaxBaseIssue` — 탈락·사망
 *     보정 앞). 감면분이 그 회차 공제보다 작아 거기서 가려지지 않는 전액 기준 ⑤는, 가산 행에 공제가 남으면(가산 행 전액 기준 합 >
 *     직전 ⑤) 그 몫이 ㉯에 얼마인지 나눌 근거가 없어 막는다(자동 안분 금지).
 * §58① ⑭ 뺄셈(직전 회차 ⑦ − 탈락 회차 ⑦ — 대법원 97누13146 · 재산세과-421)의 전제가 깨진 경우도 여기서 막는다
 * (엔진 `dropoutNeedsDirectInput` — 입력 오류 문구 다음에 본다):
 *   - farmland_partial: 직전 회차가 일반 증여 회차인데 탈락 회차에 §71 감면 농지(㉯ < 가액)가 있다 — 계산 미지원.
 *   - round_credit: 겹쳐 쌓이지 않는 합산(재산세과-602 계산)인데 합산 회차의 「그 회차 납부세액공제」가 비었거나 같은 날 행끼리
 *     다르거나 ⑦보다 크다 — 입력을 요구한다.
 *   - earlier_rows: 탈락 회차 ⑤에 든 더 이른 증여가 입력되지 않아 뺄셈과 602 중 어느 쪽인지 가릴 수 없다 — 그 행 입력을 요구한다.
 * 그 밖에 탈락 회차 역산 공제가 그 회차 §53 한도보다 작으면 「그 회차 증여세 과세가액」으로 빠진 증여를 찾는다
 * (`droppedRoundTaxableValueIssue` — 맨 끝).
 * 같은 날 행의 ⑤·⑦·⑫ 정합은 맨 먼저 본다(`giftPriorSameDateIssue`).
 * @param isSubstituteGift §57① 단서(대습 증여) — 할증을 계산하지 않아 ⑫를 읽지 않는다
 */
export function giftDropoutPriorDeductionIssue(
  giftDate: string,
  donor: GiftDonorRelation | "" | undefined,
  priorGifts: readonly PriorGift[] | undefined,
  isSubstituteGift?: boolean,
): string | undefined {
  if (!giftDate || !donor || !priorGifts?.length) return undefined;
  const agg = aggregatePriorGiftsForGift([...priorGifts], giftDate, donor);
  const sameDate = giftPriorSameDateIssue(giftDate, donor, priorGifts, agg, isSubstituteGift);
  if (sameDate) return sameDate;
  if (agg.undecidedRoundDates) {
    const date = agg.undecidedRoundDates[0];
    const problem = roundTaxableValueProblem(priorGifts, date, giftDate, donor);
    return problem === "below_own" || problem === "base_includes_earlier"
      ? roundTaxableValueConflictIssue(date, problem)
      : roundThresholdValueIssue(date, date === agg.roundThresholdValueDate);
  }
  if (agg.separateRoundCreditMissing) return separateRoundCreditIssue(agg.separateRoundCreditDates ?? []);
  const mixedFarmland = mixedFarmlandRoundTaxBaseIssue(agg, priorGifts, giftDate, donor);
  if (mixedFarmland) return mixedFarmland;
  if (agg.dropoutPriorRoundDeduction === undefined) return undefined;
  const latest = agg.matchedPriorGifts[0];
  let deduction = agg.dropoutPriorRoundDeduction;
  const latestFarmland = agg.matchedPriorGifts.filter(
    (g) => g.giftDate === latest?.giftDate && g.farmlandReductionApplied && g.farmlandTaxablePortion != null,
  );
  const exemptPortion = latestFarmland.reduce((s, g) => s + g.giftAmount - g.farmlandTaxablePortion!, 0);
  // ⑤가 농지 전액 기준일 수 있을 때(감면부분 ㉮를 더한 공제가 그 회차 §53 한도 안)만 전액 기준으로 본다 — 한도를 넘으면
  //   ⑤는 감면분을 뺀 값이라 ㉮를 더하면 없는 공제가 생긴다
  const limit = latest ? resolveGiftDeductionRule(latest.giftDate).limits[deriveDonorRelation(donor, false)] : 0;
  if (latestFarmland.length > 0 && deduction + exemptPortion <= limit) {
    // 전액 기준 ⑤ — 공제 역산·가산 행 몫도 감면부분 ㉮를 더해 본다
    deduction += exemptPortion;
    // 가산 행에 남은 공제 = 가산 행 전액 기준 합 − 직전 ⑤. 0 이하면 공제가 탈락 행에서 다 쓰여 엔진 값(가산 가액 합)이 그대로 맞다
    if (deduction >= 0 && agg.totalAmount + exemptPortion > (latest.giftTaxBase ?? 0)) {
      return (
        "가장 최근 사전증여 회차가 조특법 §71 감면 농지 회차(과세부분 ㉯만 합산)이고 그 회차의 증여재산공제가 " +
        "이번 합산기간이 지난 앞 회차에서 다 쓰이지 않고 이번에 합산되는 회차까지 적용됐으면 그 공제를 ㉯에 나눌 수 없어 계산을 지원하지 않습니다. (상속세 및 증여세법 §58② 가산한 증여재산의 과세표준)"
      );
    }
  }
  if (deduction < 0) {
    return (
      "가장 최근 사전증여 회차의 과세표준 ⑤가 그 회차 합산기간 안 사전증여 가액 합계보다 큽니다. " +
      "그 ⑤에 포함된 더 이전 증여(이번 합산기간이 지난 회차 포함)를 사전증여 행으로 모두 입력하거나 ⑤를 고치세요. " +
      "(상속세 및 증여세법 §58② 가산한 증여재산의 과세표준)"
    );
  }
  return (
    dropoutCreditPremiseIssue(agg.dropoutNeedsDirectInput, agg.droppedSubPrior?.giftDate, agg.nestedChainRoundDates) ??
    droppedRoundTaxableValueIssue(giftDate, donor, priorGifts)
  );
}

/**
 * 가장 최근 합산 회차가 앞선 증여를 §47②로 합산했는지 입력 행만으로 정할 수 없을 때(그 회차 합산기간 안 앞 행 가액 합 < 1천만 —
 * 엔진 `roundThresholdValueDate`) 그 회차 「그 회차 증여세 과세가액」을 요구한다. 빠진 더 이른 증여·같은 날 다른 행이 있으면 실제로는
 * 합산했을 수 있어, 추정하지 않고 신고서 값으로 정한다(2026-12-22 반박 검토). 같은 날 행끼리 값이 다르면 같은 값을 요구한다.
 * 값이 비었거나 다른 회차 판정은 엔진(`undecidedRoundDates`) — 만료 회차 대신 쓰는 회차·탈락 회차도 같은 문구로 요구한다.
 */
function roundThresholdValueIssue(roundDate: string, isLatest: boolean): string {
  return (
    `${isLatest ? "가장 최근 회차" : "앞 회차"}(${roundDate})의 합산기간 안에 입력한 앞 증여 합계가 1천만원 미만이라, 그 회차가 앞 증여를 합산했는지(§47② 1천만원 이상) ` +
    "입력한 행만으로는 알 수 없습니다. 그 회차 행에 「그 회차 증여세 과세가액」을 신고서·결정 내역에서 옮겨 입력하세요(앞 회차 가산액 포함 · " +
    `같은 날 행은 같은 값 · 증여자가 대납한 증여세는 뺀 금액). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/** 입력한 「그 회차 증여세 과세가액」이 같은 회차의 다른 값과 맞지 않는다(엔진 `roundTaxableValueProblem`) */
function roundTaxableValueConflictIssue(roundDate: string, problem: "below_own" | "base_includes_earlier"): string {
  return problem === "below_own"
    ? `앞 회차(${roundDate})의 「그 회차 증여세 과세가액」이 그 회차 사전증여 가액 합계보다 작습니다. 과세가액에는 그 회차 증여재산가액(인수한 채무를 뺀 금액)이 ` +
        `모두 들어 있어야 합니다. 신고서·결정 내역의 과세가액을 확인하세요. (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
    : `앞 회차(${roundDate})의 과세표준 ⑤에는 그 앞 증여 가액이 더해져 있는데 「그 회차 증여세 과세가액」에는 빠져 있습니다. 그 회차가 앞 증여를 합산했으면 ` +
        `과세가액도 앞 회차 가산액을 포함한 금액으로, 합산하지 않았으면 ⑤·⑦을 그 회차분만으로 고치세요. (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`;
}

/** 뒤 회차가 §47② 1천만원 미달로 합산하지 않은 앞 회차의 「그 회차 납부세액공제」 요구(엔진 `separateRoundCreditDates`) */
function separateRoundCreditIssue(roundDates: readonly string[]): string {
  return (
    `앞 회차(${roundDates.join(" · ")})는 뒤 회차가 합산하지 않아(앞선 증여 합계 1천만원 미만) 그 세액이 뒤 회차 산출세액에 들어 있지 않습니다. ` +
    "그 회차의 「산출세액 ⑦ − 그 회차 납부세액공제」를 따로 계산합니다(재산세과-602). " +
    "그 회차 행에 「그 회차 납부세액공제」를 신고서·결정 내역에서 옮겨 입력하세요 " +
    `(앞 회차 합산이 없었으면 0 · 같은 날 행은 같은 값 · 산출세액 ⑦ 이하). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/**
 * 탈락 회차 역산 공제가 그 회차 §53 한도보다 작을 때 — 입력하지 않은 더 이른 증여가 의심된다(`droppedRoundTaxableValueCheck`).
 * 「그 회차 증여세 과세가액」이 비면 입력을, 합산 행 가액 합보다 크면 빠진 증여 행 입력을 요구한다.
 */
function droppedRoundTaxableValueIssue(
  giftDate: string,
  donor: GiftDonorRelation,
  priorGifts: readonly PriorGift[],
): string | undefined {
  const check = droppedRoundTaxableValueCheck(giftDate, donor, priorGifts);
  if (!check || check.status === "ok") return undefined;
  const won = (n: number) => n.toLocaleString("ko-KR");
  if (check.status === "needs_value") {
    return (
      `이번 합산기간이 지난 앞 회차(${check.droppedDate})의 과세표준 ⑤로 역산한 증여재산공제 ${won(check.derivedDeduction)}원이 ` +
      `그 회차 공제 한도 ${won(check.limit)}원보다 작습니다. 그 ⑤에 입력하지 않은 더 이른 증여가 들어 있으면 납부세액공제가 달라집니다. ` +
      `그 회차 행에 「그 회차 증여세 과세가액」을 신고서·결정 내역에서 옮겨 입력하세요(같은 날 행은 같은 값). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
    );
  }
  return (
    `앞 회차(${check.droppedDate})의 증여세 과세가액 ${won(check.taxableValue ?? 0)}원이 그 회차 합산기간 안 사전증여 가액 합계 ` +
    `${won(check.rowsSum)}원보다 큽니다. 그 과세가액에 포함된 더 이른 증여를 이번 합산기간 밖이어도 사전증여 행으로 모두 입력하세요 ` +
    "(증여자가 대납한 증여세를 과세가액에 더했다면 그 금액을 뺀 과세가액을 입력하세요). " +
    `(${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/** §58① ⑭ drop-out 뺄셈 전제가 깨진 경우의 문구(`giftDropoutPriorDeductionIssue` 끝 — 입력 오류 문구 다음) */
function dropoutCreditPremiseIssue(
  kind: DropoutNeedsDirectInput | undefined,
  droppedDate: string | undefined,
  roundDates: readonly string[] | undefined,
): string | undefined {
  if (!droppedDate) return undefined;
  if (kind === "round_credit" && roundDates?.length) {
    return (
      `이번 합산기간이 지난 앞 회차(${droppedDate})의 산출세액에 가장 최근 회차가 합산하지 않은 더 이른 증여가 들어 있어, ` +
      "납부세액공제를 각 합산 회차의 「산출세액 ⑦ − 그 회차 납부세액공제」 합계로 계산합니다(재산세과-602). " +
      `합산 회차(${roundDates.join(" · ")}) 행마다 「그 회차 납부세액공제」를 그 회차 신고서·결정 내역에서 옮겨 입력하세요 ` +
      `(앞 회차 합산이 없었으면 0 · 같은 날 행은 같은 값 · 산출세액 ⑦ 이하). (${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
    );
  }
  if (kind === "earlier_rows") {
    return (
      `이번 합산기간이 지난 앞 회차(${droppedDate})의 과세표준 ⑤가 그 회차 합산기간 안 사전증여 가액 합계보다 큽니다. ` +
      "그 ⑤에 포함된 더 이른 증여를 이번 합산기간 밖이어도 사전증여 행으로 모두 입력하거나 ⑤를 고치세요. " +
      "그 증여가 가장 최근 회차에도 합산됐는지에 따라 가장 최근 회차 산출세액에서 뺄 금액이 달라집니다. " +
      `(${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
    );
  }
  if (kind !== "farmland_partial") return undefined;
  return (
    `이번 합산기간이 지난 앞 회차(${droppedDate})에 조특법 §71 감면 농지가 있어, 가장 최근 사전증여 회차의 산출세액에는 ` +
    "그 농지의 과세부분 ㉯만 들어 있습니다. 그 앞 회차 산출세액에서 얼마를 뺄지 정할 수 없어 이 조합은 계산을 지원하지 않습니다. " +
    `(${GIFT.PRIOR_TAX_CREDIT} 납부세액공제)`
  );
}

/**
 * 증여세 §58① 단서(부과제척기간 만료로 부과되지 아니한 회차 — PriorGift.giftTaxTimeBarred) 입력 중 계산할 수 없는 조합의 문구.
 * 엔진 `aggregatePriorGiftsForGift`의 합산 회차(matchedPriorGifts)를 그대로 읽는다(단일 소스). ⑧(2·3단계·동시증여 추가 건)·⑫ 공용.
 *   - 가장 최근 합산 회차가 만료라 대신 쓰는 앞 회차(만료 안 된 가장 최근 회차)의 ⑦에 이번 합산 밖 회차(합산기간이 지난 drop-out·
 *     금번 전 사망 증여자)가 들어 있음: 그 몫을 따로 정할 근거가 없다(자동 안분 금지 — 엔진 `timeBarredSubstituteNeedsMarginal`).
 *     합산 회차가 모두 만료면 공제할 ⑦이 없어(0) 막지 않는다.
 *   - 같은 증여일 합산 행끼리 만료 표시가 다름: 한 신고서·결정에 함께 든 회차라 일부만 만료일 수 없다
 *     (국기법 §26의2④3호 거짓·누락 부분만 15년인 경우는 행을 나눠 표시할 수 없어 계산하지 않는다).
 */
export function giftPriorTimeBarredIssue(
  giftDate: string,
  donor: GiftDonorRelation | "" | undefined,
  priorGifts: readonly PriorGift[] | undefined,
): string | undefined {
  if (!giftDate || !donor || !priorGifts?.some((g) => g.giftTaxTimeBarred === true)) return undefined;
  const agg = aggregatePriorGiftsForGift([...priorGifts], giftDate, donor);
  const matched = agg.matchedPriorGifts;
  const byDate = new Map<string, Set<boolean>>();
  for (const g of matched) {
    const flags = byDate.get(g.giftDate) ?? new Set<boolean>();
    flags.add(g.giftTaxTimeBarred === true);
    byDate.set(g.giftDate, flags);
  }
  const mixedDate = [...byDate.entries()].find(([, flags]) => flags.size > 1)?.[0];
  if (mixedDate) {
    return (
      `같은 증여일(${mixedDate})에 합산되는 사전증여 행끼리 「증여세 부과제척기간 만료」 표시가 다릅니다. ` +
      `같은 날 증여는 한 신고·결정에 함께 들어가므로 모두 같게 표시하세요. (${GIFT.PRIOR_TAX_CREDIT_PROVISO})`
    );
  }
  if (agg.timeBarredSubstituteNeedsMarginal === true) {
    return (
      "가장 최근 사전증여 회차가 증여세 부과제척기간 만료 회차인데, 대신 공제할 그 앞 회차의 합산에 이번 합산기간이 지난 증여나 " +
      "사망한 증여자의 증여가 함께 들어 있어 공제할 앞 회차 산출세액을 정할 수 없습니다. 이 조합은 계산을 지원하지 않습니다. " +
      `(${GIFT.PRIOR_TAX_CREDIT_PROVISO})`
    );
  }
  return undefined;
}


/**
 * 감정평가수수료 옛 한도(상증령 §46의2 → §20의3) — 신청일·감정일이 있어야 정해지는 증여일 구간. ④·⑤·⑧·⑫ 공용.
 * 2004.1.1. 전은 공제 규정이 없고, 경계일 이후 증여는 신청·감정도 모두 경계 이후로 본다(칸을 두지 않는다).
 */
export function giftAppraisalFeeDateNeeds(
  giftDate: string,
  fee: { unlisted: number; tangible: number },
): { applicationDate: boolean; appraisalDate: boolean } {
  const deductible = !!giftDate && !isBeforeAppraisalFeeDeductionEra(giftDate);
  return {
    applicationDate: deductible && giftDate < APPRAISAL_FEE_ERA_DATES.UNLISTED_PER_UNIT_LIMIT_FROM && fee.unlisted > 0,
    appraisalDate: deductible && giftDate < APPRAISAL_FEE_ERA_DATES.TANGIBLE_FROM && fee.tangible > 0,
  };
}

/**
 * ⑧·⑫ — 위 구간에서 비어 있는 첫 날짜 칸, 그리고 증여일보다 앞선 2호 신청일. `field`는 엔진 입력(`appraisalFee`)의 필드명.
 * 2호 신청인은 증여세 납부의무가 있는 자라(상증령 §56의2①) 증여 뒤에만 신청한다 — 선후는 구간 밖 증여일에도 본다
 * (API로 옛 날짜를 실으면 옛 한도가 적용된다). 3호 감정은 증여 전에도 할 수 있어 선후를 보지 않는다.
 */
export function giftAppraisalFeeDateIssue(
  giftDate: string,
  fee: AppraisalFeeInput | undefined,
): { field: "unlistedStockAppraisalApplicationDate" | "tangibleAppraisalDate"; message: string } | null {
  const needs = giftAppraisalFeeDateNeeds(giftDate, {
    unlisted: unlistedAppraisalFeeSum(fee),
    tangible: fee?.tangibleAppraisalFee ?? 0,
  });
  if (needs.applicationDate && !fee?.unlistedStockAppraisalApplicationDate) {
    return { field: "unlistedStockAppraisalApplicationDate", message: "2호 수수료: 평가심의위원회 평가 신청일을 입력하세요." };
  }
  const applied = fee?.unlistedStockAppraisalApplicationDate;
  if (unlistedAppraisalFeeSum(fee) > 0 && applied && applied < giftDate) {
    return {
      field: "unlistedStockAppraisalApplicationDate",
      message: "2호 수수료: 평가심의위원회 평가 신청일이 증여일보다 앞섭니다. 신청일과 증여일을 확인하세요.",
    };
  }
  if (needs.appraisalDate && !fee?.tangibleAppraisalDate) {
    return { field: "tangibleAppraisalDate", message: "3호 수수료: 감정평가를 한 날을 입력하세요." };
  }
  return null;
}
