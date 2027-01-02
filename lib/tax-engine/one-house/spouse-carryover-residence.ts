/**
 * 배우자에게 증여받아 이월과세(「소득세법」 §97의2①)를 **적용하는** 주택의 표2 거주기간 — 그 배우자가 주택을 취득한 날 이후 거주로 센다
 * (사전-2022-법규재산-0523[법규과-1660], 2022.5.30. — 「특례가 적용되는 경우 해당 지분의 … ‘표2’의 보유기간 및 거주기간은 그 증여한 배우자가
 * 해당 주택을 취득한 날 이후 기간에 의해 산정」 · 사용자 결정 2026-12-25).
 *
 * - 거주기간 칸(`residencePeriodMonths`)은 증여 등기접수일 이후 거주만 받고, 그 전 거주는 「증여 전 동일세대 거주기간」(`donorPriorHouseholdResidenceMonths`)이
 *   받는다. 이 개월을 비과세 거주요건·표2 대상 판정에는 이미 더하므로(`resolveExemptionRequirementResidenceMonths`) 여기서는 **거주기간별 공제율**에 더할 값만 정한다.
 * - 시나리오 A에만 싣는다. 미적용(B)은 일반 증여라 증여받은 날부터다(사전-2025-법규재산-0506 질의2) — §97의2②3호 비교에서 A · B의 거주기간이 다르다.
 * - 직계존비속은 증여받은 날부터다(사전-2025-법규재산-1126 — 별도세대 사안. 계속 같은 세대였던 경우를 다룬 회신은 찾지 못했다).
 * - 장기거주 기본공제(§103① 단서)의 10년 거주에는 더하지 않는다 — 0523은 표2만 답했다(`long-residence-basic-deduction.ts`가 이 값을 읽지 않는다).
 */
import { carryoverGiftHouseholdBasis, giftHouseholdMaxPriorResidenceMonths, giftHouseholdPriorResidenceMonths, maxPriorResidenceMonthsBetween } from "./gift-household-basis";
import { giftPriorResidenceUnanswered } from "./gift-household-basis";
import type { GiftHouseholdBasis } from "./gift-household-basis";
import { longResidenceMonthsOf } from "../long-residence-basic-deduction";
import { isLandContributedNewBuild } from "../redevelopment-lthd";
import { landOnlyHouseholdMergeDate, laterOfMergeDate } from "../land-only-owner-household";
import { isLthdTable2HoldingOnlyEra, table2ResidencePct } from "../data/lthd-table2-era";
import type { TransferTaxInput } from "../types/transfer.types";

export const SPOUSE_CARRYOVER_RESIDENCE_RULING = "사전-2022-법규재산-0523";

/** 표2 거주기간별 공제율에 더하는 증여 전 거주 개월 — 토지는 그 토지를 (증여한 배우자가) 보유한 동안으로 상한한다. */
export interface CarryoverRateResidence {
  building: number;
  land: number;
}

type CarryoverCt = Parameters<typeof carryoverGiftHouseholdBasis>[0];

/**
 * 이월과세를 적용하면 거주기간을 증여한 배우자의 취득일부터 세는 자산인가.
 * 주택으로 보유한 기간이 증여 뒤에 시작하는 자산은 뺀다: 비주택을 주택으로 용도변경(⑧이 용도변경일 > 증여 등기접수일을 강제한다) ·
 * 재개발 승계조합원과 토지만 출자한 원조합원(보유기간이 준공일부터라 종전 거주를 세지 않는다).
 */
export function countsFromSpouseAcquisition(
  raw: Pick<TransferTaxInput, "propertyType" | "redevelopment" | "nonHousingToHousingConversion">,
  ct: Pick<CarryoverCt, "donorRelation">,
): boolean {
  if (ct.donorRelation !== "spouse" || raw.nonHousingToHousingConversion) return false;
  if (raw.propertyType === "housing") return true;
  const redev = raw.propertyType === "redevelopment_apt" ? raw.redevelopment : undefined;
  return !!redev && redev.isSuccessorMember !== true && !isLandContributedNewBuild(redev);
}

/** 시나리오 A 입력의 세대 사실 — 위 자산이면 표지를 달아 고지 문장이 거주기간 기산을 맞게 말하게 한다. */
export function carryoverAppliedHouseholdBasis(raw: Parameters<typeof countsFromSpouseAcquisition>[0], ct: CarryoverCt): GiftHouseholdBasis {
  const basis = carryoverGiftHouseholdBasis(ct, true);
  return countsFromSpouseAcquisition(raw, ct) ? { ...basis, residenceFromSpouseAcquisition: true } : basis;
}

