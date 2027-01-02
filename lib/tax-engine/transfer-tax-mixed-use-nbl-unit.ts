/**
 * 겸용주택 «1구의 건물» 경로(「지방세법」 §106②2호, 주거 ≥ 50%) — 상가 토지분의 배율 초과 몫을 비사업용 토지 파트로 옮긴다.
 *
 * ⚠️ `exemptCommercialPartAsHouse`(OH-17)를 재사용하지 않는 이유 — 그 함수는 **비과세 전용**이다: 상가 건물 소득을 0으로 만들고, 잔여 토지 소득을 증축분뿐으로 줄이고,
 * 상가 장특 echo를 비우고, `deemedHouseBy154_3Main: true`를 세운다. 비과세가 성립하지 않는 경로에 쓰면 상가 건물·잔여 토지 과세분이 사라진다.
 * 여기서는 옮긴 몫만 빼고 **잔여 토지의 상가 장특을 다시 계산**하며 그 플래그를 세우지 않는다.
 */
import { MIXED_USE } from "./legal-codes/transfer";
import { buildCommercialPart } from "./transfer-tax-mixed-use-helpers";
import type { CommercialGainSplit } from "./transfer-tax-mixed-use-commercial";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { MIXED_UNIT_GU_EXTENSION_DETAIL } from "./mixed-use-building-unit-required";
import type { MixedUseAssetInput, MixedUseCommercialPart } from "./types/transfer-mixed-use.types";

/**
 * 증축 면적 한도(`mixedUseExtensionAddedLandArea`)는 단서·OH-17 두 기준만 안다 — 1구 기준과 섞으면 한 자산 안에서 배율 한도가 둘이 된다(계획서 V-9).
 * 이 조합은 계산하지 않고 막는다(⑧이 같은 사유로 먼저 막는 것은 PR-B).
 */
export function assertUnitGuWithoutExtension(asset: Pick<MixedUseAssetInput, "houseExtension">): void {
  if (asset.houseExtension) {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, `겸용주택: ${MIXED_UNIT_GU_EXTENSION_DETAIL}`);
  }
}

/**
 * 상가 토지분 양도차익 × 배율 초과 비율을 비사업용 토지로 옮긴다(원 미만 절사 — OH-17 `exemptCommercialPartAsHouse`와 같은 규약, 토지 차손이면 초과 몫도 차손).
 *
 * 돌려주는 part의 `transferGain`·`landIncomeAmount`·`incomeAmount`·장특은 **옮기고 남은 값**이다 — 어댑터가 `commercialPart.transferGain + nonBusinessLandPart.transferGain`으로 과세대상 차익을
 * 만들어도 이중 계상되지 않는다. `landTransferGain`·가액·취득가 echo는 옮기기 전 총액(산식 표시용)이고 옮긴 몫은 `nblCarvedLandGain`이다.
 */
export function carveCommercialLandForUnit(
  gainSplit: CommercialGainSplit,
  nonBizRatio: number,
  transferDate: Date,
  isUnregistered = false,
): { part: MixedUseCommercialPart; carvedGain: number } {
  const carvedGain = Math.floor(gainSplit.landGain * nonBizRatio);
  const remainder = buildCommercialPart(
    { ...gainSplit, landGain: gainSplit.landGain - carvedGain, totalGain: gainSplit.totalGain - carvedGain },
    transferDate,
    isUnregistered,
  );
  return {
    carvedGain,
    part: { ...remainder, landTransferGain: gainSplit.landGain, nblCarvedLandGain: carvedGain },
  };
}

/** 1구 경로 고지 — 정확히 50%에서 비과세 판정(영 §154③ «적거나 같으면 주택 외 부분은 주택이 아님»)과 경계가 다르다는 사실도 함께 적는다. */
export function mixedUnitGuWholeBuildingNotice(
  multiplier: number,
  residentialFloorArea: number,
  nonResidentialFloorArea: number,
  /** 다주택 중과(§104⑦)가 이 양도에 켜져 있는가 — 켜져 있을 때만 «중과 범위» 한 줄을 더한다(계획서 §5-4 G-4 · Q-M4). */
  multiHouseSurchargeApplied = false,
): string {
  const boundary =
    residentialFloorArea === nonResidentialFloorArea
      ? " 주거용 면적이 정확히 50%라서 1세대1주택 비과세 판정(「소득세법 시행령」 §154③)은 주택 외 부분을 주택으로 보지 않지만, 비사업용 토지 판정은 이 경계에서 건물 전체를 주택으로 봅니다."
      : "";
  return (
    `1구의 건물이고 주거용 면적(${residentialFloorArea}㎡)이 전체의 100분의 50 이상이라 「${MIXED_USE.HOUSE_RANGE_106_2_GU}」에 따라 건물 전체를 주택으로 보고, ` +
    `상가 부수토지까지 주택 부속토지로 보아 건물 전체 정착면적 × ${multiplier}배를 넘는 부분을 비사업용 토지로 계산했습니다(「소득세법」 제104조의3 제1항 제5호).` +
    boundary +
    " 1구에 해당하는지(점유의 독립성)는 입력하신 구분을 따랐습니다." +
    (multiHouseSurchargeApplied
      ? " 다주택 중과(「소득세법」 제104조 제7항)는 주택 부분(주거용 연면적 몫)에만 적용하고, 상가 부수토지 중 기준면적 이내 부분은 중과 없이 계산했습니다. 1구로 보는 건물의 상가 부분이 중과의 «주택»에도 포함되는지는 법문이 정하지 않고 직접 해석례도 확인하지 못했습니다(확인 필요)."
      : "")
  );
}
