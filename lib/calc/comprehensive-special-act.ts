/**
 * 조특법 1세대 1주택 의제 2종(§71의2② 인구감소지역 · §98의9② 준공후미분양) — ④ 본문 필드
 *
 * 요건 판정은 엔진 쪽 단일 소스 `specialActHouseIssue`. ⑧은 ④가 보내는 값 그대로를 넣어 Zod와 같은 판정을 낸다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { isSpecialActHouse, SPECIAL_ACT_REGIONS, type SpecialActRegion } from "@/lib/tax-engine/comprehensive-special-act-house";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

/** 유형별로 쓰는 요건 칸만 보낸다 */
export function specialActApiFields(p: PropertyEntry) {
  const type = p.section8para4Type;
  if (!isSpecialActHouse(type)) return {};
  const isDecline = type === "population_decline_71_2";
  return {
    specialActAcquisitionDate: p.specialActAcquisitionDate || undefined,
    specialActAcquisitionPrice: !isDecline && p.specialActAcquisitionPrice ? parseAmount(p.specialActAcquisitionPrice) : undefined,
    specialActAcquisitionStdPrice: isDecline && p.specialActAcquisitionStdPrice ? parseAmount(p.specialActAcquisitionStdPrice) : undefined,
    specialActRegion:
      isDecline && SPECIAL_ACT_REGIONS.includes(p.specialActRegion as SpecialActRegion) ? (p.specialActRegion as SpecialActRegion) : undefined,
    specialActDeclared: p.specialActDeclared === true,
  };
}
