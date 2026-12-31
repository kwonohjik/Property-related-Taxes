/**
 * 「소득세법 시행령」 제154조제8항제1호 — 거주하거나 보유하는 중에 소실·무너짐·노후 등으로 멸실되어 재건축한 주택은
 * 멸실된 주택과 재건축한 주택의 거주기간·보유기간을 통산한다. 공사기간은 넣지 않는다
 * (재일01254-539 · 재일01254-1502 · 양도소득세 집행기준 89-154-26 「소실·노후 등으로 재건축한 경우」).
 *
 * 「재개발/재건축 APT」 자산의 원조합원은 여기가 아니라 `redev-apt-judgment-input.ts`가 다룬다. 「주택」 양도에서 취득 경위가 원조합원 기존주택이면
 * (`originalMember`) 여기서 통산한다 — 그쪽과 같은 규칙으로 공사기간을 넣는다(기존주택의 연장 · 헐기 전 취득일부터 연속).
 * 양도 주택의 「취득일」은 재건축 주택의 사용승인일이다(세율·장기보유특별공제는 그대로 그 날 기준).
 */
import { addDays, differenceInDays } from "../utc-date";
import { maxPriorResidenceMonthsBetween } from "./gift-household-basis";
import { INHERITANCE_GENERAL_HOUSE_HELD_START } from "../data/inheritance-general-house-era";
import { INHERITED_HOUSE } from "../legal-codes";
import type { HouseInfo } from "../types/multi-house-surcharge.types";

export interface SelfRebuiltHouseFact {
  /** 헐기 전 주택 취득일 */
  previousAcquisitionDate: Date;
  /** 원조합원 기존주택(재개발·재건축) — 공사기간을 넣어 통산하고 멸실일이 필요 없다 */
  originalMember?: boolean;
  /** 헐린 주택의 멸실일(자가 재건축) — 없으면 통산하지 않는다(모름 = 혜택 불성립 · 확인 필요) */
  demolitionDate?: Date;
  /** 헐린 주택에서 거주한 개월 */
  previousResidenceMonths?: number;
  /** 고지 게이트의 반사실 판정 전용 — 거주요건의 「취득 당시」를 새 주택 취득일로 읽는다. 입력 경로는 없다. */
  referenceDateReading?: "rebuilt";
}

export const SELF_REBUILD_DEMOLITION_MISSING_ID = "154-8-1-self-rebuild-demolition-date-missing";
export const SELF_REBUILD_REFERENCE_DATE_ID = "154-8-1-self-rebuild-residence-reference-date-unverified";
export const MEMBER_REBUILD_TABLE2_ID = "154-8-1-member-rebuild-table2-residence-unverified";
export const MEMBER_REBUILD_INCREASED_LAND_ID = "154-8-1-member-rebuild-increased-land-unverified";
export const REBUILD_INHERITED_GAP_ID = "155-2-rebuild-inheritance-during-construction-unverified";

interface Input {
  selfRebuiltHouse?: SelfRebuiltHouseFact;
  acquisitionDate: Date;
}

/**
 * 통산이 성립하는 사실 — 자가 재건축: 헐기 전 취득일 ≤ 멸실일 ≤ 재건축 주택 취득일. 원조합원: 헐기 전 취득일 < 재건축 주택 취득일
 * (「취득일」에 헐기 전 날짜를 넣은 입력은 이미 그날부터 센다).
 */
export function selfRebuildAggregation(input: Input) {
  const f = input.selfRebuiltHouse;
  if (!f) return undefined;
  const { previousAcquisitionDate: from } = f;
  /** 헐린 주택을 가진 마지막 날 — 원조합원은 공사기간을 넣으므로 새 주택 취득일 */
  const to = f.originalMember ? input.acquisitionDate : f.demolitionDate;
  if (!to || from > to || to > input.acquisitionDate || (f.originalMember && from >= to)) return undefined;
  return {
    previousAcquisitionDate: from,
    /** 거주요건의 「취득 당시」 기준일 */
    residenceReferenceDate: f.referenceDateReading === "rebuilt" ? input.acquisitionDate : from,
    /** 보유기간 기산일 — 자가 재건축은 재건축 주택 취득일에서 헐린 주택 보유 일수만큼 앞당긴다(공사기간 제외) */
    holdingStart: f.originalMember ? from : addDays(input.acquisitionDate, -differenceInDays(to, from)),
    residenceMonths: Math.min(Math.max(0, f.previousResidenceMonths ?? 0), maxPriorResidenceMonthsBetween(from, to)),
  };
}

