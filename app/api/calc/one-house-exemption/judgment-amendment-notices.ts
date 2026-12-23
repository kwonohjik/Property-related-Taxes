/**
 * 1세대1주택 비과세 판정 결과의 「개정 미반영」 고지 — 문구·발동 조건은 `lib/tax-engine/data/amendment-2027-notice.ts`가 정한다.
 *
 * 이 메뉴는 중과를 판정하지 않으므로 중과 완화 고지는 다주택 중과 판정 메뉴와 계산기가 낸다.
 */
import { oneHouseVerdictOf } from "@/lib/calc/one-house-judgment-verdict";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { amendment2027Notices } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";
import { isDemolishedLandSale } from "@/lib/tax-engine/data/demolished-before-balance-era";
import { isUsageChangedNonHouseSale } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
import { amendment2027AssetClassOf } from "@/lib/tax-engine/transfer-amendment-2027";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { OneHouseExemptionResponse } from "./judgment-request";

export function oneHouseJudgmentAmendmentNotices(
  engineInput: TransferTaxInput,
  payload: Pick<OneHouseExemptionResponse, "judgment" | "houseCount" | "contestedIssues" | "rentalHousingException">,
): Amendment2027Notice[] {
  const { judgment, houseCount, contestedIssues, rentalHousingException } = payload;
  const nonResident = engineInput.transferorNonResidentAtTransfer === true;
  return amendment2027Notices({
    transferDate: engineInput.transferDate,
    // 잔금 전 멸실·용도변경 특약이면 양도일 현황(나대지·주택 아닌 건물)의 양도로 판정한다(`judgment-pipeline.ts` 6.8·6.85).
    assetClass: isDemolishedLandSale(engineInput)
      ? "land"
      : isUsageChangedNonHouseSale(engineInput)
        ? "other"
        : amendment2027AssetClassOf(engineInput.propertyType),
    // 배지와 같은 술어 — 12억 초과 「부분 비과세」, 직전거주주택 「기간분 비과세」, 「해석이 갈림」은 전액 비과세가 아니다.
    isFullyExempt: oneHouseVerdictOf(judgment, undefined, contestedIssues, rentalHousingException).label === "비과세",
    isOneHouse: !nonResident && (judgment.isExempt || judgment.isPartialExempt || (houseCount.countedForExemption === 1 && (engineInput.presaleRights?.length ?? 0) === 0)),
    isMultiHouseSurchargeApplied: false,
    isNonBusinessLand: false,
    isUnregistered: engineInput.isUnregistered === true,
    residenceMonths: engineInput.residencePeriodMonths,
    totalTransferPrice: engineInput.totalPropertyTransferPrice ?? engineInput.transferPrice,
    isCapitalArea: isCapitalAreaByRegionCode(engineInput.regionCode),
    // 비주택 → 주택은 표2 대상(거주 2년 이상 1세대1주택)에서만 공제 계산이 바뀐다 — 계산기 결과·입력 화면과 같은 기준.
    usageConversion:
      engineInput.houseToCommercialConversion === true
        ? "house_to_non_house"
        : engineInput.nonHousingToHousingConversion !== undefined && (judgment.isExempt || judgment.isPartialExempt) && engineInput.residencePeriodMonths >= 24
          ? "non_house_to_house"
          : undefined,
  });
}
