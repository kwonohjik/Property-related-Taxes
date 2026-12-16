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
 *
 * 「수증자 이름」(PR-2, 사용자 결정 2026-12-16): 수증자 미선택 자연인 일반 행이 2개 이상이면 같은 사람인지 알 수 없다 —
 *   - 그 행 모두 이름을 적어야 한다(같은 이름끼리 §53·§53의2 한도 통산 — `priorGiftDoneeKey`).
 *   - 같은 이름인데 관계·「상속인에게 증여」가 다르면 막는다(한 사람의 관계·상속인 여부는 하나다).
 *   - 그 행 모두 관계(직계비속이면 증여 당시 미성년 여부까지)를 요구한다 — 과세표준 직접 입력 행·§13 합산 기간 밖 행도
 *     같은 수증자 뒤 회차의 §53 한도를 쓰기 때문이다(엔진은 §13 필터 전 전체 목록에서 도출한다). 다만 이력에서 불러온 행의 관계는
 *     요구하지 않는다 — 관계를 고치면 이력 연결이 풀리고 기납부 증여세가 자동값으로 덮인다(남은 한계: 관계가 빈 이력 행은 묶음에서 빠진다).
 *   - 1개뿐이면 위 PR-1 규칙(과세표준 자동 도출·합산 기간 안 행만) 그대로다.
 */
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { isManualGeneralPriorGift } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { normalizeManualDoneeName } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { priorGiftDoneeKey } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

type ManualRow = Pick<
  PriorGift,
  | "doneeId"
  | "beneficiaryType"
  | "specialTreatmentType"
  | "giftTaxBase"
  | "doneeRelation"
  | "doneeWasMinorAtGift"
  | "giftDate"
  | "isHeir"
  | "manualDoneeName"
  | "sourceCalculationId"
>;

type ManualField = "doneeRelation" | "doneeWasMinorAtGift" | "manualDoneeName" | "isHeir";
type ManualIssue = { field: ManualField; message: string };

/** 수증자 미선택 자연인 일반 행 중 §53 공제를 엔진이 자동 도출하는 행인가 */
export function isManualAutoDeductionRow(g: ManualRow): boolean {
  return isManualGeneralPriorGift(g) && g.giftTaxBase === undefined;
}

export const MANUAL_RELATION_MISSING_MESSAGE =
  `수증자를 고르지 않은 행은 「수증인과의 관계」를 골라야 증여재산공제(${GIFT.GIFT_DEDUCTION})를 정할 수 있습니다 — ` +
  "수증자를 고르거나 관계를 선택하세요(친족이 아니면 「비친족」).";

export const MANUAL_MINOR_MISSING_MESSAGE =
  `증여 당시 수증자가 미성년이었는지 고르세요 — 직계존속으로부터 받은 증여의 증여재산공제(${GIFT.GIFT_DEDUCTION} 2호) 한도가 ` +
  "미성년 여부로 달라집니다.";

export const MANUAL_NAME_MISSING_MESSAGE =
  "수증자를 고르지 않은 행이 2개 이상이면 「수증자 이름」을 적으세요 — 같은 사람이 받은 회차끼리 " +
  `증여재산공제(${GIFT.GIFT_DEDUCTION}) 한도를 합쳐 계산합니다(같은 사람은 같은 이름, 동명이인은 구별되게).`;

export function manualNameRelationConflictMessage(name: string): string {
  return `같은 수증자 이름(「${name}」)인데 「수증인과의 관계」가 다릅니다 — 한 사람의 관계는 하나입니다. 관계를 맞추거나, 다른 사람이면 이름을 구별되게 적으세요.`;
}

export function manualNameHeirConflictMessage(name: string): string {
  return `같은 수증자 이름(「${name}」)인데 「상속인에게 증여」가 다릅니다 — 한 사람의 상속인 여부는 하나입니다. 맞추거나, 다른 사람이면 이름을 구별되게 적으세요.`;
}

/** 수증자 미선택 자연인 일반 행이 2개 이상인가 — 이름 필수·관계 확대 요구의 조건 */
export function manualDoneeNameRequired(gifts: readonly ManualRow[]): boolean {
  return gifts.filter(isManualGeneralPriorGift).length >= 2;
}

