/**
 * 겸용주택 비사업용 토지 «주택 부속토지 범위» 분기 — 비과세 축(영 §154③)과 비사업용 축(「지방세법」 §106②)을 가른다 (계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md` §12).
 *
 * | 경로 | 비과세 한도(§89①3호) | 비사업용 토지(§106②) |
 * |---|---|---|
 * | OH-17 · 1구 · 미선택 | 건물 **전체** 정착면적 × 배율 | 전체 — 한도 초과분 전부 비사업용(종전) |
 * | **OH-17 · 1동** | 건물 **전체**(한도 초과 = 비과세 제외 = 과세) | **주택 토지분 몫만** 주택 기준 비사업용 · 상가 토지분 초과 몫은 **일반 과세**하되 상가 기준면적(§101)도 넘는 몫(작은 쪽 비율 · PR-A3)은 비사업용 |
 * | 비OH-17 · 1구 · 주거 ≥ 50% | (비과세 한도와 무관) | 전체 토지 기준 · 상가 토지분 몫도 비사업용 |
 * | 그 밖 | | 안분(주택 부수토지 × 주택 정착면적) |
 *
 * 주택분(`buildHousingPart`)은 OH-17이면 항상 비과세 한도 비율(`excessResult`)을 쓴다 — 자동 안분이면 §106②1호 안분 비율과 같다.
 * 주택 부수토지·정착면적을 직접 지정해 두 비율이 갈리면 주택분은 비과세 한도 기준으로 두고 고지한다(계획서 Q-8).
 */
import { isNbl2028Era } from "./data/nbl-surcharge-rate-history";
import { calcWholeBuildingExcessLand, type ExcessLandResult } from "./transfer-tax-mixed-use-helpers";
import { isNblWholeBuildingByUnit } from "./mixed-use-building-unit";
import { assertUnitGuWithoutExtension } from "./transfer-tax-mixed-use-nbl-unit";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";

export interface MixedNblBasis {
  /** 「지방세법」 §106②2호 1구 경로(비OH-17) — 상가 토지분 몫을 비사업용 토지로 옮긴다. */
  nblUnitWhole: boolean;
  /** OH-17 && 1동 — 상가 토지분 한도 초과 몫은 비사업용이 아니라 일반 과세(`exemptCommercialPartAsHouse`의 `excessAsOrdinary`). */
  oh17Dong: boolean;
  /** 주택분이 쓰는 초과 비율·면적(OH-17·1구 = 건물 전체 기준, 그 밖 = 안분). */
  excessResult: ExcessLandResult;
  /** 비사업용 파트에 싣는 한도 비교 면적 — OH-17·1동이면 §106②1호 안분 면적(비율이 같고 안분 초과가 있을 때), 그 밖에는 `excessResult`. */
  nblExcess: ExcessLandResult;
  /** OH-17·1동에서 주택 토지·정착면적을 직접 지정해 비과세 한도 비율과 안분 비율이 갈린다(Q-8) — 주택분은 비과세 한도 기준. */
  ratioMismatch: boolean;
}

export function resolveMixedNblBasis(asset: MixedUseAssetInput, wholeBuildingDeemedHouse: boolean, splitExcess: ExcessLandResult): MixedNblBasis {
  const nblUnitWhole = !wholeBuildingDeemedHouse && isNblWholeBuildingByUnit(asset);
  const excessResult = wholeBuildingDeemedHouse || nblUnitWhole ? calcWholeBuildingExcessLand(asset, splitExcess.multiplier) : splitExcess;
  if (nblUnitWhole && excessResult.excessArea > 0) assertUnitGuWithoutExtension(asset); // 초과가 없으면 옮길 몫이 없어 증축 한도와 충돌하지 않는다
  const oh17Dong = wholeBuildingDeemedHouse && asset.buildingUnit === "dong";
  const hasOverride =
    asset.residentialLandAreaOverride !== undefined || asset.commercialLandAreaOverride !== undefined || asset.residentialFootprintOverride !== undefined;
  const ratioMismatch = oh17Dong && hasOverride && splitExcess.nonBizRatio !== excessResult.nonBizRatio;
  const nblExcess = oh17Dong && !ratioMismatch && splitExcess.excessArea > 0 ? splitExcess : excessResult;
  return { nblUnitWhole, oh17Dong, excessResult, nblExcess, ratioMismatch };
}

