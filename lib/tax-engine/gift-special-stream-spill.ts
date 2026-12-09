/**
 * 조특법 특례 스트림에서 일반 스트림으로 새는 재산이 있는가 — 가산세·분납 서식별 산정의 병존 판정용
 *
 * 특례(§30의5 창업자금 · §30의6 가업승계) 자산은 입력의 귀속 표시만으로는 스트림 하나로 정해지지 않는다.
 * 2-스트림 엔진(`gift-tax-two-stream.ts`)은 다음을 일반 스트림 과세가액에 넣는다 — 그래서 일반분(별지 제10호)이
 * 생기면 신고서가 둘이다.
 *   ① 가업자산상당액 외 사업무관자산 비율분(§30의5⑬ → §30의6⑤ 준용, 조특령 §27의6⑩)
 *   ② §30의5①·§30의6① 한도 초과 신규 증여분
 *   ③ 특례 미적격(증여자 요건·연령 요건 미충족·미입력 §30의5①·§30의6①, 중복 적용 배제 §30의5⑭·§30의6⑦, 창업자금 투자
 *      미완료, 가업 영위 10년 미만)이면
 *      특례 자산 평가액 전부 → 특례 스트림 없음 — 증여자·연령 판정도 calcSpecialTreatmentStream 안에서 하므로 여기서 같이 받는다
 *
 * ⑧(`gift-tax-form-validate.ts`)·⑩(`gift-tax-input-refine.ts`)·엔진이 같은 판정을 쓰도록 엔진이 쓰는 함수
 * (평가·가업자산상당액·한도 계산)를 그대로 불러 같은 순서로 계산한다 — 평가액을 입력에서 추정하지 않는다.
 * 직접 호출 방어: 평가가 throw하면 엔진도 같은 입력으로 throw하므로 false(엔진 오류가 먼저 나온다).
 *
 * Pure Engine: DB 호출 없음.
 */
import { evaluateAllEstateItems } from "./property-valuation";
import { applyFamilyBusinessAssetEquivalent } from "./gift-family-business-asset-equivalent";
import { calcSpecialTreatmentStream, filterSpecialPriors, partitionGiftItems } from "./gift-special-stream";
import type { EstateItem, GiftTaxCreditInput } from "./types/inheritance-gift.types";
import type { PriorGift } from "./types/inheritance-prior-gift.types";
import type { SpecialTreatmentDonorFacts } from "./gift-special-donor-gate";
import type { SpecialExclusionPrior } from "./gift-special-exclusion-gate";

/**
 * 특례 자산이 있는 계산에서 일반 스트림 과세가액이 0보다 큰가 — 엔진의 `effectiveOrdinaryGrossValue > 0`과
 * 같은 식(합산배제 자산은 제외하고 평가한다). 특례 미선택·특례 자산 없음·특례 미적격이면 false가 아니라
 * 「특례 스트림이 없다」이므로 호출부가 따로 다룬다 — 이 함수는 **특례 스트림이 있는 경우**의 일반분 존재만 답한다.
 *
 * @returns `special`: 특례 스트림이 실제로 생기는가(적격 + 특례 자산 있음), `ordinary`: 일반 스트림이 생기는가
 */
export function resolveSpecialAndOrdinaryStreams(input: {
  giftDate: string;
  giftItems: ReadonlyArray<EstateItem>;
  priorGiftsWithin10Years?: ReadonlyArray<PriorGift>;
  creditInput: GiftTaxCreditInput;
  /** §30의5①·§30의6① 증여자 요건 — 엔진(gift-tax-two-stream.ts)과 같은 사실 */
  donor: SpecialTreatmentDonorFacts;
  /** §30의5⑭·§30의6⑦ 중복 적용 배제 판정용 사전증여 — 단건은 그 건 목록, 동시증여는 모든 건의 특례 행 합집합(엔진과 같은 값) */
  specialExclusionPriors: ReadonlyArray<SpecialExclusionPrior>;
}): { special: boolean; ordinary: boolean } | null {
  const specialTreatment = input.creditInput.specialTreatment;
  if (!specialTreatment) return null;
  try {
    const twoStreamItems = input.giftItems.filter((i) => !i.isAggregationExcludedGift);
    const partition = partitionGiftItems(twoStreamItems);
    const valuations = evaluateAllEstateItems(twoStreamItems, input.giftDate);
    const valueOf = new Map<EstateItem, number>();
    twoStreamItems.forEach((item, idx) => valueOf.set(item, valuations[idx]?.valuatedAmount ?? 0));
    const grossOf = (items: EstateItem[]) => items.reduce((s, item) => s + (valueOf.get(item) ?? 0), 0);

    const specialGross = grossOf(partition.specialItems);
    const fbEquivalent =
      specialTreatment === "family_business"
        ? applyFamilyBusinessAssetEquivalent(partition.specialItems, (item) => valueOf.get(item) ?? 0, input.giftDate)
        : null;
    const specialValue = fbEquivalent ? fbEquivalent.specialValue : specialGross;
    const specialDebt = Math.max(
      0,
      partition.specialItems.reduce((s, item) => s + (item.assumedDebtForGift ?? 0), 0),
    );
    const stream = calcSpecialTreatmentStream(
      Math.max(0, specialValue - specialDebt),
      filterSpecialPriors([...(input.priorGiftsWithin10Years ?? [])], specialTreatment),
      input.creditInput,
      input.giftDate,
      input.donor,
      input.specialExclusionPriors,
    );
    const ordinaryGross = stream.isEligible
      ? grossOf(partition.ordinaryItems) + stream.excessToOrdinary + (fbEquivalent ? fbEquivalent.nonBusinessPortion : 0)
      : grossOf(partition.ordinaryItems) + specialGross;
    return {
      special: stream.isEligible && partition.specialItems.length > 0,
      ordinary: ordinaryGross > 0,
    };
  } catch {
    return null;
  }
}
