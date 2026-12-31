/**
 * 옛 기록의 **세대 단위** §155⑧ 값(`unavoidableOutsideCapitalSpecial`) — 사유 해소일이 없는가. ⑤(삭제 안내)와 ⑧이 같이 쓴다.
 *
 * ④(`buildHouseholdSpecialPayload`)는 명부 행에 ⑧ 표시가 없으면 이 값을 싣는데, ⑫는 해소일과 「양도일 현재 미해소」 중 하나를 요구하고
 * 세대 단위 값에는 「미해소」 칸이 없다. 그래서 해소일이 비면 400이다. 고치는 길은 명부 행에서 다시 지정하거나 선언을 지우는 것이다.
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { isHousingLike } from "@/lib/calc/housing-like-asset";
import { findUnavoidableOutsideCapitalRow } from "@/lib/calc/one-house-row-facts";
import { housesOwnedAtTransfer } from "@/lib/calc/household-house-count";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

export const LEGACY_OUTSIDE_CAPITAL_MESSAGE =
  `저장해 둔 수도권 밖 부득이한 사유 주택(${TRANSFER.UNAVOIDABLE_OUTSIDE_CAPITAL}) 선언에 사유 해소일이 없습니다 — ` +
  "보유 주택 목록에서 그 주택의 「편집」으로 다시 지정하거나, 안내 카드에서 이 선언을 삭제하세요.";

/** @param primaryKind ④가 세대 사실의 기준으로 삼는 자산의 종류 — 주택 계열이 아니면 ④가 싣지 않는다. */
export function legacyOutsideCapitalUndated(
  form: Pick<TransferFormData, "houses" | "transferDate" | "unavoidableOutsideCapitalSpecial" | "unavoidableOutsideCapitalResolvedDate">,
  primaryKind: string | undefined,
): boolean {
  if (!isHousingLike(primaryKind) || !form.unavoidableOutsideCapitalSpecial || form.unavoidableOutsideCapitalResolvedDate) return false;
  return findUnavoidableOutsideCapitalRow(housesOwnedAtTransfer(form.houses, form.transferDate, primaryKind)) === undefined;
}
