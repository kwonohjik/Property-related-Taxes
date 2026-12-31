/**
 * 함께 양도(다른 물건) 묶음의 두 번째 이후 주택 — 위기 취득 특례 취득 경위(집행기준 104-0-10)를 묻지 않았다는 「확인 필요」 고지.
 *
 * 컴패니언 카드에는 증여자·피상속인과 같은 세대였는지 묻는 칸이 없고(`calcGiftHouseholdFactAsked`는 첫 자산만) ④도 첫 자산의 사실만 싣는다.
 * 그래서 컴패니언 주택이 2009.3.16.~2012.12.31. 중 증여·상속으로 취득됐으면 경위 배제가 걸리지 않고 특례의 기본세율이 그대로 남는다 —
 * 같은 세대원으로부터 받았다면 첫 자산과 달리 중과가 빠진 채 계산된 것이다. 세액은 바꾸지 않고 그 사실을 알린다(사용자 결정 2026-12-14 — 입력 칸 신설 없이 고지만).
 *
 * 고지 조건 = 컴패니언 주택 · 증여·상속 취득 · 취득일이 창 안 · 엔진이 그 카드에 위기 취득 세율 배제를 실제로 적용함(`rateSurchargeStatutoryExcluded`).
 * 마지막 조건 덕에 조정대상지역이 아니거나 중과 대상이 아니라 결론에 닿지 않는 카드에는 싣지 않는다.
 */
import { toDate } from "@/lib/api/date-coerce";
import { CRISIS_ACQ_EXCLUSION_WINDOW, CRISIS_ACQ_SOURCES, isCrisisAcqExempt } from "@/lib/tax-engine/legal-codes";
import { CRISIS_ORIGIN_HOUSEHOLD_CONFLICT_NOTICE } from "@/lib/tax-engine/multi-house-surcharge-crisis-origin";
import { MIXED_USE_PART_IDS } from "./mixed-use-part-cards";
import type { AggregateTransferResult } from "@/lib/tax-engine/types/transfer-aggregate.types";

export interface BundledCrisisOriginCard {
  assetId: string;
  assetLabel?: string;
  assetKind: string;
  acquisitionCause: string;
  acquisitionDate?: string | Date;
}

/** 카드 한 장의 고지 문장 — 자산 이름을 앞에 붙인다. */
export function bundledCrisisOriginNotice(label: string): string {
  return (
    `[${label}] ${CRISIS_ACQ_EXCLUSION_WINDOW.start}부터 ${CRISIS_ACQ_EXCLUSION_WINDOW.end}까지 증여·상속으로 취득한 주택이지만, 함께 양도하는 두 번째 이후 주택에는 ` +
    `증여자·피상속인과 같은 세대였는지 묻는 칸이 없어 ${CRISIS_ACQ_SOURCES.EXEC_SAME_HOUSEHOLD}의 취득 경위 배제를 판정하지 않고 이 특례의 기본세율을 적용했습니다. ` +
    `같은 세대원으로부터 받은 주택이면 첫 자산과 같이 다주택 중과세율이 적용될 수 있습니다. ` +
    CRISIS_ORIGIN_HOUSEHOLD_CONFLICT_NOTICE
  );
}

/** 컴패니언 카드 중 고지 대상의 문장 목록 — `aggregated`는 엔진 합산 결과(카드별 `propertyId` = 컴패니언 `assetId` · 겸용은 `mu-…#assetId`). */
export function bundledCrisisOriginNotices(
  companions: readonly BundledCrisisOriginCard[],
  aggregated: Pick<AggregateTransferResult, "properties">,
): string[] {
  const out: string[] = [];
  for (const c of companions) {
    if (c.assetKind !== "housing" && c.assetKind !== "mixed_use_house") continue; // SR1225-24 — 겸용주택
    if (c.acquisitionCause !== "gift" && c.acquisitionCause !== "inheritance") continue;
    if (!c.acquisitionDate || !isCrisisAcqExempt(toDate(c.acquisitionDate, "companionAssets[].acquisitionDate"))) continue;
    // SR1225-24 — 겸용은 자산 id 대신 주택 파트 카드 두 장으로 펼쳐진다. 어느 한 장이라도 특례를 받았으면 자산당 한 번 알린다.
    const cardIds = [c.assetId, `${MIXED_USE_PART_IDS.housingLand}#${c.assetId}`, `${MIXED_USE_PART_IDS.housingBuilding}#${c.assetId}`];
    const excluded = aggregated.properties.some((p) => cardIds.includes(p.propertyId) && p.rateSurchargeStatutoryExcluded === true);
    if (excluded) out.push(bundledCrisisOriginNotice(c.assetLabel || c.assetId));
  }
  return out;
}
