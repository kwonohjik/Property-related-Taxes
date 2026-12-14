/**
 * 토지이용계획 속성(V-World NED `getLandUseAttr`)의 「개발제한구역」 행 → 필지와 구역의 관계 판정.
 *
 * 행마다 `prposAreaDstrcCodeNm`(지역·지구명)과 `cnflcAtNm`(포함·저촉·접함)이 온다(2026-12-15 실측).
 * - 포함: 데이터 레이어 점조회(`LT_C_UD801`)도 구역 안으로 잡았다.
 * - 접함: 구역에 맞닿아 있을 뿐 — 점조회는 잡지 않았다.
 * - 저촉: 점조회가 놓친 필지가 있었다(신원동 280). 정의는 공식 자료로 확인하지 못했다 — 안 판정하고 확인 필요로 올린다.
 *
 * ⚠️ 현재 시점 자료 한 장이다. 양도일 당시의 지정·해제 상태는 알 수 없다.
 */

export type DevelopmentRestrictionRelation = "inside" | "partial" | "adjacent" | "unknown" | "none";

export interface LandUseAttrRow {
  prposAreaDstrcCodeNm?: string;
  cnflcAtNm?: string;
  lastUpdtDt?: string;
}

const NAME = "개발제한구역";

function relationOfRow(row: LandUseAttrRow): DevelopmentRestrictionRelation {
  const c = (row.cnflcAtNm ?? "").trim();
  if (c === "포함") return "inside";
  if (c === "저촉") return "partial";
  if (c === "접함" || c === "접합") return "adjacent";
  return "unknown";
}

/** 같은 구역이 여러 행으로 오면 가장 강한 관계를 택한다 — 포함 > 저촉 > 알 수 없음 > 접함. 행이 없으면 none. */
const STRENGTH: Record<DevelopmentRestrictionRelation, number> = {
  inside: 4,
  partial: 3,
  unknown: 2,
  adjacent: 1,
  none: 0,
};

export function classifyDevelopmentRestriction(rows: readonly LandUseAttrRow[]): {
  relation: DevelopmentRestrictionRelation;
  updatedAt?: string;
} {
  let best: DevelopmentRestrictionRelation = "none";
  let updatedAt: string | undefined;
  for (const row of rows) {
    if ((row.prposAreaDstrcCodeNm ?? "").trim() !== NAME) continue;
    const r = relationOfRow(row);
    if (STRENGTH[r] > STRENGTH[best]) {
      best = r;
      updatedAt = row.lastUpdtDt;
    }
  }
  return { relation: best, updatedAt };
}
