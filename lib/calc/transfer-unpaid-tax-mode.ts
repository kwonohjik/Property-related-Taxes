/**
 * PEN-C — 지연납부가산세 미납세액 산정 방식의 **단일 판정 leaf** (UI 표시 · ④ 단건 · ④ 다건 · ⑧).
 *
 * 폼 필드 `unpaidTaxMode`가 부재면 **값으로 판정**한다 — 종전 규약이 「0 = 자동(결정세액 전액),
 * 그 밖의 값 = 그 값」이었으므로, 저장된 폼·이력은 이 판정으로 **같은 의미**를 유지한다
 * (memory `feedback_flipping_enum_default_rewrites_absent_records`).
 *
 * 엔진 쪽 짝: `resolveUnpaidTax`(`lib/tax-engine/transfer-tax-unpaid-tax.ts`).
 */
import { parseAmount } from "@/lib/calc/number-parse";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

export type UnpaidTaxMode = "auto" | "manual";

export function effectiveUnpaidTaxMode(
  form: Pick<TransferFormData, "unpaidTaxMode" | "unpaidTax">,
): UnpaidTaxMode {
  if (form.unpaidTaxMode) return form.unpaidTaxMode;
  return parseAmount(form.unpaidTax ?? "0") > 0 ? "manual" : "auto";
}

/**
 * 화면이 결정세액으로 미납세액을 채울 때(「가산세 계산하기」 · 기납부세액 칸)의 산정 방식. 기납부가 없으면 결정세액 전액이 미납이라 「자동」이다 —
 * 「직접 입력」으로 실으면 엔진이 지방소득세 미납분을 지방 결정세액이 아니라 그 금액의 10%로 본다. 기납부가 있으면 뺀 금액(완납이면 0)을 「직접 입력」으로 싣는다.
 */
export function filledUnpaidTaxMode(priorPaidTax: string | undefined): UnpaidTaxMode {
  return parseAmount(priorPaidTax ?? "0") > 0 ? "manual" : "auto";
}

/** ④ `delayedPaymentDetails`의 미납세액 2키 — auto면 값을 싣지 않는다(0). 단건·다건 공용. */
export function unpaidTaxPayload(
  form: Pick<TransferFormData, "unpaidTaxMode" | "unpaidTax">,
): { unpaidTax: number; unpaidTaxMode: UnpaidTaxMode } {
  const mode = effectiveUnpaidTaxMode(form);
  return { unpaidTax: mode === "manual" ? parseAmount(form.unpaidTax ?? "0") : 0, unpaidTaxMode: mode };
}

/**
 * NH-38·NH-39 — 농어촌특별세 금액 칸(기납부 농특세 · 당초 농특세)의 ④ 키. 빈 값·0이면 키를 싣지 않는다
 * (엔진·⑫ 모두 부재 = 0). 단건·다건 ④ 공용.
 */
export function ruralSurtaxAmountPayload<K extends string>(
  key: K,
  raw: string | undefined,
): Partial<Record<K, number>> {
  const v = parseAmount(raw ?? "");
  return v > 0 ? ({ [key]: v } as Partial<Record<K, number>>) : {};
}

/**
 * 당초 지방소득세 결정세액의 ④ 키 — 농특세와 달리 **0도 싣는다**. 엔진은 부재를 「모름」(참고값 + 확인 필요)으로, 0을 「당초 0원」으로 읽는다.
 * 빈 칸만 키를 만들지 않는다. 단건 · 다건 ④ 공용.
 */
export function originalLocalTaxPayload(raw: string | undefined): { originalLocalDeterminedTax?: number } {
  return raw?.trim() ? { originalLocalDeterminedTax: parseAmount(raw) } : {};
}