/** i번째 행의 이름 이슈 — 이름 누락, 같은 이름 행과 관계·상속인 여부 충돌 */
function nameIssueAt(gifts: readonly ManualRow[], i: number): ManualIssue | null {
  const g = gifts[i];
  if (!isManualGeneralPriorGift(g) || !manualDoneeNameRequired(gifts)) return null;
  if (!normalizeManualDoneeName(g.manualDoneeName)) return { field: "manualDoneeName", message: MANUAL_NAME_MISSING_MESSAGE };
  const key = priorGiftDoneeKey(g);
  const peers = gifts.filter((o, j) => j !== i && priorGiftDoneeKey(o) === key);
  const name = g.manualDoneeName!.trim();
  if (g.doneeRelation !== undefined && peers.some((o) => o.doneeRelation !== undefined && o.doneeRelation !== g.doneeRelation))
    return { field: "doneeRelation", message: manualNameRelationConflictMessage(name) };
  if (peers.some((o) => Boolean(o.isHeir) !== Boolean(g.isHeir)))
    return { field: "isHeir", message: manualNameHeirConflictMessage(name) };
  return null;
}

/** i번째 행의 관계·미성년 이슈 */
function relationIssueAt(gifts: readonly ManualRow[], i: number, deathDate: string | undefined): ManualIssue | null {
  const g = gifts[i];
  if (!isManualGeneralPriorGift(g)) return null;
  if (manualDoneeNameRequired(gifts)) {
    // 같은 수증자 뒤 회차의 한도를 쓸 수 있는 행 — 과세표준 직접 입력·기간 밖도 묻는다(이력 행의 관계는 묻지 않는다 — 머리 주석)
    if (g.doneeRelation === undefined)
      return g.sourceCalculationId ? null : { field: "doneeRelation", message: MANUAL_RELATION_MISSING_MESSAGE };
  } else {
    if (g.giftTaxBase !== undefined) return null;
    // 합산 기간 밖 행 — 증여일·상속개시일이 다 있을 때만 판정(공란은 다른 검사가 막는다)
    if (deathDate && g.giftDate && !isWithin13Cutoff(g as PriorGift, deathDate)) return null;
    if (g.doneeRelation === undefined) return { field: "doneeRelation", message: MANUAL_RELATION_MISSING_MESSAGE };
  }
  if (g.doneeRelation === "lineal_descendant" && g.doneeWasMinorAtGift === undefined)
    return { field: "doneeWasMinorAtGift", message: MANUAL_MINOR_MISSING_MESSAGE };
  return null;
}

/** 사전증여 i번째 회차의 차단 이슈 전부(이름 → 관계·미성년) — ⑫(회차 경로)·단계 오류용 */
export function inheritanceManualPriorGiftIssuesAt(
  gifts: readonly ManualRow[],
  i: number,
  deathDate: string | undefined,
): ManualIssue[] {
  return [nameIssueAt(gifts, i), relationIssueAt(gifts, i, deathDate)].filter((x): x is ManualIssue => x !== null);
}

/** 화면 — 이 행에서 증여 당시 미성년 여부를 골라야 계산되는가(안내 문구용, ⑧과 같은 술어) */
export function isManualMinorAnswerRequired(gifts: readonly ManualRow[], i: number, deathDate: string | undefined): boolean {
  const g = gifts[i];
  if (g.doneeRelation !== "lineal_descendant") return false;
  return relationIssueAt(gifts.map((x, j) => (j === i ? { ...x, doneeWasMinorAtGift: undefined } : x)), i, deathDate) !== null;
}

/** 사전증여 목록(⑧) — 첫 위반 회차를 「사전증여 N: …」으로 */
export function inheritanceManualPriorGiftsError(gifts: readonly ManualRow[], deathDate: string | undefined): string | null {
  for (let i = 0; i < gifts.length; i++) {
    const [iss] = inheritanceManualPriorGiftIssuesAt(gifts, i, deathDate);
    if (iss) return `사전증여 ${i + 1}: ${iss.message}`;
  }
  return null;
}