type RateResidenceRaw = Parameters<typeof countsFromSpouseAcquisition>[0] & Parameters<typeof landOnlyHouseholdMergeDate>[0] & Pick<TransferTaxInput, "appurtenantHouseVerdict">;

/** 시나리오 A의 공제율에 더할 개월 — 세대 통산이 성립하고 답한 개월이 양수일 때만. 그 밖은 undefined(증여 등기접수일 이후 거주만). */
export function spouseCarryoverRateResidence(
  raw: RateResidenceRaw,
  ct: CarryoverCt,
  /** 시나리오 A의 토지 취득일 — 건물과 같으면 생략 */
  landStart?: Date,
): CarryoverRateResidence | undefined {
  // 함께 양도한 부수토지 카드 — 거주는 짝 주택의 사실이다. 이 토지도 배우자에게 증여받아 이월과세를 적용할 때 그 토지 보유기간으로 상한해 더한다(한 자산의 토지 파트와 같은 값).
  const house = raw.appurtenantHouseVerdict?.houseSpouseGift;
  if (house && ct.donorRelation === "spouse") return landCardRateResidence(ct, house.giftDate, house.priorResidenceMonths);
  return rateResidenceOf(raw, ct, landStart, giftHouseholdPriorResidenceMonths(carryoverGiftHouseholdBasis(ct, true)));
}

/** 「증여 전 동일세대 거주기간」이 미답일 때 — 세대 보유 시작일부터 증여 등기접수일까지 전부 거주했다고 가정한 위 개월(고지의 반사실 전용). 답했으면 undefined. */
export function spouseCarryoverRateResidenceIfLived(raw: RateResidenceRaw, ct: CarryoverCt, landStart?: Date): CarryoverRateResidence | undefined {
  // 부수토지 카드 — 미답인 칸은 짝 주택 카드에 있다. 짝 주택이 이월과세를 적용했으면 그 카드가 고지하므로 상한이 실려 오지 않는다.
  const house = raw.appurtenantHouseVerdict?.houseSpouseGift;
  if (house?.maxPriorResidenceMonths !== undefined && ct.donorRelation === "spouse") return landCardRateResidence(ct, house.giftDate, house.maxPriorResidenceMonths);
  const basis = carryoverGiftHouseholdBasis(ct, true);
  return giftPriorResidenceUnanswered(basis) ? rateResidenceOf(raw, ct, landStart, giftHouseholdMaxPriorResidenceMonths(basis)) : undefined;
}

/** 부수토지 카드 — 짝 주택의 증여 전 거주를 이 토지의 (증여한 배우자) 보유기간으로 상한한다. */
function landCardRateResidence(ct: Pick<CarryoverCt, "donorAcquisitionDate">, houseGiftDate: Date, priorMonths: number): CarryoverRateResidence | undefined {
  const months = Math.min(priorMonths, maxPriorResidenceMonthsBetween(ct.donorAcquisitionDate, houseGiftDate));
  return months > 0 ? { building: months, land: months } : undefined;
}

function rateResidenceOf(raw: RateResidenceRaw, ct: CarryoverCt, landStart: Date | undefined, months: number): CarryoverRateResidence | undefined {
  if (months <= 0 || !countsFromSpouseAcquisition(raw, ct)) return undefined;
  // 토지만 본인 소유이고 세대를 합쳤으면 합가일부터가 주택부수토지로서의 보유다 — 거주기간 칸의 기준일(`residenceStartWithMerge`)과 같다.
  const start = laterOfMergeDate(landStart ?? ct.donorAcquisitionDate, landOnlyHouseholdMergeDate(raw));
  return { building: months, land: Math.min(months, maxPriorResidenceMonthsBetween(start, ct.giftRegistryDate)) };
}

/** 위 가정을 넣은 입력 — 장기보유특별공제를 다시 계산해 미답이 공제액을 가르는지 본다(파트마다 이월과세 적용 여부와 통칙 95-0…1이 달라 개월 비교로는 가를 수 없다). 답했으면 undefined. */
export function withSpouseResidenceIfLived(input: TransferTaxInput): TransferTaxInput | undefined {
  const { carryoverRateResidenceIfLived: lived, giftHouseholdBasis: basis, appurtenantHouseVerdict: verdict } = input;
  if (!lived || !basis) return undefined;
  const house = verdict?.houseSpouseGift;
  return {
    ...input,
    ...(verdict && house ? { appurtenantHouseVerdict: { ...verdict, houseSpouseGift: { ...house, priorResidenceMonths: house.maxPriorResidenceMonths ?? house.priorResidenceMonths } } } : {}),
    carryoverRateResidence: lived,
    carryoverRateResidenceIfLived: undefined,
    giftHouseholdBasis: { ...basis, priorHouseholdResidenceMonths: giftHouseholdMaxPriorResidenceMonths(basis), priorHouseholdResidencePartial: undefined },
  };
}