/**
 * 나중 취득 부수토지(G-3 · F-13)의 보유 — 통산은 「멸실된 주택과 재건축한 주택」의 기간이라 헐기 전 주택을 산 **뒤**에 산 토지까지 넓히지 않는다.
 * 그 토지는 취득일부터 센다. 자가 재건축은 주택이 없던 공사기간(멸실일 ~ 새 주택 취득일)을 빼고, 원조합원은 주택과 같이 빼지 않는다.
 */
export interface RebuildLandTerms {
  houseStart: Date;
  construction?: { from: Date; to: Date };
}

export function rebuildLandTerms(input: Input): RebuildLandTerms | undefined {
  const a = selfRebuildAggregation(input);
  if (!a) return undefined;
  const f = input.selfRebuiltHouse!;
  return {
    houseStart: a.previousAcquisitionDate,
    ...(f.originalMember ? {} : { construction: { from: f.demolitionDate!, to: input.acquisitionDate } }),
  };
}

/** 나중 취득 토지의 부수토지 보유 기산일 — 공사기간 중 토지를 가지고 있던 일수만큼 늦춘다(주택 쪽 `holdingStart`와 같은 규칙). */
export function rebuildLandHoldingStart(landStart: Date, terms: RebuildLandTerms | undefined): Date {
  const c = terms?.construction;
  if (!c) return landStart;
  return addDays(landStart, Math.max(0, differenceInDays(c.to, c.from > landStart ? c.from : landStart)));
}

/** 결론을 가르는가 — 판정 엔진의 반사실 판정(`era-notice-relevance.ts`). */
export interface SelfRebuildRelevance {
  selfRebuildDemolitionDecides?: () => boolean;
  selfRebuildReferenceDateDecides?: () => boolean;
  /** 원조합원 — 헐린 주택 거주를 표2 대상 판정에도 더하면 대상이 되는가 */
  memberRebuildTable2Decides?: () => boolean;
  /** 원조합원 — 새 주택 취득일부터 세면 보유요건이 서지 않는가(늘어난 부수토지) */
  memberRebuildIncreasedLandDecides?: () => boolean;
}

/** 확인 필요 고지 — 멸실일 미입력, 또는 거주요건 기준일 선택이 결론을 가르는 통산. */
export function selfRebuildNotice(input: Input, relevance?: SelfRebuildRelevance): { id: string; reason: string }[] {
  const f = input.selfRebuiltHouse;
  if (!f) return [];
  if (f.originalMember) return memberRebuildNotice(input, relevance);
  if (!f.demolitionDate) {
    if (!(relevance?.selfRebuildDemolitionDecides?.() ?? true)) return [];
    return [{
      id: SELF_REBUILD_DEMOLITION_MISSING_ID,
      reason:
        "헐고 다시 지은 주택인데 헐린 주택의 멸실일이 없어 헐기 전 주택의 보유·거주기간을 합산하지 않았습니다(「소득세법 시행령」 제154조제8항제1호) — 멸실일을 입력하면 합산합니다.",
    }];
  }
  if (!selfRebuildAggregation(input) || !(relevance?.selfRebuildReferenceDateDecides?.() ?? true)) return [];
  return [{
    id: SELF_REBUILD_REFERENCE_DATE_ID,
    reason:
      "헐기 전 주택과 다시 지은 주택의 보유·거주기간을 합산하고 공사기간은 뺐습니다. 거주요건의 「취득 당시」는 헐기 전 주택 취득일로 보았습니다 — 자가 재건축에 대한 이 기준일의 직접 해석을 확인하지 못해 확인이 필요합니다.",
  }];
}

