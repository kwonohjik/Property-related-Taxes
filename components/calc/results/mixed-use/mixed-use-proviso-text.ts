/**
 * 겸용 표준 경로의 §97②2호 단서(나목 채택) 표시 문구 — 별개 취득·부담부증여 경로는 각자의 echo가 그린다.
 * 단서가 나목을 고르면 4개 파트의 취득가액은 0이고, 파트 필요경비 칸은 개산공제가 아니라 자본적지출·양도비의 몫이다.
 */
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";

type Proviso = NonNullable<MixedUseGainBreakdown["necessaryExpenseProviso"]>;
const fmt = (n: number) => n.toLocaleString("ko-KR");

export function standardProvisoDirect(m: MixedUseGainBreakdown | undefined): Proviso | undefined {
  if (!m || m.separateAcquisition || m.burdenedGift) return undefined;
  return m.necessaryExpenseProviso?.chosen === "direct" ? m.necessaryExpenseProviso : undefined;
}

export const provisoGainFormula = (p: Proviso) =>
  `(양도가액 - 필요경비) — 「소득세법」 §97②2호 단서: 환산취득가액 + 개산공제 ${fmt(p.estimatedSide)}보다 자본적지출·양도비(${fmt(p.directSide)})가 더 커서 이 금액만 필요경비로 합니다(환산취득가액은 빼지 않음)`;

export const provisoPartGainFormula = (transferPrice: number, expense: number) =>
  `양도가액 ${fmt(transferPrice)} - 필요경비 ${fmt(expense)} (자본적지출·양도비 중 이 부분 몫)`;

export const provisoAcqFormula = () =>
  "취득가액 0 — §97②2호 단서: 자본적지출·양도비를 필요경비로 하고 환산취득가액은 빼지 않습니다";

export const provisoExpenseFormula = (p: Proviso, amount: number) =>
  `자본적지출·양도비 ${fmt(amount)} — 환산취득가액 + 개산공제 ${fmt(p.estimatedSide)}보다 커서 이 금액만 필요경비로 합니다 (「소득세법」 §97②2호 단서)`;
