/**
 * substitute-group-id.ts — 대습상속인 그룹 ID·목록·라벨 · 수유자 ↔ 대습상속인 변환 공용 헬퍼
 *
 * SubstituteHeirPanel.tsx와 HeirComposition.tsx 양쪽에서 공용으로 사용.
 * single-source 원칙: `subst-` 컨벤션은 이 모듈에서만 정의.
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

let _nextSubstGroup = 1;

/**
 * 대습상속인 그룹 식별자 생성.
 * 같은 피대습자를 갈음하는 대습상속인들을 묶는 그룹 ID.
 * `subst-${Date.now()}-${n}` 컨벤션 — `generateHeirId()`(heir- 형식)과 명확히 구분.
 */
export function generateSubstituteGroupId(): string {
  return `subst-${Date.now()}-${_nextSubstGroup++}`;
}

/** 법률 제21454호(2026.3.17. 시행) — §1003② 개정. 부칙에 이 항의 적용례가 없어 상속개시일로 가른다. */
export const CIVIL_1003_2_DEATH_ONLY_FROM = "2026-03-17";

/** 대습상속인 「배우자」가 사망한 피대습자의 배우자만인가(종전은 결격자의 배우자 포함). 상속개시일 미입력이면 현행 문언. */
export function isSubstituteSpouseDeathOnly(deathDate?: string): boolean {
  return !deathDate || deathDate >= CIVIL_1003_2_DEATH_ONLY_FROM;
}

export interface SubstituteGroup {
  id: string;
  forRelation?: Heir["substituteForRelation"];
  ancestorName?: string;
}

/** 이미 입력된 대습 그룹 — 성명은 그룹 안에서 먼저 입력된 값 */
export function collectSubstituteGroups(heirs: readonly Heir[]): SubstituteGroup[] {
  const groups = new Map<string, SubstituteGroup>();
  for (const h of heirs) {
    if (!h.substituteGroupId) continue;
    const ancestorName = h.substituteAncestorName?.trim() || undefined;
    const prev = groups.get(h.substituteGroupId);
    if (!prev) groups.set(h.substituteGroupId, { id: h.substituteGroupId, forRelation: h.substituteForRelation, ancestorName });
    else if (!prev.ancestorName) prev.ancestorName = ancestorName;
  }
  return [...groups.values()];
}

/** @param index `collectSubstituteGroups` 순서 — 성명이 없을 때 번호로 부른다 */
export function substituteGroupLabel(g: SubstituteGroup, index: number): string {
  const who = g.forRelation === "sibling" ? "형제자매" : "자녀";
  return g.ancestorName ? `故 ${g.ancestorName} 갈음 (사망 ${who})` : `대습 그룹 #${index + 1} · 사망 ${who}`;
}

/**
 * 세대생략 수유자(손자녀)를 대습상속인으로 바꾼다 — 사망·결격된 자녀를 갈음하는 직계비속(민법 §1001).
 * 대습상속인은 수유자가 아니라 상속인이라 법정상속분·배우자공제 한도·사전증여 10년 합산이 함께 걸린다. 이름·주민번호·생년월일·배분은 그대로 둔다.
 *
 * @param group 같은 사망 자녀를 갈음하는 기존 그룹 — 한 그룹이 피대습자의 상속분을 나눈다(민법 §1010②). 없으면 새 그룹.
 *   기존 그룹이 있는데 어느 쪽인지 모르면 부르지 말고 사용자에게 묻는다.
 */
export function toSubstituteHeir(heir: Heir, group?: SubstituteGroup): Heir {
  return {
    ...heir,
    relation: "other",
    isHeir: false, // 관계를 「기타」로 바꿀 때와 같은 기본값 — 대습 그룹이 있는 동안은 쓰이지 않는다
    isGenerationSkipBeneficiary: undefined,
    isMinorOverride: undefined,
    isSubstituteInheritance: undefined,
    legateeKinship: undefined,
    renounced: undefined,
    substituteGroupId: group?.id ?? generateSubstituteGroupId(),
    substituteForRelation: "child",
    substituteRole: "descendant",
    substituteAncestorName: group?.ancestorName,
    substituteFromLegatee: true,
  };
}

/**
 * 대습상속인을 끌 때의 patch — 수유자에서 바꾼 사람은 세대생략 수유자로 되돌린다(「기타」로 남으면 §27 할증이 조용히 빠진다).
 * 그 밖에 「상속인 여부」를 고른 적이 없으면 「기타」 추가와 같은 비상속인(false)으로 둔다 — 비워 두면 4순위 상속인으로 계산되고,
 * 저장 후 불러올 때만 false로 바뀐다(`migrateLegacyOtherHeirs`). 다시 켜면 대습 그룹이 있는 동안 이 값은 쓰이지 않는다.
 */
export function clearSubstitutePatch(heir: Heir): Partial<Heir> {
  return {
    substituteGroupId: undefined,
    substituteForRelation: undefined,
    substituteRole: undefined,
    substituteAncestorName: undefined,
    substituteFromLegatee: undefined,
    renounced: undefined,
    ...(heir.substituteFromLegatee
      ? { relation: "legatee" as const, isHeir: undefined, isGenerationSkipBeneficiary: true }
      : heir.isHeir === undefined
        ? { isHeir: false }
        : {}),
  };
}