/** 표2 **거주기간별 공제율**의 거주 개월(건물 · 분리하지 않은 자산) — 본인 거주에 위 개월을 더한다. */
export function resolveRateResidenceMonths(input: Pick<TransferTaxInput, "residencePeriodMonths" | "carryoverRateResidence">): number {
  return input.residencePeriodMonths + (input.carryoverRateResidence?.building ?? 0);
}

/** 결과 표시용 — 공제율에 쓴 거주(`months`)와 그중 증여 전 거주(`priorMonths`). 신고서·명세서의 거주기간이 이 값을 읽는다. */
export interface SpouseResidenceEcho {
  months: number;
  priorMonths: number;
}

/** 시나리오 A 입력에서 위 echo를 만든다 — 증여 전 거주를 더하지 않았으면 undefined. */
export function spouseResidenceEchoOf(input: JudgeResidenceInput, part: "building" | "land"): SpouseResidenceEcho | undefined {
  const priorMonths = input.carryoverRateResidence?.[part] ?? 0;
  return priorMonths > 0 ? { months: longResidenceMonthsOf(input) + priorMonths, priorMonths } : undefined;
}
type JudgeResidenceInput = Parameters<typeof longResidenceMonthsOf>[0] & Pick<TransferTaxInput, "carryoverRateResidence">;

/**
 * 「증여 전 동일세대 거주기간」이 미답인 채 표2를 적용했고, 채우면 거주기간별 공제율이 커질 수 있는가 — 재개발 완공주택(기존건물분) 확인 필요 고지.
 * 세대 보유 시작일부터 증여 등기접수일까지 전부 거주한 개월(칸의 상한)을 더해 본다. 0은 「거주한 적 없음」이라는 답이라 싣지 않는다.
 * 일반 · §155⑳ 경로는 `withSpouseResidenceIfLived`로 다시 계산해 가른다.
 */
export function spouseCarryoverResidenceBlankNotice(a: {
  basis: GiftHouseholdBasis | undefined;
  /** 공제율에 쓴 거주 개월 */
  rateMonths: number;
  /** 표2로 공제했는가 */
  table2Applied: boolean;
  transferDate: Date;
}): string | undefined {
  const { basis } = a;
  if (!basis?.residenceFromSpouseAcquisition || !giftPriorResidenceUnanswered(basis)) return undefined;
  if (!a.table2Applied || isLthdTable2HoldingOnlyEra(a.transferDate)) return undefined;
  const pct = (months: number) => table2ResidencePct(Math.floor(months / 12), a.transferDate);
  const more = giftHouseholdMaxPriorResidenceMonths(basis) - giftHouseholdPriorResidenceMonths(basis);
  return pct(a.rateMonths + more) > pct(a.rateMonths) ? spouseResidenceBlankText(basis) : undefined;
}

/** 위 고지 문장 — 일반 · §155⑳ 경로. 토지·건물 파트 중 토지에만 이월과세가 적용됐거나 짝 주택은 미적용인 부수토지 카드면 토지로 적는다. */
export function spouseResidenceBlankTextOf(input: Pick<TransferTaxInput, "giftHouseholdBasis" | "carryoverRateResidenceIfLived" | "appurtenantHouseVerdict">): string {
  const isLandCard = input.appurtenantHouseVerdict !== undefined;
  return spouseResidenceBlankText(input.giftHouseholdBasis, isLandCard || input.carryoverRateResidenceIfLived?.building === 0, isLandCard ? "주택 카드의 " : "");
}

function spouseResidenceBlankText(basis: GiftHouseholdBasis | undefined, landOnly = false, fieldOwner = ""): string {
  const counted = giftHouseholdPriorResidenceMonths(basis);
  return (
    `확인 필요: 배우자에게 증여받아 이월과세가 적용된 ${landOnly ? "토지는" : "주택은"} 표2의 거주기간을 그 배우자가 ${landOnly ? "토지를" : "주택을"} 취득한 날부터 셉니다(${SPOUSE_CARRYOVER_RESIDENCE_RULING}). ` +
    (counted > 0
      ? `「증여 전 동일세대 거주기간」이 비어 있어 첫 번째 지분 카드의 거주 구간에서 센 ${counted}개월만 더했습니다. 증여 전 같은 세대로 이 집에 거주한 전체 개월 수를 입력하세요.`
      : `${fieldOwner}「증여 전 동일세대 거주기간」이 비어 있어 증여 등기접수일 이후 거주만으로 계산했습니다. 증여 전 같은 세대로 이 집에 거주한 기간이 있으면 그 개월 수를, 없으면 0을 입력하세요.`)
  );
}
