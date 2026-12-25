/**
 * 상속포기로 달라진 카드의 지위 — 1단계 표·편집 카드가 함께 쓴다. 판정은 엔진 `statutoryHeirIds` 하나로 한다.
 * 앞 순위 상속인이 있어 상속인이 아닌 카드의 안내는 `isLowerRankHeir`(prior-gift-donee-derive.ts)가 맡는다.
 */
import { isRenouncedHeir } from "@/lib/tax-engine/inheritance-legal-share";
import { isSubstituteLegatee } from "@/lib/tax-engine/inheritance-legal-share";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface HeirStatus {
  /** 표 배지 */
  badge: string;
  /** 편집 카드 안내 */
  notice?: string;
}

export function heirStatusOf(heir: Heir, heirs: readonly Heir[]): HeirStatus | null {
  if (!statutoryHeirIds(heirs).has(heir.id)) return null;
  if (isRenouncedHeir(heir)) return { badge: "상속포기" };
  if (heir.relation === "other" && heir.substituteGroupId == null && heirs.some((h) => h.relation === "child" && isRenouncedHeir(h)))
    return {
      badge: "상속인",
      notice:
        "자녀가 모두 상속을 포기해 상속인입니다. 손자녀를 이 카드로 넣으면 세대생략 할증(상증법 §27)이 빠집니다 — 손자녀이면 「관계 변경」에서 수유자로 바꾸고 「세대생략 할증 대상」을 켜세요.",
    };
  if (heir.relation !== "legatee" || isSubstituteLegatee(heir)) return null;
  return {
    badge: "상속인",
    notice:
      "자녀가 모두 상속을 포기해 손자녀가 상속인입니다(민법 §1000). 손자녀가 여러 명이면 모두 넣으세요. 세대생략 할증은 그대로 적용됩니다.",
  };
}
