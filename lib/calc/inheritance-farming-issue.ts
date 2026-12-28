/**
 * 영농상속공제 입력 차단 — ⑧ `validateInheritanceTaxInput` · ⑫ refine · 5단계 진행 게이트 · ④ 안내가 함께 쓰는 술어.
 *
 * 2016.2.5. 전 상속은 영농상속재산 전부를 영농 상속인이 받아야 한다(구 상증령 §16①). 누가 영농 상속인인지
 * 모르는데 2명 이상이 받으면 공제 여부를 정할 수 없어 막는다.
 *
 * `farming-asset-eligibility`에 두지 않는 이유: 그 파일은 `inheritance-farming-deduction`이 import해 순환이 된다.
 */
import { farmingRequiresWholeTransfer, farmingWholeTransferCheck } from "@/lib/calc/farming-asset-eligibility";
import { evaluateFarmingForDeduction } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import { resolveEffectiveQualifiedHeirIds } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

export const FARMING_QUALIFICATION_REQUIRED_MESSAGE =
  "2016.2.5. 전 상속 — 영농상속재산을 2명 이상이 받는데 누가 영농에 종사하는 상속인인지 알 수 없습니다. 5단계 「상속공제」의 「영농상속공제 요건 입력」을 켜고 「상속인별 자격 분리 평가」 또는 「자격 충족 상속인 선택」을 입력하세요. 영농 상속인 1명이 전부 받았다면 2단계 자산 카드에 협의분할을 입력하세요. 영농상속공제를 적용하지 않으려면 「영농상속재산가액」에 0을 입력하세요.";

export function farmingQualificationRequiredIssue(
  input: Pick<InheritanceTaxInput, "deathDate" | "decedentType" | "estateItems" | "heirs"> & {
    deductionInput?: Pick<InheritanceTaxInput["deductionInput"], "farming" | "farmingAssetValue">;
  },
): string | null {
  const { deathDate } = input;
  if (input.decedentType === "non_resident" || !farmingRequiresWholeTransfer(deathDate)) return null;
  const { farming, farmingAssetValue } = input.deductionInput ?? {};
  // 공제할 금액이 없거나 요건 탈락으로 이미 0원이면 막을 것이 없다
  if (!farmingAssetValue || farmingAssetValue <= 0) return null;
  if (farming && !evaluateFarmingForDeduction(farming, deathDate).eligible) return null;
  const qualifiedIds = farming ? resolveEffectiveQualifiedHeirIds(farming, deathDate) : undefined;
  const check = farmingWholeTransferCheck(input.estateItems, farming, deathDate, input.heirs, qualifiedIds);
  return check.needsQualification ? FARMING_QUALIFICATION_REQUIRED_MESSAGE : null;
}