/** 원조합원 — 결론이 갈리는 미확정 쟁점만. 판정 엔진의 반사실이 없으면(겸용 — 통산 대상 아님) 내지 않는다. */
function memberRebuildNotice(input: Input, relevance?: SelfRebuildRelevance): { id: string; reason: string }[] {
  if (!selfRebuildAggregation(input)) return [];
  const out: { id: string; reason: string }[] = [];
  if (relevance?.selfRebuildReferenceDateDecides?.()) {
    out.push({
      id: SELF_REBUILD_REFERENCE_DATE_ID,
      reason:
        "원조합원 신축주택은 기존주택의 연장으로 보아 헐기 전 주택 취득일부터 공사기간을 포함해 보유기간을 세고, 거주요건의 「취득 당시」도 " +
        "헐기 전 주택 취득일로 보았습니다(「소득세법 시행령」 제154조제8항제1호). 그 사이에 조정대상지역으로 지정된 경우의 직접 해석을 확인하지 못해 확인이 필요합니다.",
    });
  }
  if (relevance?.memberRebuildTable2Decides?.()) {
    out.push({
      id: MEMBER_REBUILD_TABLE2_ID,
      reason:
        "원조합원 신축주택의 장기보유특별공제 표2 「거주기간 2년」 대상 판정에는 헐린 주택에서 거주한 기간을 더하지 않았습니다 — 청산금을 낸 원조합원의 " +
        "청산금 납부분은 신축주택에서 거주한 기간만으로 판정합니다(대법원 2025두34147). 청산금을 내지 않았거나 기존 건물분을 나눠 계산하려면 " +
        "1단계 자산 종류를 「재개발/재건축 APT」로 입력하세요 — 확인 필요.",
    });
  }
  if (relevance?.memberRebuildIncreasedLandDecides?.()) {
    out.push({
      id: MEMBER_REBUILD_INCREASED_LAND_ID,
      reason:
        "원조합원 신축주택의 보유기간은 부수토지를 포함해 헐기 전 주택 취득일부터 셌습니다. 청산금을 내고 부수토지 면적이 종전보다 늘었다면 늘어난 " +
        "부수토지는 사용검사필증 교부일(사실상 사용일·사용승인일)부터 계산한다는 재건축 해석(재산세과-3271)이 있고, 그 날부터 세면 보유요건에 " +
        "못 미칩니다. 부수토지가 늘었는지는 입력에 없어 세액에 반영하지 않았습니다 — 확인 필요.",
    });
  }
  return out;
}

/**
 * §155② 「상속개시 당시 보유한 주택」 × 자가 재건축 — 상속개시가 멸실일 ~ 사용승인일 전이면 헐기 전 날짜로 본 것을 알린다.
 * 상속개시가 멸실 전인 사안은 서면-2021-부동산-5845가 직접 정하고, 사용승인 뒤면 어느 날짜로 보아도 결론이 같다. 멸실일을 모르면 멸실 전인지
 * 확인할 수 없어 알린다. 「상속개시 당시 보유」 한정은 2013-02-15 이후 취득분부터라(`qualifiesAsInheritanceGeneralHouse`) 사용승인일이 그 전이어도 말하지 않는다.
 */
export function rebuildInheritedGapNotice(a: {
  houses: HouseInfo[] | undefined;
  sellingHouseId: string | undefined;
  /** 양도 주택의 「취득일」(사용승인일) */
  completionDate: Date;
  demolitionDate: Date | undefined;
  /** §155②③ 정본이 실제로 뺀 상속주택 */
  excludedHouses: ReadonlyArray<{ houseId: string; basis: "sole" | "co_inherited" }>;
}): { id: string; reason: string } | undefined {
  const start = a.houses?.find((h) => h.id === a.sellingHouseId)?.selfRebuildHouseAcquisitionDate;
  if (!start || !(start < a.completionDate) || a.completionDate < INHERITANCE_GENERAL_HOUSE_HELD_START) return undefined;
  const from = a.demolitionDate ?? start;
  const soleIds = new Set(a.excludedHouses.filter((e) => e.basis === "sole").map((e) => e.houseId));
  const during = a.houses!.some((h) => soleIds.has(h.id) && !!h.inheritedDate && h.inheritedDate >= from && h.inheritedDate < a.completionDate);
  if (!during) return undefined;
  const situation = a.demolitionDate
    ? "상속개시일이 헐기 전 주택을 멸실한 날부터 사용승인일 전까지여서"
    : "상속개시일이 헐기 전 주택을 멸실하기 전인지 확인되지 않은 상태에서";
  return {
    id: REBUILD_INHERITED_GAP_ID,
    reason:
      `${situation}, 「상속개시 당시 보유한 주택」을 헐기 전 주택 취득일로 판정해 상속주택을 주택 수에서 뺐습니다(${INHERITED_HOUSE.EXEMPTION_SOLE_BASIS}). ` +
      "서면-2021-부동산-5845는 상속받은 뒤에 일반주택을 헐고 다시 지은 사안이며, 공사 중에 상속이 개시된 경우를 직접 다룬 해석은 확인하지 못했습니다 — 확인 필요.",
  };
}
