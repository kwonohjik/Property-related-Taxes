/**
 * 상속세 사전증여 — 수증자를 고르지 않은 행(수동 경로)의 §53 입력 차단 (⑧·⑫·단계 오류 단일 소스, 사용자 결정 2026-12-16)
 *
 * 수증자(doneeId)를 고르지 않으면 엔진은 그 행의 증여재산공제(상증법 §53)를 행에 적은 관계(doneeRelation)와
 * 「증여 당시 미성년」 표지(doneeWasMinorAtGift)로만 정한다. 둘 다 고르지 않은 채 두면 종전에는
 *   - 관계 미선택 → 공제 0(비친족과 같은 결과)
 *   - 직계비속 행의 미성년 미선택 → 성년(§53 2호 본문 한도)
 * 으로 조용히 계산됐다. 어느 쪽이 결정세액을 낮추는지는 §28 증여세액공제·§24 3호 한도 중 어느 것이 결과를 정하느냐에 따라
 * 갈린다(2026-12-16 실측 — 1억 단건 성년 기본 +2,910,000원, 한도가 걸리면 0원) — 그래서 한쪽을 기본값으로 두지 않고 막는다.
 *
 * 대상 행: 수증자 미선택 · 영리법인 아님 · 조특법 특례 아님 · 과세표준 미입력(자동 도출 — 이력 행·직접 입력 행은 그 값을 쓴다)
 *   · §13 합산 기간 안(상속인 10년·비상속인 5년 — 밖이면 가산되지 않아 그 행의 §53이 세액에 쓰이지 않는다).
 * 수증자를 고른 행은 상속인 카드(생년월일·관계)에서 도출하므로 이 규칙 밖이다.
 */
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

type ManualRow = Pick<
  PriorGift,
  "doneeId" | "beneficiaryType" | "specialTreatmentType" | "giftTaxBase" | "doneeRelation" | "doneeWasMinorAtGift" | "giftDate" | "isHeir"
>;

/** 수증자 미선택 자연인 일반 행 중 §53 공제를 엔진이 자동 도출하는 행인가 */
export function isManualAutoDeductionRow(g: ManualRow): boolean {
  return !g.doneeId && g.beneficiaryType !== "corporate" && !g.specialTreatmentType && g.giftTaxBase === undefined;
}

export const MANUAL_RELATION_MISSING_MESSAGE =
  `수증자를 고르지 않은 행은 「수증인과의 관계」를 골라야 증여재산공제(${GIFT.GIFT_DEDUCTION})를 정할 수 있습니다 — ` +
  "수증자를 고르거나 관계를 선택하세요(친족이 아니면 「비친족」).";

export const MANUAL_MINOR_MISSING_MESSAGE =
  `증여 당시 수증자가 미성년이었는지 고르세요 — 직계존속으로부터 받은 증여의 증여재산공제(${GIFT.GIFT_DEDUCTION} 2호) 한도가 ` +
  "미성년 여부로 달라집니다.";

/** 사전증여 1회차 — 차단 문구와 그 칸(⑫ 경로용). 해당 없으면 null */
export function inheritanceManualPriorGiftIssue(
  g: ManualRow,
  deathDate: string | undefined,
): { field: "doneeRelation" | "doneeWasMinorAtGift"; message: string } | null {
  if (!isManualAutoDeductionRow(g)) return null;
  // 합산 기간 밖 행 — 증여일·상속개시일이 다 있을 때만 판정(공란은 다른 검사가 막는다)
  if (deathDate && g.giftDate && !isWithin13Cutoff(g as PriorGift, deathDate)) return null;
  if (g.doneeRelation === undefined) return { field: "doneeRelation", message: MANUAL_RELATION_MISSING_MESSAGE };
  if (g.doneeRelation === "lineal_descendant" && g.doneeWasMinorAtGift === undefined)
    return { field: "doneeWasMinorAtGift", message: MANUAL_MINOR_MISSING_MESSAGE };
  return null;
}

/** 사전증여 목록(⑧·단계 오류) — 첫 위반 회차를 「사전증여 N: …」으로 */
export function inheritanceManualPriorGiftsError(gifts: readonly ManualRow[], deathDate: string | undefined): string | null {
  for (let i = 0; i < gifts.length; i++) {
    const iss = inheritanceManualPriorGiftIssue(gifts[i], deathDate);
    if (iss) return `사전증여 ${i + 1}: ${iss.message}`;
  }
  return null;
}
