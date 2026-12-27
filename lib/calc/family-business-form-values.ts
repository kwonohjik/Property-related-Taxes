/** 입력 화면에서 보는 가업상속 재산가액 — 엔진과 같은 함수로 구한다(미리보기·연부연납 자동값). */
import {
  familyBusinessAssetShares,
  familyBusinessValuesFor,
  resolveFamilyBusinessHeirIds,
  type FamilyBusinessValues,
} from "@/lib/tax-engine/deductions/family-business-value";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessAssetShare } from "@/lib/tax-engine/types/inheritance-family-business.types";

export interface FamilyBusinessFormValues extends FamilyBusinessValues {
  heirIds: string[];
  shares: FamilyBusinessAssetShare[];
}

/** 가업상속인이 정해지지 않았으면 null */
export function familyBusinessFormValues(args: {
  fb: FamilyBusinessInheritanceInput | undefined;
  estateItems: EstateItem[];
  heirs: Heir[];
  deathDate: string | undefined;
  manualMain?: number;
}): FamilyBusinessFormValues | null {
  const heirIds = resolveFamilyBusinessHeirIds(args.heirs, args.fb, args.deathDate);
  if (heirIds.length === 0) return null;
  const shares = familyBusinessAssetShares(args.estateItems.map(resolveActiveUnlistedValuation), args.heirs, args.deathDate);
  return {
    heirIds,
    shares,
    ...familyBusinessValuesFor({ fb: args.fb ?? {}, shares, heirIds, ids: heirIds, manualMain: args.manualMain }),
  };
}
