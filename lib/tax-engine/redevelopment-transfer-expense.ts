/**
 * 재개발·재건축(§166) 양도비의 인가 전·후 귀속.
 *
 * 「소득세법 시행령」 §166①은 인가 전·후 산식 모두에 「소득세법」 §97①2·3호 필요경비 항을 두지만, 양도비를 나누는 비율은 정하지 않았다.
 *
 * - **실지거래가액(개산공제 없음)**: 양도비는 신축주택·입주권을 양도할 때 드는 비용이므로 **전액 인가 후 분**이다
 *   (2026-12-23 사용자 결정 — 교재 사례 45 정답 장기보유특별공제 76,619,368과 원 단위 일치. 종전 평가액 비율 안분(Q-2)을 이 경우에 한해 뒤집었다).
 * - **개산공제 경로(§166③ 환산 · 부담부증여 기준시가 모드)**: 평가액 : (양도가액 − 평가액)으로 나눠 인가 전 몫은 `preApprovalExpenses`에 더한다.
 *   다만 이 경로는 필요경비가 개산공제뿐이므로 `runRedevelopment`가 인가 전·후 몫을 모두 비운다 — 아래 `isRedevLumpOnlyExpense`(2026-12-23 B안 ·
 *   `redev-estimated-expense-lump-only.plan.md`). 양도가액이 평가액 이하면 인가 후 몫이 없어 전액 인가 전 분이다.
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

/**
 * 취득가액을 실지거래가액으로 정하지 않은 재개발 자산인가 — §166③ 환산 또는 부담부증여 기준시가(영 §159①1호 괄호).
 *
 * 「소득세법」 §97②2호 본문: 그 밖의 경우의 필요경비는 취득가액에 영 §163⑥ 개산공제를 더한 금액이다. 영 §166①이 양도차익을
 * 인가 전·후로 나누는 것은 계산 방법일 뿐이고, 종전 부동산 취득가액을 환산했으면 자산 전체가 이 호에 해당한다 —
 * 인가 후 분·청산금 분에서도 자본적지출·양도비를 빼지 않는다(2026-12-23 사용자 결정 B ·
 * 계획서 `docs/02-design/features/redev-estimated-expense-lump-only.plan.md`).
 *
 * 승계조합원(§166 밖 · 실지거래가액)과 청산금 수령분 단독 신고(자체 규칙 — `computeAptReceive`)는 대상이 아니다.
 */
export function isRedevLumpOnlyExpense(
  info: Pick<RedevelopmentInfo, "isSuccessorMember" | "subject" | "settlementDirection" | "receiveOnlyMode">,
  ctx: { useEstimatedAcquisition?: boolean; burdenedGiftStdLumpBase?: number },
): boolean {
  if (info.isSuccessorMember === true) return false;
  if (info.subject === "apt" && info.settlementDirection === "receive" && info.receiveOnlyMode === true) return false;
  return ctx.useEstimatedAcquisition === true || ctx.burdenedGiftStdLumpBase !== undefined;
}

/** 「소득세법」 §97②2호 단서 비교 결과 — 가목(환산취득가액 + 개산공제) vs 나목(자본적지출·양도비 등). */
export interface RedevConversionProviso {
  estimatedSide: number;
  directSide: number;
  chosen: "estimated" | "direct";
}

/**
 * 「소득세법」 §97②2호 단서 — 환산취득가액으로 하는 경우 가목(환산취득가액 + 개산공제)이 나목(자본적지출·양도비 합계)보다
 * 적으면 나목을 필요경비로 할 수 있다. 나목을 쓰면 환산취득가액도 개산공제도 빼지 않는다(가목 전체를 나목으로 바꾼다).
 * 나목이 없으면 비교하지 않는다(undefined). 단독 신고의 같은 비교(`computeAptReceive`)와 같은 규약이다.
 */
export function compareRedevConversionProviso(
  directSide: number | undefined,
  convertedAcquisition: number,
  lumpDeduction: number,
): RedevConversionProviso | undefined {
  if (directSide === undefined || directSide <= 0) return undefined;
  const estimatedSide = convertedAcquisition + lumpDeduction;
  return { estimatedSide, directSide, chosen: estimatedSide < directSide ? "direct" : "estimated" };
}

