/**
 * 상속포기 「확인 필요」 고지 — 결과 「주의 사항」·1단계 상속인 카드가 함께 쓴다. 계산을 바꾸지 않는다.
 */
import { computeLegalShares, isRenouncedHeir } from "../inheritance-legal-share";
import { INH } from "../legal-codes";
import type { Heir } from "../types/inheritance-gift.types";

export const SUBSTITUTE_PARTIAL_RENOUNCE_NOTICE =
  "대습상속인 일부의 상속포기 — 포기한 몫은 같은 대습 그룹의 다른 상속인이 나눠 받는 것으로 계산했습니다(민법 §1010②). 직접 다룬 판례는 찾지 못했습니다(확인 필요).";

export const SUBSTITUTE_RENOUNCE_SPOUSE_SOLE_NOTICE =
  "자녀와 대습상속인이 모두 상속을 포기해 배우자를 단독상속인으로 계산했습니다(대법원 2020그42 취지). 대습상속인이 포기한 경우를 직접 다룬 판례는 찾지 못했습니다(확인 필요).";

export const SUBSTITUTE_RENOUNCE_SKIP_SURCHARGE_NOTICE =
  `상속을 포기한 대습상속인(자녀를 갈음한 손자녀)이 유증·사인증여 등으로 재산을 받았으면, 그 재산의 세대생략 할증(${INH.GENERATION_SKIP})은 계산에 반영하지 않았습니다(확인 필요).`;

export const ASCENDANT_RENOUNCE_SPOUSE_SOLE_NOTICE =
  "가까운 촌수의 직계존속이 모두 상속을 포기해 배우자를 단독상속인으로 계산했습니다(대법원 2020그42 취지). 직계존속의 상속포기를 직접 다룬 판례는 확인하지 못했습니다(확인 필요).";

/** 지분이 배우자 1명뿐인데 1순위 카드가 없고 포기하지 않은 직계존속이 남아 있다 — 가까운 촌수가 모두 포기한 경우뿐이다 */
function ascendantRenouncedToSpouse(heirs: readonly Heir[]): boolean {
  const ascendants = heirs.filter((h) => h.relation === "lineal_ascendant" && h.substituteGroupId == null);
  if (!ascendants.some(isRenouncedHeir) || !ascendants.some((h) => !isRenouncedHeir(h))) return false;
  if (heirs.some((h) => h.relation === "child" || h.substituteForRelation === "child")) return false;
  const { shares } = computeLegalShares([...heirs]);
  return shares.length === 1 && heirs.find((h) => h.id === shares[0].heirId)?.relation === "spouse";
}

export function renunciationNotices(heirs: readonly Heir[]): string[] {
  const notices: string[] = [];
  if (ascendantRenouncedToSpouse(heirs)) notices.push(ASCENDANT_RENOUNCE_SPOUSE_SOLE_NOTICE);
  const substitutes = heirs.filter((h) => h.substituteGroupId != null);
  if (!substitutes.some(isRenouncedHeir)) return notices;
  const partial = substitutes.some(
    (h) => isRenouncedHeir(h) && substitutes.some((o) => o.substituteGroupId === h.substituteGroupId && !isRenouncedHeir(o)),
  );
  if (partial) notices.push(SUBSTITUTE_PARTIAL_RENOUNCE_NOTICE);
  const { shares } = computeLegalShares([...heirs]);
  const spouseOnly = shares.length === 1 && heirs.find((h) => h.id === shares[0].heirId)?.relation === "spouse";
  const childSideRenounced = substitutes.some((h) => h.substituteForRelation === "child" && isRenouncedHeir(h));
  if (spouseOnly && childSideRenounced) notices.push(SUBSTITUTE_RENOUNCE_SPOUSE_SOLE_NOTICE);
  // §27 후보는 「세대생략 할증 대상」 표시로만 고르고 대습 카드에는 그 칸이 없다. 대습상속이 아니게 된 유증에 §27 단서가 미치는지 해석례 미확인
  const renouncedGrandchild = substitutes.some(
    (h) => h.substituteForRelation === "child" && h.substituteRole === "descendant" && isRenouncedHeir(h),
  );
  if (renouncedGrandchild) notices.push(SUBSTITUTE_RENOUNCE_SKIP_SURCHARGE_NOTICE);
  return notices;
}
