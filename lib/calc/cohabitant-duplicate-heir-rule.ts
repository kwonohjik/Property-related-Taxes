/**
 * 동거가족(상증령 §18①)에 상속인을 다시 넣었는가 — ⑧·1단계 진행·⑫ 공용.
 *
 * 인적공제(§20①2호~4호)는 상속인과 동거가족을 이어 붙여 세므로(`calcPersonalDeductions`) 같은 사람이면 두 번 공제된다.
 * 생년월일이 같고, 성명이 같거나 어느 한쪽이 비어 있으면 같은 사람으로 본다(사용자 결정 2026-12-28). 빈 생년월일끼리는 같다고 보지 않는다.
 * 비교 대상은 상속인으로 세는 카드(`statutoryHeirIds`)뿐이다 — 후순위 친족·수유자를 동거가족에 넣는 것은 정상 입력이다.
 * 관계 값은 보지 않는다(대습 손자녀 카드는 「기타」, 동거가족은 직계비속).
 */
import { withResidentNumberIdentity } from "@/lib/calc/heir-birth-date";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { normalizeManualDoneeName } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { INH } from "@/lib/tax-engine/legal-codes";
import type { CohabitantDependent, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const quoted = (name: string | undefined) => (name?.trim() ? ` 「${name.trim()}」` : "");

export function duplicateCohabitantIssues(
  heirs: readonly Heir[],
  cohabitantDependents: readonly CohabitantDependent[] | undefined,
): { index: number; message: string }[] {
  if (!cohabitantDependents?.length) return [];
  const ids = statutoryHeirIds(heirs);
  const counted = heirs.map((h, i) => ({ h: withResidentNumberIdentity(h), i })).filter(({ h }) => ids.has(h.id));
  return cohabitantDependents.flatMap((d, index) => {
    const depName = normalizeManualDoneeName(d.name);
    const same = counted.find(({ h }) => {
      if (!d.birthDate || h.birthDate !== d.birthDate) return false;
      const heirName = normalizeManualDoneeName(h.name);
      return !depName || !heirName || depName === heirName;
    });
    if (!same) return [];
    return [
      {
        index,
        message: `동거가족 ${index + 1}번${quoted(d.name)}, 상속인 ${same.i + 1}번${quoted(same.h.name)}: 생년월일이 같아 같은 사람으로 봅니다. 같은 사람이면 동거가족에서 지우세요(인적공제는 상속인으로 한 번만 계산합니다). 다른 사람이면 양쪽에 서로 다른 성명을 입력하세요. (${INH.PERSONAL_DEDUCTION}①)`,
      },
    ];
  });
}
