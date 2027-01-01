/** ⑭ 목장용지 raw → `PastureUsage` — `form-mapper-helpers.ts`에서 분리(800줄 정책). */
import { asArray, asBool, asString, mapBusinessUsePeriods } from "./form-mapper-helpers";
import type { PastureUsage } from "./land-usage.types";
import type { NblBusinessUsePeriod } from "./form-mapper-helpers";
import type { LandType } from "./types";

type ParseDate = (s: string) => Date | undefined;
type ParseNumber = (s: string) => number | undefined;

export function buildPasture(
  a: Record<string, unknown>,
  landType: LandType,
  parseDate: ParseDate,
  parseNumber: ParseNumber,
  inheritanceStartDate: Date | undefined,
): PastureUsage | undefined {
  if (landType !== "pasture") return undefined;
  const extra = asArray<Record<string, unknown>>(a.nblPastureExtraLivestock);
  return {
    isLivestockOperator: asBool(a.nblPastureIsLivestockOperator),
    livestockType:       asString(a.nblPastureLivestockType) || undefined,
    hasFacility:         asBool(a.nblPastureHasFacility),
    hasGrassland:        asBool(a.nblPastureHasGrassland),
    hasFodder:           asBool(a.nblPastureHasFodder),
    livestockCount:      parseNumber(asString(a.nblPastureLivestockCount)),
    // 추가 축종 — 불완전 행도 버리지 않는다(엔진이 일부만 더하지 않고 고지한다). 없으면 키 없음 = 종전과 같다.
    ...(extra.length > 0
      ? {
          extraLivestock: extra.map((r) => ({
            livestockType: asString(r.livestockType) || undefined,
            livestockCount: parseNumber(asString(r.livestockCount)),
            hasFacility: asBool(r.hasFacility),
            hasGrassland: asBool(r.hasGrassland),
            hasFodder: asBool(r.hasFodder),
          })),
        }
      : {}),
    ...(asBool(a.nblPastureCountUnavailable) ? { livestockCountUnavailable: true } : {}),
    livestockPeriods:    mapBusinessUsePeriods(asArray<NblBusinessUsePeriod>(a.nblPastureLivestockPeriods), parseDate),
    inheritanceDate:     inheritanceStartDate,
    isSpecialOrgUse:     asBool(a.nblPastureIsSpecialOrgUse),
  };
}
