/**
 * 주택 부수토지를 **주택보다 나중에** 취득한 경우의 보유요건과 부수토지 카드(F-13)의 비과세 제외 원인.
 *
 * `transfer-tax-appurtenant-land.ts` 800줄 정책으로 분리했다 — 로직은 그대로 옮겼다. 그 파일이 같은 이름을 재export하므로 호출부 경로는 종전과 같다.
 * 단방향: 이 파일 → `later-land-residence.ts`(거주요건 leaf). 그 파일(appurtenant-land)을 되가져오지 않는다.
 */
import { calculateHoldingPeriod } from "./tax-utils";
import { laterOfMergeDate } from "./land-only-owner-household";
import { rebuildLandHoldingStart, type RebuildLandTerms } from "./one-house/self-rebuild-aggregation";
import { resolveOneHouseMinHoldingYears } from "./data/one-house-holding-residence-era";
import {
  evaluateLaterLandResidence,
  landCoveredByExpropriationProviso,
  landResidenceAcquisitionDate,
  type LaterLandExclusionCause,
  type LaterLandResidenceFacts,
  type LaterLandResidenceResult,
} from "./later-land-residence";
import type { TransferTaxInput } from "./types/transfer.types";

/**
 * 「소득세법」 시행령 제154조 제1항 1세대1주택 보유요건의 **현행 연수**(2년) — 양도일 연혁은 `resolveOneHouseMinHoldingYears`가 정한다
 * (2012-06-29 전 양도분은 3년 — 대통령령 제23887호 부칙 제2조). 이 값은 그 함수의 `ruleYears` 인자다.
 */
const ONE_HOUSE_HOLDING_YEARS = 2;

export const NO_LAND_RESIDENCE: LaterLandResidenceResult = { status: "not_applicable", months: 0 };

/**
 * 부수토지로서의 보유기간 요건(영 §154① — 현행 2년, **양도일 2012-06-29 전은 3년**) — **주택보다 나중에 취득한 토지**만 걸린다.
 *
 * 부수토지는 주택이 있어야 성립하므로 「부수토지로서의 보유기간」은 주택·토지 취득일 중 **늦은 날**부터다
 * (토지를 먼저 취득했으면 주택 취득일 — 주택의 보유요건이 곧 이 요건이다). 단일 주택 입력(G-3)과
 * 컴패니언 부수토지 카드(F-13 — `checkExemption`)가 **이 한 함수**를 쓴다.
 *
 * 연수는 주택 본체의 §154① 보유요건과 **같은 연혁 leaf**(`resolveOneHouseMinHoldingYears`)가 정한다 — 종전에는 24개월 상수라
 * 주택 자체는 3년(2010-06-15 양도에 주택 2년 5개월 → 과세)인데 부수토지는 2년으로 비과세됐다(S02-5).
 */
export function isLaterAcquiredLandHeldTooShort(
  landAcquisitionDate: Date,
  houseAcquisitionDate: Date,
  transferDate: Date,
  /** 헐고 다시 지은 주택 — 「나중 취득」의 기준은 헐기 전 취득일이다(`rebuildLandTerms`) */
  rebuild?: RebuildLandTerms,
): boolean {
  if (landAcquisitionDate.getTime() <= (rebuild?.houseStart ?? houseAcquisitionDate).getTime()) return false;
  const held = calculateHoldingPeriod(rebuildLandHoldingStart(landAcquisitionDate, rebuild), transferDate);
  return held.years * 12 + held.months < resolveOneHouseMinHoldingYears(transferDate, ONE_HOUSE_HOLDING_YEARS) * 12;
}

/**
 * 멸실 **전**에 따로 산 부수토지에서 공사기간을 빼는지가 2년 결론을 가르는가. 직접 해석을 확보하지 못해 세액은 공사기간을 뺀 채로 두고
 * 「확인 필요」를 낸다(`rebuildLaterLandNotice`). `start`는 보유 기산일(합가일 반영), `landDate`는 취득일.
 */
export function rebuildConstructionDecidesLandHolding(
  landDate: Date,
  start: Date,
  houseAcquisitionDate: Date,
  transferDate: Date,
  rebuild: RebuildLandTerms | undefined,
): boolean {
  if (!rebuild?.construction || !(landDate < rebuild.construction.from)) return false;
  return (
    isLaterAcquiredLandHeldTooShort(start, houseAcquisitionDate, transferDate, rebuild) &&
    !isLaterAcquiredLandHeldTooShort(start, houseAcquisitionDate, transferDate, { houseStart: rebuild.houseStart })
  );
}

/**
 * 부수토지 카드(F-13)의 보유요건 — 짝 주택 verdict의 취득일에 **합가일**을 더한다(합가 이전은 주택부수토지로서의 보유가 아니다 — 재산46014-610).
 * `checkExemption`의 부수토지 분기와 수용 단서 판정(`appurtenantCardCoveredByExpropriationProviso`)이 **이 한 함수**를 쓴다.
 */
