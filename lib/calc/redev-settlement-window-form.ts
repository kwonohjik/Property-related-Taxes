/** SR1225-33 ⑧ — `redev-settlement-window.ts`의 판정에 폼 값을 넣는다(⑫는 `lib/api/transfer-tax-schema-redev-settlement-window.ts`). */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { calcEffectiveIsRegulatedAtTransfer } from "./effective-regulated-at-acquisition";
import { companionRegulatedFlags } from "./effective-regulated-at-acquisition";
import { gracePeriodInScope } from "./grace-period-scope";
import { householdFactsAssetOf } from "./household-facts-asset";
import { housingPlusRightsAtTransfer } from "./household-house-count";
import { parseAmount } from "./number-parse";
import { isRedevSurchargeHoldingBranch } from "./redev-field-scope";
import { landContributedOriginalApt } from "./redev-field-scope";
import { redevSurchargeHoldingStartDate } from "./redev-field-scope";
import { settlementOneHouseAtSaleInScope } from "./redev-field-scope";
import { settlementSeparateApplies } from "./redev-field-scope";
import { redevSettlementWindowIssue } from "./redev-settlement-window";

/** 그 카드의 조정대상지역 여부 — ④가 싣는 값과 같다(주 자산은 폼 판정, 함께 양도 카드는 자기 주소 판정이 있으면 그것). */
export function cardIsRegulatedAtTransfer(form: TransferFormData, asset: AssetForm): boolean {
  const primary = calcEffectiveIsRegulatedAtTransfer(form);
  if (form.assets[0]?.assetId === asset.assetId) return primary;
  return companionRegulatedFlags(asset, form.transferDate).isRegulatedArea ?? primary;
}

/** 폼 카드 하나를 본다. */
export function redevSettlementWindowIssueOfForm(form: TransferFormData, asset: AssetForm): string | null {
  return redevSettlementWindowIssue({
    simultaneous: asset.assetKind === "redevelopment_apt" && settlementOneHouseAtSaleInScope(asset) && parseAmount(asset.redevSettlementAmount) > 0,
    landContributed: landContributedOriginalApt(asset),
    settlementSaleDate: asset.redevSettlementSaleDate,
    transferDate: form.transferDate,
    separate: settlementSeparateApplies(asset, form.transferDate),
    isRegulatedArea: cardIsRegulatedAtTransfer(form, asset),
    housePlusRights: housingPlusRightsAtTransfer(form, asset.assetKind),
    landHoldingStart: isRedevSurchargeHoldingBranch(asset) ? redevSurchargeHoldingStartDate(asset) : undefined,
    gracePeriod: gracePeriodInScope(form) ? form.gracePeriod : undefined,
    regionCode: householdFactsAssetOf(form.assets, form.assetSplitMode)?.regionCode || undefined, // ④가 양도 주택 행에 싣는 코드
  });
}