/** 나중에 취득한 부수토지를 과세한 결과의 원인 — 없으면 `null`. */
type LaterLandCause = "holding" | "residence" | null;
const laterLandRequirement = (cause: "holding" | "residence"): string => (cause === "residence" ? "거주요건" : "보유요건");

/** OH-17 배율 고지의 끝 문장 — 나중에 취득한 토지분을 과세했으면 「상가 부분까지 비과세」라 하지 않는다(건물분만 비과세). */
export const mixedDeemedScopeNotice = (cause: LaterLandCause): string =>
  cause === null
    ? "상가 부분까지 1세대1주택 비과세입니다(§156②). 배율 초과 부수토지만 비사업용 토지로 과세합니다."
    : `상가 건물분까지 1세대1주택 비과세입니다(§156②). 주택보다 나중에 취득해 ${laterLandRequirement(cause)}을 채우지 못한 토지분과 배율 초과 부수토지(비사업용 토지)는 과세합니다.`;

/** OH-17·1동 고지 — 근거와 한계(비과세 한도 vs 비사업용 범위, override 불일치). */
export function mixedOh17DongNotices(
  asset: MixedUseAssetInput,
  basis: MixedNblBasis,
  /** 상가 부수토지 기준면적(「지방세법 시행령」 §101①2호)을 판정했는가 — 했으면 상가 토지분 초과 몫의 처리는 그 판정 고지(`mixedCommercialSiteNotice`)가 밝힌다. */
  siteJudged = false,
  laterLandCause: LaterLandCause = null,
  transferDate?: Date,
): string[] {
  const out = [
    `주택 연면적(${asset.residentialFloorArea}㎡)이 주택 외 연면적(${asset.nonResidentialFloorArea}㎡)보다 커 건물 전부를 주택으로 보고(소득세법 시행령 §154③ 본문), 전체 실지거래가액이 고가주택 기준 이하라 ` +
      (laterLandCause === null
        ? "상가 부분까지 1세대1주택 비과세입니다(§156②). "
        : `상가 건물분까지 1세대1주택 비과세입니다(§156②). 주택보다 나중에 취득해 ${laterLandRequirement(laterLandCause)}을 채우지 못한 토지분은 과세합니다. `) +
      "다만 비과세는 건물 정착면적 × 배율 이내의 토지에만 미치므로(소득세법 §89①3호) 그 한도를 넘는 토지는 과세합니다. " +
      `1동의 건물이면 비사업용 토지의 주택 부속토지는 주거용 부분만이라(「지방세법」 §106②1호) 한도 초과 중 주택 토지분만 비사업용 토지(${isNbl2028Era(transferDate) ? "+20%p" : "+10%p"})로 보고, ` +
      (siteJudged
        ? "상가 토지분 초과 몫은 상가 부수토지 기준면적(건축물 바닥면적 × 배율, 「지방세법 시행령」 §101①2호)으로 따로 판정했습니다."
        : "상가 토지분 초과 몫은 비사업용 토지가 아니라 상가 토지로 일반 과세했습니다."),
  ];
  if (basis.ratioMismatch) {
    out.push(
      "주택 부수토지 또는 정착면적을 직접 지정해 비과세 한도 비율과 「지방세법」 §106②1호 안분 비율이 다릅니다 — 주택분의 비사업용 몫은 비과세 한도 기준 비율로 계산했습니다(확인 필요).",
    );
  }
  return out;
}
