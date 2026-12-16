/**
 * 조특법 §30의5①·§30의6① 특례 증여자 요건 — 사전증여 특례 행의 관계 차단 (⑧·⑫ 단일 소스 · RO2612 별건 2 결정 가)
 *
 * 「60세 이상의 부모(증여 당시 아버지나 어머니가 사망한 경우에는 그 사망한 아버지나 어머니의 부모를 포함한다 …)로부터」
 * (현행 §30의5① 괄호 — 2024.1.1. 전 §30의6①은 자체 괄호, 뜻은 신설부터 같다 · legal-codes TAX_CREDIT.*_DONOR 주석).
 * 사전증여 특례 행은 과거에 과세특례를 받은 사실을 기록하는 행이라, 관계상 특례가 될 수 없는 행은 값을 바꾸지 않고 막는다
 * (특례로 두면 기간과 무관하게 가산되고 §30의5⑩ 전액 공제를 받는다 — 입력과 법이 어긋난다).
 *
 * 관점이 모드마다 반대라 공용 `priorGiftSchema`에 넣지 않는다(prior-gift-marriage-birth-rule.ts 「관점 주의」):
 *   - 상속세 행 — 증여자는 언제나 피상속인. 수증자(doneeId로 찾은 상속인)가 피상속인의 자녀·자녀를 대신한 대습상속인
 *     (substituteRole "descendant" + substituteForRelation "child")·세대생략 수유자(isGenerationSkipBeneficiary)여야 한다.
 *     doneeRelation은 자녀와 손자녀를 모두 lineal_descendant로 도출해 둘을 가르지 못한다. 이력에서 온 donor(수증자 관점)도 쓰지 않는다.
 *     ⑧ `validateInheritanceTaxInput`(heirs를 받는 루프) · ⑫ `refineInheritanceRequiredInputs`(상속세 입력 스키마 수준).
 *   - 증여세 행 — 행의 증여자(donor, 수증자 관점)가 부·모·조부모여야 한다. 조부모 행은 과세 기록이라 부·모 사망을 다시
 *     묻지 않는다(연령과 같은 원칙). ⑧ `priorGiftRowsError` · ⑫ `refineGiftRequiredInputs`(증여세 입력 스키마 수준).
 * 수증자·증여자 미선택 행은 이 규칙 밖이다(다른 검사가 다룬다).
 */
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

type SpecialKind = "startup" | "family_business";

const isSpecial = (t: string | undefined): t is SpecialKind => t === "startup" || t === "family_business";

/** 차단 문구 — 상속세·증여세 사전증여 특례 행 공용 */
export const PRIOR_SPECIAL_RELATION_MESSAGE =
  "창업자금·가업승계 증여세 과세특례는 60세 이상의 부모(증여 당시 사망한 아버지나 어머니의 부모 포함)로부터 받은 증여에만 " +
  `적용됩니다(${TAX_CREDIT.STARTUP_FUND_DONOR}·${TAX_CREDIT.FAMILY_BUSINESS_DONOR}). 이 행은 일반 증여로 입력하세요.`;

/** ⑤ 손자녀(대습상속인·세대생략 수유자) 특례 행 안내 — 막지 않는다 */
export const PRIOR_SPECIAL_GRANDCHILD_NOTE =
  "손자녀가 피상속인에게서 받은 증여는 증여 당시 손자녀의 아버지나 어머니(피상속인의 자녀)가 사망한 경우에만 " +
  `창업자금·가업승계 특례 대상입니다(${TAX_CREDIT.STARTUP_FUND_DONOR}·${TAX_CREDIT.FAMILY_BUSINESS_DONOR}). ` +
  "그 요건으로 과세특례를 받은 증여만 특례로 입력하세요.";

type DoneeHeir = Pick<Heir, "id" | "relation" | "substituteRole" | "substituteForRelation" | "isGenerationSkipBeneficiary">;

interface InheritanceSpecialRow {
  specialTreatmentType?: SpecialKind;
  doneeId?: string;
}

/** 특례 행의 수증자 — 피상속인의 자녀 / 손자녀(대습·세대생략) / 그 밖. 특례 행이 아니거나 수증자를 못 찾으면 null */
function specialDoneeKind(
  gift: InheritanceSpecialRow,
  heirs: readonly DoneeHeir[],
): "child" | "grandchild" | "other" | null {
  if (!isSpecial(gift.specialTreatmentType) || !gift.doneeId) return null;
  // 없는 id는 validateHeirReferences가 따로 막는다
  const heir = heirs.find((h) => h.id === gift.doneeId);
  if (!heir) return null;
  if (heir.relation === "child") return "child";
  if (heir.substituteRole === "descendant" && heir.substituteForRelation === "child") return "grandchild";
  if (heir.isGenerationSkipBeneficiary === true) return "grandchild";
  return "other";
}

/** 상속세 사전증여 1회차 — 수증자가 특례 증여자 요건상 대상이 될 수 없으면 차단 문구 */
export function inheritancePriorSpecialDoneeIssue(
  gift: InheritanceSpecialRow,
  heirs: readonly DoneeHeir[],
): string | null {
  return specialDoneeKind(gift, heirs) === "other" ? PRIOR_SPECIAL_RELATION_MESSAGE : null;
}

/** ⑤ 상속세 사전증여 특례 행 — 손자녀 수증자면 안내 문구 */
export function inheritancePriorSpecialGrandchildNotice(
  gift: InheritanceSpecialRow,
  heirs: readonly DoneeHeir[],
): string | null {
  return specialDoneeKind(gift, heirs) === "grandchild" ? PRIOR_SPECIAL_GRANDCHILD_NOTE : null;
}

/** 상속세 사전증여 목록(⑧) — 첫 위반 회차를 「사전증여 N: …」으로. ⑫는 회차 경로마다 같은 문구 */
export function inheritancePriorGiftsSpecialDoneeError(
  gifts: readonly InheritanceSpecialRow[],
  heirs: readonly DoneeHeir[],
): string | null {
  for (let i = 0; i < gifts.length; i++) {
    const m = inheritancePriorSpecialDoneeIssue(gifts[i], heirs);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}

/** 증여세 사전증여 1회차 — 행의 증여자가 부·모·조부모가 아닌 특례 행이면 차단 문구(증여자 미선택은 다른 검사) */
export function giftPriorSpecialDonorIssue(gift: {
  specialTreatmentType?: SpecialKind;
  donor?: GiftDonorRelation;
}): string | null {
  if (!isSpecial(gift.specialTreatmentType) || !gift.donor) return null;
  return gift.donor === "father" || gift.donor === "mother" || gift.donor === "grandparent"
    ? null
    : PRIOR_SPECIAL_RELATION_MESSAGE;
}
