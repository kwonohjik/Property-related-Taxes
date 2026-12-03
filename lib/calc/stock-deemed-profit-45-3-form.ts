/**
 * 주식 양도세 폼 — 상증법 §45의3~§45의5 증여의제이익 취득가액 가산(소득세법 시행령 §163⑩1호)의 폼 측 단일 소스.
 *
 * ⑤ 카드 노출 · ④ 전송 · ⑧ 검증이 모두 이 파일을 거친다 — 카드가 숨은 뒤 남은 값(stale)은 보내지도 검사하지도 않는다.
 * 범위·값 판정 자체는 엔진 `deemedProfit453Issue`를 그대로 쓴다(재정의 금지).
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";
import {
  deemedProfit453Issue,
  deemedProfit453ScopeIssue,
  type DeemedProfit453Issue,
  type DeemedProfit453ScopeFacts,
} from "@/lib/tax-engine/stock-transfer/stock-deemed-profit-45-3";
import { effectiveSingleAcquisitionCause, toEngineAcquisitionCause } from "./stock-acquisition-cause";
import { isLotsModeForm } from "./stock-transfer-section94-4-form";
import { isPreDeemedPurchaseForm } from "./stock-transfer-section94-4-form";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";

type Form = StockTransferFormData;

function scopeFacts(form: Form): DeemedProfit453ScopeFacts {
  return {
    acquisitionMode: form.acquisitionMode || "actual", // 3중 패턴 default
    acquisitionActualInputMode: form.acquisitionActualInputMode,
    acquisitionCause: toEngineAcquisitionCause(effectiveSingleAcquisitionCause(form)),
    hasLots: isLotsModeForm(form),
    isPreDeemedPurchase: isPreDeemedPurchaseForm(form),
  };
}

/** ⑤ 카드를 띄우는가 — 국내 주식 · 실가 · 매매 · 단건 입력 */
export function isDeemedProfit453CardVisible(form: Form): boolean {
  if (form.marketType === "foreign_stock" || form.marketType === "exit_tax") return false;
  return deemedProfit453ScopeIssue(scopeFacts(form)) === null;
}

/** 카드가 보이고 켜져 있는가 — ④·⑧이 값을 다루는 유일한 조건 */
export function isDeemedProfit453Active(form: Form): boolean {
  return form.deemedProfit453On === true && isDeemedProfit453CardVisible(form);
}

/** ⑧ — 켜져 있을 때만 엔진과 같은 판정 */
export function deemedProfit453FormIssue(form: Form): DeemedProfit453Issue | null {
  if (!isDeemedProfit453Active(form)) return null;
  return deemedProfit453Issue({
    ...scopeFacts(form),
    deemedProfit: parseIntOrUndef(form.deemedProfit453),
    heldShares: parseIntOrUndef(form.deemedProfit453HeldShares),
    shareCount: parseIntOrUndef(form.shareCount) ?? 0,
  });
}

/** ⑤ 미리보기 — 계산 가능하면 가산액, 아니면 null (엔진과 같은 원 미만 절사) */
export function previewDeemedProfit453Addition(form: Form): number | null {
  if (!isDeemedProfit453Active(form) || deemedProfit453FormIssue(form)) return null;
  const profit = parseIntOrUndef(form.deemedProfit453)!;
  const held = parseIntOrUndef(form.deemedProfit453HeldShares)!;
  const sold = parseIntOrUndef(form.shareCount);
  if (!sold) return null;
  return Number((BigInt(profit) * BigInt(sold)) / BigInt(held));
}

/** ④ — 켜져 있을 때만 두 키를 싣는다 */
export function appendDeemedProfit453Body(body: Record<string, unknown>, form: Form): void {
  if (!isDeemedProfit453Active(form)) return;
  const profit = parseIntOrUndef(form.deemedProfit453);
  const held = parseIntOrUndef(form.deemedProfit453HeldShares);
  if (profit !== undefined) body.deemedProfit453 = profit;
  if (held !== undefined) body.deemedProfit453HeldShares = held;
}
