/**
 * 수입금액비율 «필지별 계산»(영 §168의11② 후단) leaf — 순수 함수. 단계(`judgeRevenueStep`)·⑧·⑫·⑭가 같은 정의를 본다.
 *
 * 법문: 「…이 경우 당해 토지에서 발생한 수입금액을 토지의 필지별로 구분할 수 있는 경우에는 필지별로 수입금액비율을 계산한다.」
 * 이 파일은 «필지를 어떻게 입력으로 바꾸고 면적을 어떻게 묶는가»만 정한다. 비율 산식은 `computeRevenueTest`(무변경)를 필지마다 부른다.
 */
import { areaRatio4, subtractAreas, sumAreas, toAreaMicro } from "../area-limit";
import { NBL } from "../legal-codes";
import type { AreaProportioning, RevenueParcelInput, RevenueTestInput } from "./types";

/** 필지별 계산을 쓰는가 — 필지 2건 이상. 0·1건은 단일 계산(1건이면 그 필지의 값으로, `singleRevenueTestOf`). */
export function revenueParcelsOf(rt: RevenueTestInput | undefined): readonly RevenueParcelInput[] | undefined {
  return rt?.parcels && rt.parcels.length >= 2 ? rt.parcels : undefined;
}

/**
 * 필지별 계산이 아닌 입력을 단일 입력으로 돌려준다 — 키 부재·0건은 **같은 객체**(바이트 동일), 1건이면 그 필지의 금액을 자산 단위 칸에 옮긴다
 * (자산 면적 = 그 필지 면적이라 «합산 1개»와 같은 입력이다 — E-EQ).
 */
export function singleRevenueTestOf(rt: RevenueTestInput): RevenueTestInput {
  if (rt.parcels === undefined) return rt;
  const { parcels, ...rest } = rt;
  if (parcels.length !== 1) return rest;
  return { ...rest, ...parcelAmounts(parcels[0]) };
}

function parcelAmounts(p: RevenueParcelInput): Pick<RevenueTestInput, "currentRevenue" | "currentLandValue" | "priorRevenue" | "priorLandValue"> {
  return { currentRevenue: p.currentRevenue, currentLandValue: p.currentLandValue, priorRevenue: p.priorRevenue, priorLandValue: p.priorLandValue };
}

/**
 * 한 필지의 `computeRevenueTest` 입력 — 업종·영위일수·개시일·품목은 공유하고 금액 4칸은 그 필지 값이다.
 * v1은 필지별 모드에서 간주임대료(③1호)·공통수입(③2호)을 지원하지 않는다 — 읽지 않고 비운다.
 */
export function revenueTestOfParcel(rt: RevenueTestInput, p: RevenueParcelInput): RevenueTestInput {
  return {
    ...rt,
    ...parcelAmounts(p),
    parcels: undefined,
    currentDeposit: undefined, currentRentDays: undefined, currentDeemedRate: undefined,
    priorDeposit: undefined, priorRentDays: undefined, priorDeemedRate: undefined,
    commonRevenue: undefined, otherLandValue: undefined, priorCommonRevenue: undefined, priorOtherLandValue: undefined,
  };
}

/** Σ필지 면적 = 자산 면적(허용오차 없음 — 마이크로㎡ 정수 비교, `area-limit.ts` 규약). */
export function parcelAreasMatch(parcels: readonly RevenueParcelInput[], landArea: number): boolean {
  return toAreaMicro(sumAreas(...parcels.map((p) => p.landArea))) === toAreaMicro(landArea);
}

/** 통과 필지 면적 합 → 면적 안분(비사업용 = 나머지). 비율은 소수 4자리 half-up(`areaRatio4` — 세액에 곱해지는 값). */
export function parcelAreaProportioning(landArea: number, businessArea: number): AreaProportioning {
  const nonBusinessArea = Math.max(0, subtractAreas(landArea, businessArea));
  return {
    totalArea: landArea,
    businessArea,
    nonBusinessArea,
    nonBusinessRatio: areaRatio4(nonBusinessArea, landArea),
    buildingMultiplier: 1,
    legalBasis: [NBL.REVENUE_PARCEL],
  };
}

export const sumParcelAreas = (parcels: readonly RevenueParcelInput[]): number => sumAreas(...parcels.map((p) => p.landArea));
