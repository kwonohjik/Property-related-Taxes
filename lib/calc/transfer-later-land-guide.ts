/**
 * ⑤ Step4 거주 안내 — 이 거주 칸의 자산(또는 그 주택에 딸려 함께 양도하는 부수토지 카드)에 「토지분은 토지 보유 중 거주 2년」이 걸릴 수 있는가.
 * 토지 선후·조정대상지역은 ④와 같은 술어·leaf를 쓰고, 2017.8.3 전 취득 토지는 거주요건이 없다. 주택의 면제 사유는 보지 않는다(문구가 조건으로 밝힌다).
 * 동일세대 증여·상속에 「예」로 답한 토지는 엔진의 같은 판정(거주 0)으로 다시 본다 — 요건이 거둬지면 안내하지 않는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { evaluateLaterLandResidence, type LandSameHousehold } from "@/lib/tax-engine/later-land-residence";
import { ONE_HOUSE_RESIDENCE } from "@/lib/tax-engine/legal-codes/transfer";
import { appurtenantCardAfterPrimaryHouse } from "./transfer-land-holding-residence-scope";
import { landHoldingResidenceApplies } from "./transfer-land-holding-residence-scope";
import { mixedLandHoldingResidenceApplies } from "./transfer-land-holding-residence-scope";
import { landHouseholdPayload } from "./transfer-later-land-household";
import { landRegulatedAtAcquisitionPayload, type LandLocation } from "./transfer-later-land-regulated";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";

export interface LaterLandResidenceGuide {
  /** 다시 판정해도 요건이 남는 토지 — 거주를 증여자·피상속인 취득일부터 센다 */
  rejudgedFrom?: LandSameHousehold["cause"];
}

export function laterLandResidenceGuide(
  residenceAsset: AssetForm,
  form: Pick<TransferFormData, "assets" | "assetSplitMode" | "regionCode" | "transferDate" | "isOneHousehold">,
): LaterLandResidenceGuide | null {
  const isFirst = form.assets[0]?.assetId === residenceAsset.assetId;
  const fallbackCode = isFirst ? form.regionCode : undefined;

  const judge = (asset: AssetForm, landDate: string | undefined, houseDate: string | undefined, location: LandLocation): LaterLandResidenceGuide | null => {
    if (!landDate || !houseDate || landDate < ONE_HOUSE_RESIDENCE.prePolicyDate) return null;
    if (landRegulatedAtAcquisitionPayload(location, { landDate, houseDate }, fallbackCode).landWasRegulatedAtAcquisition !== true) return null;
    const household = landHouseholdPayload(asset, form, undefined).landSameHousehold;
    if (!household) return {};
    const result = evaluateLaterLandResidence({
      landAcquisitionDate: new Date(landDate),
      houseAcquisitionDate: new Date(houseDate),
      houseJudgmentDate: new Date(houseDate),
      transferDate: new Date(form.transferDate || landDate),
      landWasRegulatedAtAcquisition: true,
      residencePeriodMonths: 0,
      waived: false,
      sameHousehold: { ...household, basisDate: new Date(household.basisDate), residenceMonths: 0 },
    });
    return result.status === "unmet" ? { rejudgedFrom: result.rejudgedFrom } : null;
  };

  if (landHoldingResidenceApplies(residenceAsset) || mixedLandHoldingResidenceApplies(residenceAsset)) {
    const own = judge(residenceAsset, residenceAsset.landAcquisitionDate, primaryAcquisitionDateOf(residenceAsset), residenceAsset);
    if (own) return own;
  }
  if (!isFirst) return null;
  const location = residenceAsset.regionCode || residenceAsset.addressRoad || residenceAsset.addressJibun ? residenceAsset : undefined;
  for (const card of form.assets.slice(1)) {
    if (!appurtenantCardAfterPrimaryHouse(card, residenceAsset)) continue;
    const found = judge(card, primaryAcquisitionDateOf(card), primaryAcquisitionDateOf(residenceAsset), location ?? card);
    if (found) return found;
  }
  return null;
}
