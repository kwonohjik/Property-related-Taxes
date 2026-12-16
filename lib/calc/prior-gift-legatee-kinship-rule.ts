/**
 * 상속세 사전증여 — 수증자가 「피상속인과의 관계」를 고르지 않은 수유자인 행 차단 (⑧·⑫·⑤ 단일 소스, 사용자 결정 2026-12-16)
 *
 * 증여재산공제(상증법 §53)는 증여자와 수증자의 관계로 정한다. 수유자(relation "legatee")는 그 관계가 relation에 드러나지 않아
 * 세대생략 토글(직계비속)이나 `legateeKinship`으로 받는다(`deriveDoneeRelationFromHeir`). 둘 다 없으면 공제를 정할 수 없다 —
 * 자동으로 0(친족 아님)이나 1천만원(기타 친족)으로 두지 않고 막는다(자동 fallback 금지).
 * 이 수유자를 수증자로 고른 사전증여 행이 있을 때만 막는다(사전증여가 없으면 관계가 계산에 쓰이지 않는다).
 * 계부모·의붓자녀를 고른 수유자의 2010.1.1. 전 증여도 막는다 — 그 증여에는 §53 2호·3호 괄호가 없다(사람 단위 값이라 행마다 다르게 도출하지 않는다).
 */
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

type KinshipHeir = Pick<Heir, "relation" | "isGenerationSkipBeneficiary" | "legateeKinship">;
type KinshipDoneeHeir = KinshipHeir & Pick<Heir, "id" | "name">;

/** 피상속인과의 관계가 필요한데 비어 있는 수유자인가 (법인은 §53 대상이 아니라 제외) */
export function isLegateeKinshipMissing(h: KinshipHeir): boolean {
  return h.relation === "legatee" && h.isGenerationSkipBeneficiary !== true && h.legateeKinship === undefined;
}

/** 차단 문구 — 이름이 없으면 「수유자」 */
export function legateeKinshipMissingMessage(name: string | undefined): string {
  return (
    `수증자 「${name?.trim() || "수유자"}」의 피상속인과의 관계를 1단계 「피상속인·상속인」의 수유자 카드에서 고르세요 — ` +
    `사전증여 증여재산공제(${GIFT.GIFT_DEDUCTION})가 그 관계(직계존속·기타 친족·친족 아님)로 정해집니다.`
  );
}

/**
 * §53 2호·3호 괄호(계부모·의붓자녀 — 「수증자의 직계존속과 혼인 중인 배우자」·「수증자와 혼인 중인 배우자의 직계비속」)는
 * 2010.1.1. 시행 개정으로 들어왔고 그 뒤 증여받는 분부터 적용한다(같은 개정 부칙 제2조 — KoreanLaw 2009.1.1.·2010.1.1. 시행본 대조).
 * 그 전 증여에서 계부모·의붓자녀는 인척이라 기타 친족 공제다.
 */
export const STEP_RELATIVE_53_FROM = "2010-01-01";

/** 차단 문구 — 계부모·의붓자녀를 고른 수유자의 2010.1.1. 전 증여 */
export function legateeStepKinshipBefore2010Message(name: string | undefined): string {
  return (
    `수증자 「${name?.trim() || "수유자"}」(계부·계모 또는 의붓자녀)의 2010. 1. 1. 전 증여는 직계존비속 공제 대상이 아닙니다 — ` +
    `계부모·의붓자녀를 직계존비속에 넣는 ${GIFT.GIFT_DEDUCTION} 2호·3호 괄호는 2010. 1. 1. 이후 증여분부터 적용됩니다. ` +
    `1단계 수유자 카드에서 「기타 친족」을 고르세요.`
  );
}

/** 사전증여 1회차 — 수증자가 관계 미입력 수유자(또는 2010.1.1. 전 증여의 계부모·의붓자녀)면 차단 문구. 수증자 미선택·없는 id는 이 규칙 밖(validateHeirReferences가 막는다) */
export function inheritancePriorGiftLegateeKinshipIssue(
  gift: { doneeId?: string; giftDate?: string },
  heirs: readonly KinshipDoneeHeir[],
): string | null {
  if (!gift.doneeId) return null;
  const heir = heirs.find((h) => h.id === gift.doneeId);
  if (!heir) return null;
  if (isLegateeKinshipMissing(heir)) return legateeKinshipMissingMessage(heir.name);
  const step = heir.legateeKinship === "stepparent" || heir.legateeKinship === "stepchild";
  if (heir.relation === "legatee" && heir.isGenerationSkipBeneficiary !== true && step && gift.giftDate && gift.giftDate < STEP_RELATIVE_53_FROM)
    return legateeStepKinshipBefore2010Message(heir.name);
  return null;
}

/** 사전증여 목록(⑧) — 첫 위반 회차를 「사전증여 N: …」으로. ⑫는 회차 경로마다 같은 문구 */
export function inheritancePriorGiftsLegateeKinshipError(
  gifts: readonly { doneeId?: string; giftDate?: string }[],
  heirs: readonly KinshipDoneeHeir[],
): string | null {
  for (let i = 0; i < gifts.length; i++) {
    const m = inheritancePriorGiftLegateeKinshipIssue(gifts[i], heirs);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}
