/**
 * 목장용지 축종 입력의 ④ 전송형 · ⑧·⑫ 공용 게이트. 계획서: docs/00-pm/nbl-unapproved-building-and-pasture-area.plan.md §3.4
 *
 * «엔진이 기준면적을 읽는가»는 raw → ⑭ 매퍼 → 엔진 `pastureAreaIsRead`로 얻는다(자체 조건으로 근사하지 않는다 — 축산업 미영위 · 상속 3년 · 종중 · 사회복지법인등 경로는 기준면적을 읽지 않는다).
 * 엔진 입력을 만들 수 없으면 «읽지 않는다»로 접는다 — 날짜·면적 등 다른 규칙이 먼저 막는 입력이다. 기본 판정 규칙으로 돈다.
 */
import { parseDecimal } from "./number-parse";
import { buildNblEngineInput } from "./non-business-land-request";
import { pastureAreaIsRead } from "@/lib/tax-engine/non-business-land/pasture";
import { pastureLivestockIssue, type PastureLivestockIssue } from "@/lib/tax-engine/non-business-land/pasture-livestock";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";

interface PastureLivestockRaw {
  nblLandType?: string;
  nblPastureLivestockType?: string;
  nblPastureLivestockCount?: string;
  nblPastureExtraLivestock?: ReadonlyArray<{ livestockType?: string; livestockCount?: string }>;
  nblPastureCountUnavailable?: boolean;
}

function areaIsRead(raw: PastureLivestockRaw): boolean {
  try {
    const input = buildNblEngineInput(raw as unknown as Parameters<typeof buildNblEngineInput>[0]);
    return !!input && pastureAreaIsRead(input, DEFAULT_NON_BUSINESS_LAND_RULES);
  } catch {
    return false;
  }
}

/** raw(④ 전송형) 기준 첫 결함 — ⑧·⑫가 같은 함수·같은 문구를 쓴다. */
export function nblPastureLivestockIssueOf(raw: PastureLivestockRaw | undefined): PastureLivestockIssue | null {
  if (!raw || raw.nblLandType !== "pasture") return null;
  const count = (v: string | undefined) => (v ? parseDecimal(v) : undefined);
  const issue = pastureLivestockIssue(
    [
      { livestockType: raw.nblPastureLivestockType, livestockCount: count(raw.nblPastureLivestockCount) },
      ...(raw.nblPastureExtraLivestock ?? []).map((r) => ({ livestockType: r.livestockType, livestockCount: count(r.livestockCount) })),
    ],
    !!raw.nblPastureCountUnavailable,
  );
  return issue && areaIsRead(raw) ? issue : null;
}
