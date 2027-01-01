/**
 * 다필지 자산 검증(⑧) — `transfer-tax-validate-acquisition.ts`에서 분리(2026-12-23, 750줄 위험구간 · 기회주의적 분리).
 *
 * 필지 방식은 실효 방식(`parcelEffectiveMethod`)을 읽는다 — 상속·증여 다필지는 늘 실가(평가액)이고 ④·⑤·⑥이 같은 값을 쓴다
 * (계획서 docs/00-pm/multi-parcel-inherit-estimated-method.plan.md Q-1 a).
 */
import { parseAmount } from "@/lib/calc/number-parse";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { fieldError } from "./transfer-tax-validate-field";
import { validateExprValuationParcel } from "./transfer-tax-validate-expropriation";
import { multiParcelIgnoresAssetSec163_9 } from "./multi-parcel-sec163-9";
import { parcelSec163_9Proviso1Applies } from "./multi-parcel-sec163-9";
import { parcelEffectiveMethod } from "./multi-parcel-sec163-9";
import { parcelBeforeDeemedDate } from "./transfer-tax-api-parcels";
import { LAND_PRE_DEEMED_STD_AT_TRANSFER_REQUIRED_MESSAGE } from "@/lib/tax-engine/transfer-split-part-cause";

/**
 * 여러 필지를 켜기 전에 「증가분 자동 추가」로 만든 자산이 남았는가 — 필지 쪽에도 늘어난 면적을 넣으면 증가분이 두 번 계산된다.
 * 원본 자산과의 연결 필드가 없어, 원본이 될 「증환지」 자산(여러 필지 아님)이 하나라도 있으면 정상 묶음으로 보고 막지 않는다.
 */
export function isLeftoverReplotIncrement(a: AssetForm, assets: AssetForm[]): boolean {
  if (!a.isReplotIncrement) return false;
  return assets.some((o) => o.parcelMode === true && o.assetKind === "land") && !assets.some((o) => !o.parcelMode && o.areaScenario === "increase");
}

export const LEFTOVER_REPLOT_INCREMENT_MESSAGE =
  "여러 필지를 켠 토지가 있는데 「증가분 자동 추가」로 만든 자산이 남아 있습니다. 늘어난 면적은 필지 목록에 입력하고 이 자산은 삭제하세요. 함께 두면 증가분이 두 번 계산될 수 있습니다.";

