/**
 * 2028.1.1. 이후 양도 — 계산기 폼에서 거주기간 확인이 필요한 자산(PR-12). ⑤(Step4)·⑧·④가 같은 술어를 쓴다.
 * 술어 본체는 `lib/tax-engine/lthd-residence-declaration.ts`(⑫와 공용).
 */
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { clampResidenceToHousingPeriod } from "@/lib/stores/calc-wizard-asset-residence";
import { isUsageConversionActive } from "@/lib/stores/calc-wizard-asset-usage-conversion";
import { isResidenceDeclarationSubject } from "@/lib/tax-engine/lthd-residence-declaration";
import { primaryEnginePropertyType } from "./transfer-tax-api-helpers";
import { isFullFractionalBundle } from "./transfer-tax-api-asset-basics";
import { effectiveSelfOwns } from "./self-owns-scope";
import { isReceiveOnlyFiling, redevSplitResidenceSupersedesStep4 } from "./redev-field-scope";

/** 청산금 수령 단독 신고는 청산금분 양도일로 계산한다(④ `receiveOnlyTransferDate`와 같은 조건). */
function saleDateOf(form: TransferFormData): string {
  const a = form.assets;
  return (a.every((x) => isReceiveOnlyFiling(x)) && a[0]?.redevSettlementSaleDate) || form.transferDate;
}

/**
 * 거주를 다른 칸이 받는가 — 재개발 완공주택의 분리 입력 · 원조합원 입주권의 종전주택 거주(판정 메뉴에서 넘겨받은 값).
 * 엔진은 그 값만 읽으므로(`resolveRightResidenceMonths`) 거주 칸을 또 띄우거나 「거주한 적 없음」을 요구하지 않는다.
 */
export function residenceAnsweredElsewhere(a: AssetForm): boolean {
  if (redevSplitResidenceSupersedesStep4(a)) return true;
  return primaryEnginePropertyType(a) === "right_to_move_in" && a.redevIsSuccessorMember !== "yes" && !!a.redevPriorHouseResidenceMonths;
}

/** `form.assets[index]`가 거주기간 확인 대상인가 — 지분 분할(축 B)은 첫 카드의 거주를 승계한다. */
export function isResidenceTarget(form: TransferFormData, index: number): boolean {
  const asset = form.assets?.[index];
  if (!asset) return false;
  if (index > 0 && isFullFractionalBundle(form.assets, form.assetSplitMode)) return false;
  const sameProperty = form.assets.length === 1 || isFullFractionalBundle(form.assets, form.assetSplitMode);
  const land = effectiveSelfOwns(asset) === "land_only";
  return isResidenceDeclarationSubject({
    transferDate: saleDateOf(form),
    propertyType: primaryEnginePropertyType(asset),
    // 함께 양도하는 다른 물건은 자산마다 미등기 여부를 답한다.
    isUnregistered: sameProperty || index === 0 ? form.isUnregistered : asset.isUnregistered,
    isSuccessorRight: asset.redevIsSuccessorMember === "yes",
    selfOwns: land ? "land_only" : undefined,
    buildingOwnerSameHousehold: asset.buildingOwnerSameHousehold,
    originalAssetType: asset.redevOriginalAssetType || "housing",
  });
}

/** 확인 대상 자산의 위치 */
export function residenceTargetIndexes(form: TransferFormData): number[] {
  return (form.assets ?? []).map((_, i) => i).filter((i) => isResidenceTarget(form, i));
}

/** 그 카드의 산입 거주 개월 — ④와 같은 leaf */
export function residenceMonthsOfCard(form: TransferFormData, index: number): number {
  const a = form.assets[index];
  return clampResidenceToHousingPeriod(
    a,
    form.transferDate,
    index === 0 ? form.residencePeriodMonths : "",
    isUsageConversionActive(a) ? a.residentialUseStartDate : undefined,
  ).months;
}

/** 거주를 밝혔는가 — 거주 개월 · 입력한 구간 · 재개발 분리 입력 · 「거주한 적 없음」 */
export function residenceDeclaredOnCard(form: TransferFormData, index: number): boolean {
  const a: AssetForm = form.assets[index];
  return (
    a.noResidenceDeclared === true ||
    residenceMonthsOfCard(form, index) > 0 ||
    (a.residenceInputMode === "interval" && (a.residencePeriods ?? []).some((p) => !!p.moveInDate || !!p.moveOutDate)) ||
    residenceAnsweredElsewhere(a)
  );
}

/** ④ — 거주 0개월로 보내는 대상 카드의 확인값(⑫ 전용 · ⑧을 통과한 카드는 ⑫도 통과한다). */
export function residenceDeclarationPayload(form: TransferFormData, index: number): { noResidenceDeclared?: true } {
  return isResidenceTarget(form, index) && residenceDeclaredOnCard(form, index) && residenceMonthsOfCard(form, index) === 0
    ? { noResidenceDeclared: true }
    : {};
}
