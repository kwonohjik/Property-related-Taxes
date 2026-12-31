/**
 * 가업상속인에게 딸린 입력 — 사람이 바뀌면 함께 지운다. 남기면 앞 사람의 취임일·수동 보정이 다른 사람의 요건을 정한다
 * (실측: 「18세 충족(수동)」이 남아 만 11세 상속인이 전액 공제).
 */
import { resolveFamilyBusinessHeirId } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import type { FamilyBusinessInheritanceInput, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

export const CLEARED_HEIR_FIELDS = {
  heirBirthDate: undefined,
  heirEngagementStartDate: undefined,
  heirEngagementPeriod: undefined,
  heirOfficerAppointDate: undefined,
  heirCEOAppointDate: undefined,
  heirIsAdultOverride: undefined,
  heirTwoYearEngagementOverride: undefined,
  heirOfficerByFilingDeadlineOverride: undefined,
  heirCEOWithinTwoYearsOverride: undefined,
  spouseFulfillsRequirements: undefined,
  heirOtherEstateValue: undefined,
  heirDebt: undefined,
} satisfies Partial<FamilyBusinessInheritanceInput>;

/** 가업상속인을 고를 때의 변경분 — 다른 사람으로 바꾸면 앞 사람에게 딸린 값을 지운다. 처음 고르는 것이면 그대로 둔다 */
export function selectFamilyBusinessHeirPatch(
  fb: FamilyBusinessInheritanceInput,
  heirId: string | undefined,
): Partial<FamilyBusinessInheritanceInput> {
  return {
    ...(fb.heirId !== undefined && fb.heirId !== heirId ? CLEARED_HEIR_FIELDS : {}),
    heirId,
    ...(fb.coHeirIds ? { coHeirIds: fb.coHeirIds.filter((id) => id !== heirId) } : {}),
  };
}

/** 상속인을 지우거나 관계를 바꾼 뒤 — 더는 상속인이 아닌 가업상속인과 그 사람에게 딸린 값을 지운다. 상속포기자는 상속인으로 남는다 */
export function pruneFamilyBusinessHeirs(
  fb: FamilyBusinessInheritanceInput | undefined,
  heirs: Heir[],
  prevHeirs?: Heir[],
): FamilyBusinessInheritanceInput | undefined {
  if (!fb) return fb;
  const ids = statutoryHeirIds(heirs);
  // 고르지 않고 1명이라 자동으로 정해졌던 사람도 앞 사람이다
  const before = fb.heirId ?? (prevHeirs ? resolveFamilyBusinessHeirId(prevHeirs, undefined) : undefined);
  const co = fb.coHeirIds?.filter((id) => ids.has(id));
  const gone = before !== undefined && !ids.has(before);
  // 1명이라 자동으로 정해졌던 사람의 값이 있으면, 상속인이 늘어도 고른 것으로 남긴다 — 안 그러면 다음에 고르는 사람이 물려받는다.
  // 값이 없으면 남기지 않는다(고른 적 없는 사람을 고정하지 않고 ⑧이 묻게 한다)
  const hasBound = (Object.keys(CLEARED_HEIR_FIELDS) as (keyof typeof CLEARED_HEIR_FIELDS)[]).some((k) => fb[k] !== undefined);
  if (!gone && hasBound && fb.heirId === undefined && before !== undefined && resolveFamilyBusinessHeirId(heirs, undefined) === undefined)
    return { ...fb, heirId: before };
  if (!gone && co?.length === fb.coHeirIds?.length) return fb;
  return { ...fb, ...(gone ? { ...CLEARED_HEIR_FIELDS, heirId: undefined } : {}), ...(co ? { coHeirIds: co } : {}) };
}
