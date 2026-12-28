/**
 * 「소득세법 시행령」 제154조제8항제1호 — 거주하거나 보유하는 중에 소실·무너짐·노후 등으로 멸실되어 재건축한 주택은
 * 멸실된 주택과 재건축한 주택의 거주기간·보유기간을 통산한다. 공사기간은 넣지 않는다
 * (재일01254-539 · 재일01254-1502 · 양도소득세 집행기준 89-154-26 「소실·노후 등으로 재건축한 경우」).
 *
 * 재개발·재건축 원조합원(도시정비법)은 여기가 아니라 `redev-apt-judgment-input.ts`가 다룬다 — 그쪽은 공사기간을 넣는다.
 * 양도 주택의 「취득일」은 재건축 주택의 사용승인일이다(세율·장기보유특별공제는 그대로 그 날 기준).
 */
import { addDays, differenceInDays } from "../utc-date";
import { maxPriorResidenceMonthsBetween } from "./gift-household-basis";

export interface SelfRebuiltHouseFact {
  /** 헐기 전 주택 취득일 */
  previousAcquisitionDate: Date;
  /** 헐린 주택의 멸실일 — 없으면 통산하지 않는다(모름 = 혜택 불성립 · 확인 필요) */
  demolitionDate?: Date;
  /** 헐린 주택에서 거주한 개월 */
  previousResidenceMonths?: number;
  /** 고지 게이트의 반사실 판정 전용 — 거주요건의 「취득 당시」를 새 주택 취득일로 읽는다. 입력 경로는 없다. */
  referenceDateReading?: "rebuilt";
}

export const SELF_REBUILD_DEMOLITION_MISSING_ID = "154-8-1-self-rebuild-demolition-date-missing";
export const SELF_REBUILD_REFERENCE_DATE_ID = "154-8-1-self-rebuild-residence-reference-date-unverified";

interface Input {
  selfRebuiltHouse?: SelfRebuiltHouseFact;
  acquisitionDate: Date;
}

/** 통산이 성립하는 사실 — 헐기 전 취득일 ≤ 멸실일 ≤ 재건축 주택 취득일. */
export function selfRebuildAggregation(input: Input) {
  const f = input.selfRebuiltHouse;
  if (!f?.demolitionDate) return undefined;
  const { previousAcquisitionDate: from, demolitionDate: to } = f;
  if (from > to || to > input.acquisitionDate) return undefined;
  return {
    previousAcquisitionDate: from,
    /** 거주요건의 「취득 당시」 기준일 */
    residenceReferenceDate: f.referenceDateReading === "rebuilt" ? input.acquisitionDate : from,
    /** 보유기간 기산일 — 재건축 주택 취득일에서 헐린 주택 보유 일수만큼 앞당긴다(공사기간 제외) */
    holdingStart: addDays(input.acquisitionDate, -differenceInDays(to, from)),
    residenceMonths: Math.min(Math.max(0, f.previousResidenceMonths ?? 0), maxPriorResidenceMonthsBetween(from, to)),
  };
}

/**
 * 나중 취득 부수토지(G-3 · F-13)의 보유 — 통산은 「멸실된 주택과 재건축한 주택」의 기간이라 헐기 전 주택을 산 **뒤**에 산 토지까지 넓히지 않는다.
 * 그 토지는 취득일부터 세고, 주택이 없던 공사기간(멸실일 ~ 새 주택 취득일)을 뺀다.
 */
export interface RebuildLandTerms {
  houseStart: Date;
  construction?: { from: Date; to: Date };
}

export function rebuildLandTerms(input: Input): RebuildLandTerms | undefined {
  const a = selfRebuildAggregation(input);
  if (!a) return undefined;
  return { houseStart: a.previousAcquisitionDate, construction: { from: input.selfRebuiltHouse!.demolitionDate!, to: input.acquisitionDate } };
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
}

/** 확인 필요 고지 — 멸실일 미입력, 또는 거주요건 기준일 선택이 결론을 가르는 통산. */
export function selfRebuildNotice(input: Input, relevance?: SelfRebuildRelevance): { id: string; reason: string }[] {
  const f = input.selfRebuiltHouse;
  if (!f) return [];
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
