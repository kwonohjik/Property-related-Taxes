/**
 * 증여세 — 엔진이 읽는데 비우면 조용히 다른 세액이 되는 입력의 **공용 게이트** (⑧·⑫ 단일 소스).
 *
 * ⑧ `components/calc/gift-tax-form-validate.ts`와 ⑫ `lib/validators/inheritance-gift-required-refines.ts`가
 * 같은 술어를 부른다. 조건을 두 곳에 따로 적으면 한쪽만 바뀌어 「UI 통과 ↔ API 400」 모순이 생긴다.
 *
 * 2026-09-30 Zod↔엔진 필수 점검 2차(#16·#17·#18 + §4.3 동일인 합산 회차 존재 요구).
 */
import { isSameDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { jointLiabilityStatutorilyExempt } from "@/lib/calc/gift-joint-liability-exempt";
import { nomineeAggregationGate } from "@/lib/tax-engine/gift-nominee-trust-era";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";

/** 사전증여 회차에서 누락을 판정하는 필드 — 반환 순서가 ⑧ 메시지 우선순위다. */
export type PriorRoundRequiredField =
  | "donor"
  | "farmlandReductionAmount"
  | "giftTaxBase"
  | "computedTax"
  | "additionalGenerationSkipSurcharge";

interface PriorRoundLike {
  giftAmount: number;
  donor?: GiftDonorRelation;
  specialTreatmentType?: "startup" | "family_business";
  giftTaxBase?: number;
  computedTax?: number;
  wasGenerationSkip?: boolean;
  additionalGenerationSkipSurcharge?: number;
  farmlandReductionApplied?: boolean;
  farmlandReductionAmount?: number;
}

/**
 * 사전증여(§47② 합산) 회차의 누락 필수 입력.
 *
 * - 증여자 — 없으면 합산 그룹을 정할 수 없어 합산에서 빠진다.
 * - §71 농지 감면 회차의 감면세액 — 없으면 조세특례제한법 §133④ 5년간 1억원 한도 누계가 0으로
 *   읽혀 금번 감면이 커진다.
 *   「감면 적용」 회차의 감면세액은 정의상 0보다 크다(`> 0`).
 * - 동일인 합산 회차(비특례)의 과세표준 ⑤·산출세액 ⑦·(세대생략 회차) 추가 할증세액 ⑫ —
 *   상속세 및 증여세법 §58①·② 납부세액공제·한도와 §57 할증 산식에 쓰인다. **값의 존재만** 요구한다:
 *   공제 범위 안의 회차는 과세표준·산출세액·할증세액이 실제로 0이다.
 */
export function missingPriorRoundInputs(
  p: PriorRoundLike,
  currentDonor: GiftDonorRelation | "" | undefined,
): PriorRoundRequiredField[] {
  if (!(p.giftAmount > 0)) return [];
  if (!p.donor) return ["donor"];
  const missing: PriorRoundRequiredField[] = [];
  if (p.farmlandReductionApplied && !((p.farmlandReductionAmount ?? 0) > 0)) {
    missing.push("farmlandReductionAmount");
  }
  if (currentDonor && isSameDonorGroup(p.donor, currentDonor) && !p.specialTreatmentType) {
    if (p.giftTaxBase == null) missing.push("giftTaxBase");
    if (p.computedTax == null) missing.push("computedTax");
    if (p.wasGenerationSkip && p.additionalGenerationSkipSurcharge == null) {
      missing.push("additionalGenerationSkipSurcharge");
    }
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
 * (예: 금번 부, 사전 조부 — 둘 다 2호 직계존속)가 있는데 「10년 내 기사용 공제」가 공란이면
 * 그 회차 증여재산가액 합(> 0)을 돌려준다. 해당 없으면 0. 「0」 입력은 통과.
 *
 * 공제 한도는 「수증자를 기준으로」 호마다 통산되므로 그 회차 공제는 한도에 들어간다. 엔진은 그 공제액을
 * 모르므로 공란이면 한도 전액을 다시 공제한다(실측: 부 4,500만 + 조부 2,000만 → 1,350,000원 과소).
 * 호 비교는 `deriveDonorRelation`(④와 같은 매핑) — 미성년 여부는 같은 2호이므로 성년으로 맞춰 비교.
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
      (p) => p.giftDate < giftDate && p.donor && deriveDonorRelation(p.donor, false) === pool,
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
    priorGifts: form.priorGifts,
    giftDate: form.giftDate,
    donor: form.donor,
    specialTreatment: includeCreditInputs ? form.specialTreatment || undefined : undefined,
    grossUp: includeCreditInputs && form.donorPaysGiftTax === true && hasJointLiability !== true,
  })?.message;
}
