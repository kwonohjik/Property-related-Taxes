/**
 * 재개발·재건축(§166) 양도비의 인가 전·후 귀속.
 *
 * 「소득세법 시행령」 §166①은 인가 전·후 산식 모두에 「소득세법」 §97①2·3호 필요경비 항을 두지만, 양도비를 나누는 비율은 정하지 않았다.
 *
 * - **실지거래가액(개산공제 없음)**: 양도비는 신축주택·입주권을 양도할 때 드는 비용이므로 **전액 인가 후 분**이다
 *   (2026-12-23 사용자 결정 — 교재 사례 45 정답 장기보유특별공제 76,619,368과 원 단위 일치. 종전 평가액 비율 안분(Q-2)을 이 경우에 한해 뒤집었다).
 * - **개산공제 경로(§166③ 환산 · 부담부증여 기준시가 모드)**: 평가액 : (양도가액 − 평가액)으로 나눠 인가 전 몫은 `preApprovalExpenses`에 더한다.
 *   §166①의 택일(「§97①2·3호 또는 §163⑥」)로 개산공제가 쓰여 인가 전 몫은 공제되지 않는다(`preApprovalNecessaryExpense`).
 *   계획서 `docs/02-design/features/redev-total-transfer-expense.plan.md` Q-2 · 후속 B안 `redev-estimated-expense-lump-only.plan.md`.
 *   양도가액이 평가액 이하면 인가 후 몫이 없어 전액 인가 전 분이다.
 * - 승계조합원은 인가 전 분이 없고, 청산금 수령분 단독 신고는 인가 전·후 구분 없이 종전 부동산의 필요경비로 합쳐지므로 인가 후 칸에 그대로 둔다.
 */
import { safeMultiplyThenDivide } from "./tax-utils";
import type { RedevelopmentInfo } from "./types/transfer-redevelopment.types";

export function apportionRedevTransferExpense(
  info: RedevelopmentInfo,
  transferPrice: number,
  /** 인가 전 분 필요경비가 개산공제(§163⑥)인가 — §166③ 환산 또는 부담부증여 기준시가 모드 */
  preApprovalLumpSum: boolean,
): RedevelopmentInfo {
  const expense = info.transferExpense ?? 0;
  if (expense <= 0) return info;
  const noPreApprovalPart =
    !preApprovalLumpSum ||
    info.isSuccessorMember === true ||
    (info.subject === "apt" && info.settlementDirection === "receive" && info.receiveOnlyMode === true);
  const preShare = noPreApprovalPart
    ? 0
    : transferPrice > info.rightsValue
      ? safeMultiplyThenDivide(expense, info.rightsValue, transferPrice)
      : expense;
  return {
    ...info,
    transferExpense: undefined,
    preApprovalExpenses: info.preApprovalExpenses + preShare,
    postApprovalExpenses: (info.postApprovalExpenses ?? 0) + (expense - preShare),
  };
}