/** 다필지 자산 검증 — 첫 자산·함께 양도 자산 공용. `prefix`는 둘째 이후 자산의 「자산 N: 」(첫 자산은 빈 문자열). */
export function validateParcelMode(primary: AssetForm, formTransferDate?: string, prefix = ""): string | null {
  const parcels = primary.parcels ?? [];
  if (parcels.length === 0) return fieldError("parcels", `${prefix}필지를 최소 1개 추가하세요.`);
  for (let i = 0; i < parcels.length; i++) {
    const p = parcels[i];
    const label = `${prefix}필지 ${i + 1}`;
    const scenario = p.areaScenario ?? "partial";

    if (!p.useDayAfterReplotting && !p.acquisitionDate)
      return fieldError(`parcels.${i}.acquisitionDate`, `${label}: 취득일을 선택하세요.`);
    if (p.useDayAfterReplotting && !p.replottingConfirmDate)
      return fieldError(`parcels.${i}.replottingConfirmDate`, `${label}: 환지처분 공고일을 선택하세요.`);

    if (scenario === "reduction" && p.useDayAfterReplotting)
      return fieldError(
        `parcels.${i}.replottingConfirmDate`,
        `${label}: 감환지 후 남은 토지의 취득일은 환지 전 토지의 취득일입니다(「소득세법 시행령」 제162조제1항제9호). 「환지처분으로 늘어난 면적」을 끄고 환지 전 취득일을 입력하세요.`,
      );

    if (scenario === "reduction") {
      if (!p.entitlementArea || parseFloat(p.entitlementArea) <= 0)
        return fieldError(`parcels.${i}.entitlementArea`, `${label}: 권리면적을 입력하세요.`);
      if (!p.allocatedArea || parseFloat(p.allocatedArea) <= 0)
        return fieldError(`parcels.${i}.allocatedArea`, `${label}: 교부면적을 입력하세요.`);
      if (!p.priorLandArea || parseFloat(p.priorLandArea) <= 0)
        return fieldError(`parcels.${i}.priorLandArea`, `${label}: 종전토지면적을 입력하세요.`);
      if (parseFloat(p.entitlementArea) <= parseFloat(p.allocatedArea))
        return fieldError(`parcels.${i}.entitlementArea`, `${label}: 감환지는 권리면적이 교부면적보다 커야 합니다.`);
    } else {
      if (!p.transferArea || parseFloat(p.transferArea) <= 0)
        return fieldError(`parcels.${i}.transferArea`, `${label}: 양도면적을 입력하세요.`);
      if (scenario === "partial") {
        if (!p.acquisitionArea || parseFloat(p.acquisitionArea) <= 0)
          return fieldError(`parcels.${i}.acquisitionArea`, `${label}: 총 취득면적을 입력하세요.`);
        if (parseFloat(p.acquisitionArea) < parseFloat(p.transferArea))
          return fieldError(`parcels.${i}.acquisitionArea`, `${label}: 취득면적은 양도면적 이상이어야 합니다.`);
      }
    }

    // 상속·증여 다필지는 늘 실가(평가액) — ④·⑤·⑥과 같은 실효 방식(계획서 multi-parcel-inherit-estimated-method Q-1 a).
    if (parcelEffectiveMethod(primary, p) === "estimated") {
      if (!p.standardPricePerSqmAtAcq || parseFloat(p.standardPricePerSqmAtAcq) <= 0)
        return fieldError(`parcels.${i}.standardPricePerSqmAtAcq`, `${label}: 취득시 ㎡당 기준시가를 입력하세요.`);
      if (!p.standardPricePerSqmAtTransfer || parseFloat(p.standardPricePerSqmAtTransfer) <= 0)
        return fieldError(`parcels.${i}.standardPricePerSqmAtTransfer`, `${label}: 양도시 ㎡당 기준시가를 입력하세요.`);
      // 공익수용 §164⑨ 1호 필지별 min[] 특례 — 보상 2필드 필수 (별도 모듈)
      const parcelExprError = validateExprValuationParcel(primary, p, label, formTransferDate);
      if (parcelExprError) return parcelExprError;
    } else {
      if (!p.acquisitionPrice || parseAmount(p.acquisitionPrice) <= 0)
        return fieldError(
          `parcels.${i}.acquisitionPrice`,
          multiParcelIgnoresAssetSec163_9(primary)
            ? `${label}: ${primary.acquisitionCause === "gift" ? "증여일" : "상속개시일"} 현재 평가액을 입력하세요 — 상속·증여받은 토지는 평가액이 취득가액입니다(소득세법 시행령 §163⑨).`
            : `${label}: 취득가액을 입력하세요.`,
        );
      // §163⑨ 단서 1호 · 의제취득일 전 필지 — §164④ 가액을 넣었으면 ③ 환산 분모가 있어야 3자 max가 된다(단건·분리 파트와 같은 요구).
      if (parcelSec163_9Proviso1Applies(primary, p) && parcelBeforeDeemedDate(p) && parseAmount(p.inheritedSec164Value ?? "") > 0
        && !(parseFloat(p.standardPricePerSqmAtTransfer) > 0))
        return fieldError(`parcels.${i}.standardPricePerSqmAtTransfer`, `${label}: ${LAND_PRE_DEEMED_STD_AT_TRANSFER_REQUIRED_MESSAGE}`);
    }
  }
  return null;
}
