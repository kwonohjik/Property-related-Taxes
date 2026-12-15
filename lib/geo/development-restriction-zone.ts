/**
 * 토지이용계획 속성(V-World NED `getLandUseAttr`)의 「개발제한구역」 행 → 필지와 구역의 관계 판정.
 *
 * 행마다 `prposAreaDstrcCodeNm`(지역·지구명)과 `cnflcAtNm`(포함·저촉·접함)이 온다(2026-12-15 실측).
 * - 포함: 데이터 레이어 점조회(`LT_C_UD801`)도 구역 안으로 잡았다.
 * - 접함: 구역에 맞닿아 있을 뿐 — 점조회는 잡지 않았다.
 * - 저촉(抵觸): 해당 토지의 **일부가 구역 지정 범위와 겹친다**는 뜻으로 쓴다 — 사용자 결정(2026-12-15). 법령에는 포함·저촉·접합의 정의가 없다
 *   (토지이용규제 기본법 §2·§10·시행령 §9·시행규칙 §2·별지 제2호서식 · 개발제한구역법 §2 실독). 점조회가 놓친 필지가 있었다(신원동 280).
 *   겹침 정도는 알 수 없어 토지 전체를 구역 안으로 볼지는 정하지 않고 확인 필요로 올린다.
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