export function appurtenantCardHeldTooShort(
  input: Pick<TransferTaxInput, "appurtenantHouseVerdict" | "acquisitionDate" | "transferDate">,
): boolean {
  const v = input.appurtenantHouseVerdict;
  if (!v) return false;
  return isLaterAcquiredLandHeldTooShort(
    laterOfMergeDate(input.acquisitionDate, v.houseMergeDate), v.houseAcquisitionDate, input.transferDate, v.houseRebuildLand,
  );
}

/**
 * F-13 부수토지 카드 — 짝 주택보다 나중에 취득해 보유요건에 못 미치지만 짝 주택의 수용 단서가 덮는가.
 * `checkExemption` F-13 분기와 5A 고지가 같은 술어를 쓴다.
 */
export function appurtenantCardCoveredByExpropriationProviso(
  input: Pick<TransferTaxInput, "oneHouseUnitRole" | "appurtenantHouseVerdict" | "acquisitionDate" | "transferDate">,
): boolean {
  const v = input.appurtenantHouseVerdict;
  if (input.oneHouseUnitRole !== "appurtenant_land" || !v) return false;
  if (!appurtenantCardHeldTooShort(input)) return false;
  return landCoveredByExpropriationProviso(input.acquisitionDate, v.expropriationLandCutoff);
}

type AppurtenantCardInput = Parameters<typeof appurtenantCardCoveredByExpropriationProviso>[0] &
  Pick<
    TransferTaxInput,
    | "actualAcquisitionDates" | "regionCode" | "regionInDesignatedDistrict" | "landWasRegulatedAtAcquisition"
    | "residencePeriodMonths" | "landHoldingResidenceMonths" | "burdenedGiftDenominator" | "transferType" | "acquisitionCause"
    | "landRequirementResidenceMonths" | "giftHouseholdBasis" | "landSameHousehold"
  >;

/** 카드의 거주요건 사실 — 카드 취득일이 토지 취득일이다. 지역은 짝 주택의 법정동코드, 없으면 카드 자신의 것(코드 → 판정값). */
export function appurtenantCardResidenceFacts(input: AppurtenantCardInput): LaterLandResidenceFacts | null {
  const v = input.appurtenantHouseVerdict;
  if (input.oneHouseUnitRole !== "appurtenant_land" || !v) return null;
  if (input.burdenedGiftDenominator !== undefined || input.transferType === "burdened_gift" || input.acquisitionCause === "burdened_gift") return null;
  return {
    landAcquisitionDate: input.acquisitionDate,
    landActualAcquisitionDate: input.actualAcquisitionDates?.land,
    residenceAcquisitionDate: landResidenceAcquisitionDate(input),
    houseAcquisitionDate: v.houseAcquisitionDate,
    houseJudgmentDate: v.houseResidenceJudgmentDate ?? v.houseAcquisitionDate,
    transferDate: input.transferDate,
    regionCode: v.regionCode ?? input.regionCode,
    regionInDesignatedDistrict: v.regionCode ? v.regionInDesignatedDistrict : input.regionInDesignatedDistrict,
    landWasRegulatedAtAcquisition: input.landWasRegulatedAtAcquisition,
    residencePeriodMonths: input.residencePeriodMonths,
    landHoldingResidenceMonths: input.landRequirementResidenceMonths ?? input.landHoldingResidenceMonths,
    waived: v.houseWaivesLandResidence === true || landCoveredByExpropriationProviso(input.acquisitionDate, v.expropriationLandCutoff),
    sameHousehold: input.landSameHousehold,
  };
}

export function appurtenantCardResidence(input: AppurtenantCardInput): LaterLandResidenceResult {
  const facts = appurtenantCardResidenceFacts(input);
  return facts ? evaluateLaterLandResidence(facts) : NO_LAND_RESIDENCE;
}

/** 부수토지 카드(F-13)가 비과세에서 빠지는 원인 — 보유요건(수용 단서 5A가 덮으면 아니다)이 거주요건보다 우선한다. */
export function appurtenantCardExclusionCause(input: AppurtenantCardInput): LaterLandExclusionCause | null {
  if (input.oneHouseUnitRole !== "appurtenant_land") return null;
  if (appurtenantCardHeldTooShort(input) && !appurtenantCardCoveredByExpropriationProviso(input)) return "holding";
  return appurtenantCardResidence(input).status === "unmet" ? "residence" : null;
}

/** `checkExemption` · §155⑳ 카드 안분 · 장기거주주택 기본공제 배분이 함께 쓴다. */
export const appurtenantCardExemptExcluded = (input: AppurtenantCardInput): boolean => appurtenantCardExclusionCause(input) !== null;
