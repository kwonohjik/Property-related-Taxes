/**
 * 대습상속(민법 §1001·§1003②) 입력 검증 — 800줄 정책으로 inheritance-validate.ts에서 분리.
 *
 * 결정-C: 대습 그룹(substituteGroupId 보유)의 원래순위·역할 미선택 차단(자동 안분 fallback 금지).
 * 설계: docs/02-design/features/inheritance-substitute-heir.ui.design.md §Validation
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isSubstituteLegatee } from "@/lib/tax-engine/inheritance-legal-share";
import { collectSubstituteGroups } from "@/lib/calc/substitute-group-id";

/**
 * 한 대습 그룹에 원래순위(자녀·형제자매)가 섞였으면 오류 문구 — ⑧·⑫·단계 진행이 같은 술어를 쓴다.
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
      errors.push(`${label} — 대습상속인의 원래순위(사망 자녀/형제)를 선택하세요`);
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
