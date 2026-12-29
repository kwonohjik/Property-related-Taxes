/**
 * ⑧ 양도세 계산기 부담부증여 — 받는 사람의 세대 미선택 검증.
 *
 * 질문은 자산 카드에 있고 세대 사실은 「보유 상황」 단계에 있어, 특례 사실이 입력된 뒤에 답이 없으면 자산 카드로 돌려보낸다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { bgDoneeHouseholdAsked } from "@/lib/calc/transfer-bg-donee-household";
import { deriveCalcTemporaryTwoHouse } from "@/lib/calc/transfer-tax-api-body-blocks";
import { householdFactsFormView } from "@/lib/calc/household-facts-view";
import { calcTemporaryTwoHouseSectionVisible } from "@/lib/calc/temporary-two-house-section-scope";
import { DONEE_SAME_HOUSEHOLD_REQUIRED } from "@/lib/calc/gift-burdened-donee-household";

/** 답이 결론을 바꿀 수 있는 특례 사실이 있는가 — §155①(도출 포함)·④⑤·② · §155⑳. 없으면 어느 답이든 같은 세액이라 묻지 않고 지나간다. */
function declaresDeemingFacts(form: TransferFormData, asset: AssetForm): boolean {
  if (form.isOneHousehold !== true) return false;
  if (asset.rentalHousingException?.applyException === true) return true;
  const view = householdFactsFormView(form);
  return (
    deriveCalcTemporaryTwoHouse(view, view.assets?.[0]) !== undefined ||
    (calcTemporaryTwoHouseSectionVisible(form) && (!!form.marriageDate || !!form.parentalCareMergeDate)) ||
    (form.houses ?? []).some((h) => h.isInherited === true)
  );
}

/** ⑧ — 특례 사실이 있는데 답하지 않았다. */
export function bgDoneeHouseholdError(form: TransferFormData, asset: AssetForm, label: string): string | null {
  if (!bgDoneeHouseholdAsked(asset) || asset.bgDonorRelation === "" || asset.bgDonorRelation === "spouse") return null;
  if (asset.bgDoneeSameHousehold || !declaresDeemingFacts(form, asset)) return null;
  return `${label}: 부담부증여 — ${DONEE_SAME_HOUSEHOLD_REQUIRED}`;
}
