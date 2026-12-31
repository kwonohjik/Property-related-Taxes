/**
 * 겸용주택 — 주택보다 **나중에** 취득한 부수토지의 1세대1주택 비과세 제외 — `transfer-tax-mixed-use-exemption.ts`에서 분리(800줄 정책 · 로직 무변경).
 */
import {
  expropriationProvisoLandCutoff,
  isLaterAcquiredLandHeldTooShort,
  landCoveredByExpropriationProviso,
} from "./transfer-tax-appurtenant-land";
import { resolveResidenceJudgmentDate } from "./transfer-tax-exemption-holding";
import {
  LATER_LAND_DIRECT_MONTHS_NOTICE,
  LATER_LAND_RESIDENCE_ANALOGY_NOTICE,
  houseWaivesLandResidence,
  laterLandResidenceStatus,
  type LaterLandExclusionCause,
} from "./later-land-residence";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";

export function resolveMixedLaterLandExclusion(
  asset: MixedUseAssetInput,
  transferDate: Date,
  /** §154① 판정 입력 — 거주 판정 기준일 · 수용 단서 */
  exemptionReqInput: Parameters<typeof houseWaivesLandResidence>[0] & Parameters<typeof expropriationProvisoLandCutoff>[0] & Parameters<typeof resolveResidenceJudgmentDate>[0],
  isOneHouseExempt: boolean,
): { laterLandExclusionCause: LaterLandExclusionCause | null; laterLandNotices: string[] } {
  /**
   * 분리취득 G-3(`isLaterAcquiredLandExemptExcluded`)과 같은 규칙 — 영 §154①의 보유기간은 「해당 주택」의 것이라 주택보다
   * **나중에** 취득한 부수토지는 그 토지를 취득한 날부터 센다. 보유요건(양도일 연혁 2년·3년) 미만이면 그 토지분은
   * 1세대1주택 비과세 대상이 아니다. 같은 항 단서 2호 가목(수용)이 덮는 토지(사업인정 고시일 전 취득 — 5A)는 그대로 비과세다.
   * 종전 겸용 엔진은 보유요건을 건물 취득일 하나로만 판정해 나중 토지도 통째로 비과세했다.
   */
  const laterLandHoldingUnmet =
    isOneHouseExempt &&
    isLaterAcquiredLandHeldTooShort(asset.landAcquisitionDate, asset.buildingAcquisitionDate, transferDate) &&
    !landCoveredByExpropriationProviso(asset.landAcquisitionDate, expropriationProvisoLandCutoff(exemptionReqInput));
  // 거주요건 — 조정대상지역에서 나중에 산 토지는 그 토지 보유기간 중 2년 거주(`later-land-residence.ts`). 부담부증여는 G-3과 같이 대상 밖.
  const laterLandResidence =
    isOneHouseExempt && !asset.burdenedGift
      ? laterLandResidenceStatus({
          landAcquisitionDate: asset.landAcquisitionDate,
          houseAcquisitionDate: asset.buildingAcquisitionDate,
          houseJudgmentDate: resolveResidenceJudgmentDate(exemptionReqInput),
          transferDate,
          regionCode: asset.regionCode,
          regionInDesignatedDistrict: asset.regionInDesignatedDistrict,
          landWasRegulatedAtAcquisition: asset.landWasRegulatedAtAcquisition,
          residencePeriodMonths: asset.residencePeriodYears * 12,
          landHoldingResidenceMonths: asset.landHoldingResidencePeriodYears === undefined ? undefined : asset.landHoldingResidencePeriodYears * 12,
          waived: houseWaivesLandResidence(exemptionReqInput, asset.landAcquisitionDate),
        })
      : "not_applicable";
  const laterLandExclusionCause = laterLandHoldingUnmet ? "holding" : laterLandResidence === "unmet" ? "residence" : null;
  const laterLandNotices =
    laterLandExclusionCause === "holding"
      ? [
          "주택보다 나중에 취득한 부수토지는 그 토지를 취득한 날부터 보유기간을 계산해 보유요건(「소득세법 시행령」 제154조 제1항) " +
            "미만이므로 그 토지분은 1세대1주택 비과세에서 제외했습니다.",
        ]
      : laterLandExclusionCause === "residence"
        ? [LATER_LAND_RESIDENCE_ANALOGY_NOTICE]
        : laterLandResidence === "met_by_direct_months"
          ? [LATER_LAND_DIRECT_MONTHS_NOTICE]
          : [];
  return { laterLandExclusionCause, laterLandNotices };
}
