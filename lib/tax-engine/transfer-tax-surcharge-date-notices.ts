/**
 * 다주택 중과 판정에 쓴 날짜를 알리는 고지 — 세액은 바꾸지 않는다(`transfer-tax.ts` · 겸용 `transfer-tax-mixed-use.ts`가 부른다).
 *
 * - SR1225-51 (결정 Q-29) — 토지와 건물의 취득일이 다르고 하나만 2009.3.16.~2012.12.31.(「소득세법」 부칙 2008.12.26. 제14조①) 안이면,
 *   위기 취득 특례를 건물 취득일로 주택 전체에 적용할지 자산별로 나눌지 정한 해석을 찾지 못했다. 지금 기준(주택은 건물 취득일)으로 계산하고 확인 필요를 단다.
 *   중과 대상이고 한시 유예가 아닐 때만 낸다(유예 중에는 세율이 움직이지 않는다).
 * - SR1225-94 — 「주택」 양도의 원조합원 블록(양도 행 `originalMemberHouseAcquisitionDate` < 취득일): 그 날짜는 일시적 2주택 선후 · 한시 유예 보유기간 ·
 *   위기 취득 판정일에만 쓰이고, 단기세율과 장기보유특별공제는 취득일 칸으로 센다. 재개발 · 재건축 신축주택이면 자산 종류를 「재개발/재건축 APT」로 입력하게 한다.
 */
import { CRISIS_ACQ_EXCLUSION_WINDOW, isCrisisAcqExempt } from "./legal-codes";
import type { HouseInfo } from "./types/multi-house-surcharge.types";

const dotted = (ymd: string) => `${ymd.split("-").map(Number).join(".")}.`;
const WINDOW = `${dotted(CRISIS_ACQ_EXCLUSION_WINDOW.start)}~${dotted(CRISIS_ACQ_EXCLUSION_WINDOW.end)}`;

export const LAND_BUILDING_CRISIS_SPLIT_NOTICE =
  `토지와 건물의 취득일 중 하나만 위기 취득 기간(${WINDOW})에 있습니다. ` +
  "특례를 건물 취득일로 주택 전체에 적용할지, 자산별로 나눌지 정한 해석을 찾지 못해 지금 기준으로 계산했습니다 — 확인이 필요합니다.";

export const ORIGINAL_MEMBER_BLOCK_DATE_NOTICE =
  "단기세율과 장기보유특별공제는 취득일 칸의 날짜로 셉니다. 재개발 · 재건축으로 받은 신축주택이면 자산 종류를 「재개발/재건축 APT」로 입력하세요.";

/** SR1225-51 — 토지 · 건물 취득일 중 하나만 위기 취득 기간 안 + 중과 대상(유예 아님) */
export function landBuildingCrisisSplitNotice(
  landAcquisitionDate: Date | undefined,
  buildingAcquisitionDate: Date,
  surcharge: { isSurchargeCase: boolean; isSuspended: boolean },
): string | undefined {
  if (!landAcquisitionDate || landAcquisitionDate.getTime() === buildingAcquisitionDate.getTime()) return undefined;
  if (!surcharge.isSurchargeCase || surcharge.isSuspended) return undefined;
  return isCrisisAcqExempt(landAcquisitionDate) !== isCrisisAcqExempt(buildingAcquisitionDate) ? LAND_BUILDING_CRISIS_SPLIT_NOTICE : undefined;
}

/** 일반 주택 경로(`transfer-tax.ts`)의 날짜 고지 — SR1225-51 · 94 */
export function surchargeDateNotices(
  input: { propertyType: string; acquisitionDate: Date; landAcquisitionDate?: Date; houses?: HouseInfo[]; sellingHouseId?: string },
  surcharge: { isSurchargeCase: boolean; isSuspended: boolean },
): string[] {
  const notices: string[] = [];
  if (input.propertyType !== "housing") return notices;
  const split = landBuildingCrisisSplitNotice(input.landAcquisitionDate, input.acquisitionDate, surcharge);
  if (split) notices.push(split);
  const sellingRow = input.houses?.find((h) => h.id === input.sellingHouseId);
  const memberDate = sellingRow?.originalMemberHouseAcquisitionDate;
  if (memberDate && memberDate.getTime() < input.acquisitionDate.getTime()) notices.push(ORIGINAL_MEMBER_BLOCK_DATE_NOTICE);
  return notices;
}
