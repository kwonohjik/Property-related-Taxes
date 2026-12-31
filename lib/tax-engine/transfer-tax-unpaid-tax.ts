/**
 * 지연납부가산세(「국세기본법」 §47의4) 미납세액 — 「자동」과 「직접 입력」의 구별 (PEN-C, 2026-09-30 결정).
 *
 * 종전에는 `unpaidTax === 0`이 「결정세액 전액 미납(자동)」과 「완납(0)」을 **겸했다** — 「가산세
 * 계산하기」가 완납을 `0`으로 실으면 그것도 전액 미납이 되어 가산세가 붙었다.
 *
 *   - `manual` → 값을 그대로 쓴다(**0 = 완납** 포함).
 *   - `auto`   → 결정세액 전액 미납.
 *   - 부재     → 종전 의미 그대로(0 → 결정세액 전액 · 그 밖의 값 → 그 값). 저장된 이력·API 호출자의
 *               의미를 뒤집지 않기 위해서다(memory `feedback_flipping_enum_default_rewrites_absent_records`).
 *
 * 결정세액을 주입하는 모든 지점(단건 route 2-pass · 다건 route 자산별 · 집계 신고 단위 · 겸용 합산)이
 * **이 함수 하나**를 쓴다 — 한 곳만 `=== 0`으로 남으면 그 경로에서만 완납이 전액 미납이 된다.
 */
export type UnpaidTaxMode = "auto" | "manual";

interface UnpaidTaxDetails {
  unpaidTax: number;
  unpaidTaxMode?: UnpaidTaxMode;
  /**
   * 가정 계산 전용({@link withPaidTaxKept}) — 있으면 미납세액 = 결정세액 − 이 값. 음수면 결정세액보다 많이 적은 초과분이다.
   * `auto`와 함께 있으면 낸 세액이 없다는 뜻이라 지방소득세도 전액 미납이다(`computeLocalIncomePenalty`).
   */
  paidTax?: number;
}

export function resolveUnpaidTax(details: UnpaidTaxDetails, determinedTax: number): number {
  if (details.paidTax !== undefined) return Math.max(0, determinedTax - details.paidTax);
  if (details.unpaidTaxMode === "manual") return details.unpaidTax;
  return details.unpaidTax === 0 ? determinedTax : details.unpaidTax;
}

/**
 * 결정세액만 다른 가정 계산(중과 가산율 완화의 병기 세액)의 입력 — 직접 입력한 미납세액은 `determinedTax`(가정 전 결정세액)에서
 * 이미 낸 세액을 뺀 값이라 그대로 넘기면 안 된다. **낸 세액을 고정**하고 미납세액은 가정한 결정세액에서 다시 구하게 한다.
 * 낸 세액이 없으면(결정세액만큼, 또는 그보다 많이 적은 미납세액) 「자동」으로 넘긴다 — 지방소득세도 지방 결정세액 전액이 미납이 된다.
 * 결정세액보다 많이 적은 미납세액은 초과분을 그대로 남긴다 — 결정세액이 같은 가정이면 가산세도 같아야 한다.
 * @param keepMode 가정이 바꾸지 않는 자산(완화 여부에 답한 자산) — 산정 방식을 입력한 대로 둔다. 다른 자산의 가정으로 결정세액이 달라질 수 있어 낸 세액은 고정한다.
 */
export function withPaidTaxKept<T extends { delayedPaymentDetails?: UnpaidTaxDetails }>(input: T, determinedTax: number, keepMode = false): T {
  const d = input.delayedPaymentDetails;
  if (!d || d.unpaidTaxMode === "auto" || (d.unpaidTaxMode === undefined && d.unpaidTax === 0)) return input;
  const paidTax = determinedTax - d.unpaidTax;
  const nothingPaid = paidTax <= 0 && d.unpaidTax > 0 && !keepMode;
  const kept: UnpaidTaxDetails = { ...d, paidTax, ...(nothingPaid ? { unpaidTaxMode: "auto" } : {}) };
  return { ...input, delayedPaymentDetails: kept };
}
