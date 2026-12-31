/**
 * 대습상속(민법 §1001·§1003②) 입력 검증 — 800줄 정책으로 inheritance-validate.ts에서 분리.
 *
 * 결정-C: 대습 그룹(substituteGroupId 보유)의 원래순위·역할 미선택 차단(자동 안분 fallback 금지).
 * 설계: docs/02-design/features/inheritance-substitute-heir.ui.design.md §Validation
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isSubstituteLegatee } from "@/lib/tax-engine/inheritance-legal-share";
import { collectSubstituteGroups } from "@/lib/calc/substitute-group-id";

const rankUnselectedMessage = (h: Heir) =>
  `${h.name?.trim() || "대습상속인"} — 대습상속인의 원래순위(사망 자녀/형제)를 선택하세요`;

/** 피대습자 성명 비교용 — 빈칸·「故」 표기 차이는 같은 사람으로 본다. 성명이 없으면 알 수 없다 */
const ancestorKey = (name?: string) => name?.replace(/\s/g, "").replace(/^故/, "") || undefined;

/**
 * 같은 피대습자 성명이 대습 그룹 둘 이상으로 나뉘면 오류 문구. 그룹마다 한 순위를 따로 받아 몫이 달라진다
 * (순위가 다르면 한쪽 그룹의 법정상속분이 0).
 */
function sameAncestorSplitIssue(heirs: readonly Heir[]): string | null {
  const seen = new Set<string>();
  for (const g of collectSubstituteGroups(heirs)) {
    const key = ancestorKey(g.ancestorName);
    if (!key) continue;
    if (seen.has(key))
      return `피대습자 「${key}」의 대습 그룹이 둘 이상입니다. 같은 분이면 상속인 카드에서 한 그룹으로 묶고, 다른 분이면 성명을 구분해 입력하세요(민법 §1001).`;
    seen.add(key);
  }
  return null;
}

/** 대습 그룹 구성이 어긋난 입력(그룹 안 순위 혼합 → 같은 피대습자의 그룹 분리). ⑧은 빈칸을 `validateSubstituteHeirs`가 맡는다 */
export function substituteRankConflictIssue(heirs: readonly Heir[]): string | null {
  return substituteGroupRankMixedIssue(heirs) ?? sameAncestorSplitIssue(heirs);
}

/** 대습 원래순위 빈칸·어긋남 — ⑫·1단계 진행용. ⑧과 같은 문구·술어다 */
export function substituteRankIssue(heirs: readonly Heir[]): string | null {
  const unselected = heirs.find((h) => h.substituteGroupId != null && !h.substituteForRelation);
  return unselected ? rankUnselectedMessage(unselected) : substituteRankConflictIssue(heirs);
}

/**
 * 한 대습 그룹에 원래순위(자녀·형제자매)가 섞였으면 오류 문구.
 * 한 그룹은 한 사람의 순위에 갈음하므로(민법 §1001) 순위가 하나다. 섞인 채 계산하면 활성 순위 한쪽만 몫을 받고
 * 나머지 멤버의 법정상속분이 0이 된다. 순위 미선택 멤버는 「원래순위 선택」 문구가 맡는다.
 */
export function substituteGroupRankMixedIssue(heirs: readonly Heir[]): string | null {
  const members = new Map<string, Heir[]>();
  for (const h of heirs) {
    if (h.substituteGroupId == null || !h.substituteForRelation) continue;
    const list = members.get(h.substituteGroupId) ?? [];
    list.push(h);
    members.set(h.substituteGroupId, list);
  }
  for (const [groupId, list] of members) {
    if (new Set(list.map((h) => h.substituteForRelation)).size < 2) continue;
    const groups = collectSubstituteGroups(heirs);
    const index = groups.findIndex((g) => g.id === groupId);
    const ancestor = groups[index]?.ancestorName;
    const group = ancestor ? `대습 그룹(故 ${ancestor})` : index < 0 ? "대습 그룹" : `대습 그룹 #${index + 1}`;
    const ranks = list
      .map((h) => `${h.name?.trim() || "대습상속인"}: 사망한 ${h.substituteForRelation === "sibling" ? "형제자매" : "자녀"}`)
      .join(", ");
    return `${group}의 원래 상속순위가 섞여 있습니다 — ${ranks}. 한 그룹은 한 사람을 갈음하므로 같아야 합니다(민법 §1001). 상속인 카드에서 순위를 맞추고, 다른 분을 갈음하면 「+ 새 대습 그룹」을 고르세요.`;
  }
  return null;
}

export function validateSubstituteHeirs(heirs: Heir[]): string[] {
  const errors: string[] = [];
  const spouseRoleByGroup = new Map<string, number>();

  for (const h of heirs) {
    const label = h.name?.trim() || "대습상속인";
    // 수유자로 남은 대습상속인 — 법정상속분이 없어 배우자공제 한도·공제 종합한도가 틀린다(별지 제9호 리뷰 N-30)
    if (isSubstituteLegatee(h)) {
      errors.push(`${label} — 상속인 카드의 「대습상속」에서 대습상속인으로 바꾸세요 (민법 §1001)`);
    }
    if (h.substituteGroupId == null) continue;
    if (!h.substituteForRelation) {
      errors.push(rankUnselectedMessage(h));
    }
    if (!h.substituteRole) {
      errors.push(
        `${label} — 대습상속인의 역할(피대습자의 배우자/직계비속)을 선택하세요`,
      );
    }
    if (h.substituteRole === "spouse") {
      spouseRoleByGroup.set(
        h.substituteGroupId,
        (spouseRoleByGroup.get(h.substituteGroupId) ?? 0) + 1,
      );
    }
  }

  // §1003② 피대습자의 배우자는 1인 — 그룹당 spouse 역할 ≥2 차단
  for (const [, n] of spouseRoleByGroup) {
    if (n >= 2) {
      errors.push(
        "같은 대습 그룹에 피대습자의 배우자(며느리·사위)는 1인만 가능합니다",
      );
      break;
    }
  }

  return errors;
}
