/**
 * 증여세 부담부증여 양도 경로 — 「받는 사람이 증여자와 같은 세대인가」의 **게이트·조립·검증 정본** (⑤·④·⑧ 공용).
 *
 * 같은 세대원에게 넘기면 §155①·②·④⑤ 1세대1주택 의제가 서지 않는다 — 판정과 근거는 엔진
 * `lib/tax-engine/one-house/donee-household.ts` 한 곳이다. 배우자는 늘 같은 세대라 묻지 않는다.
 */
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";
import { giftBurdenedTempTwoHouseInScope } from "@/lib/calc/gift-burdened-temp-two-house";

/** 화면·검증이 같이 쓰는 질문 문구 */
export const DONEE_SAME_HOUSEHOLD_LABEL = "받는 사람이 증여자와 같은 세대인가요?";
export const DONEE_SAME_HOUSEHOLD_HINT =
  "증여일 현재 기준입니다. 같은 세대원에게 넘기면 일시적 2주택·합가·상속주택 특례(영 §155①·②·④·⑤)를 적용하지 않습니다.";
export const DONEE_SPOUSE_NOTICE =
  "받는 사람이 배우자라 증여자와 같은 세대로 봅니다 — 일시적 2주택·합가·상속주택 특례(영 §155①·②·④·⑤)를 적용하지 않습니다. 세대의 주택이 이 한 채뿐이면 비과세 판정은 달라지지 않습니다.";
export const DONEE_SAME_HOUSEHOLD_REQUIRED =
  "받는 사람이 증여자와 같은 세대인지 선택하세요. 같은 세대원에게 넘기면 1세대1주택 특례(소득세법 시행령 §155①·②·④·⑤)를 적용하지 않습니다.";

/**
 * 이 질문이 뜻을 갖는 구성인가 — 증여자 세대가 1세대이고 그 주택 말고도 주택·권리가 있거나 §155⑳을 선언했다.
 * 주택 여부는 호출부가 확인한다. 세대의 주택이 그 한 채뿐이면 답이 결론을 바꾸지 않는다(서면인터넷방문상담5팀-640).
 */
export function giftDoneeHouseholdMatters(bgt: BurdenedGiftTransferTaxInput): boolean {
  return (
    bgt.isOneHousehold === true &&
    ((bgt.householdHousingCount ?? 1) >= 2 ||
      (bgt.householdRightCount ?? 0) >= 1 ||
      bgt.rentalHousingException?.applyException === true)
  );
}

/** ④ — 배우자면 관계(`donorRelation`)로 엔진이 정하므로 싣지 않는다. 질문이 닫힌 구성의 남은 답도 싣지 않는다. */
export function giftDoneeSameHouseholdPayload(bgt: BurdenedGiftTransferTaxInput, donor: string | undefined): { doneeSameHousehold?: boolean } {
  if (donor === "spouse" || !giftDoneeHouseholdMatters(bgt) || bgt.doneeSameHousehold === undefined) return {};
  return { doneeSameHousehold: bgt.doneeSameHousehold };
}

/** ⑧ — 답이 결론을 바꿀 수 있는 특례 사실이 입력됐는데 답하지 않았다. 특례 사실이 없으면 어느 답이든 같은 세액이라 막지 않는다. */
export function giftDoneeHouseholdError(bgt: BurdenedGiftTransferTaxInput, donor: string | undefined): string | null {
  if (donor === "spouse" || !giftDoneeHouseholdMatters(bgt) || bgt.doneeSameHousehold !== undefined) return null;
  const hasFacts =
    giftBurdenedTempTwoHouseInScope(bgt) ||
    !!bgt.marriageDate ||
    !!bgt.parentalCareMergeDate ||
    bgt.rentalHousingException?.applyException === true;
  return hasFacts ? DONEE_SAME_HOUSEHOLD_REQUIRED : null;
}
