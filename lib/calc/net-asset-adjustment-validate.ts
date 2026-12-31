/**
 * 순자산가액 ⑤~⑰ 행 단위 입력 검증 — ⑧·⑫·평가 도구 공용 leaf (`corp-tax-reserved-validate.ts`와 같은 모양).
 * 설계: docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.2
 */
import { NET_ASSET_ADJUSTMENT_CELL_META } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import { NET_ASSET_ADJUSTMENT_ROWS_MAX } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { NetAssetAdjustmentRow } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";

export interface NetAssetAdjustmentRowsIssue {
  /** 배열 번호(0부터) — 행 수 초과는 undefined */
  index?: number;
  field?: "rowId" | "accountName" | "amount" | "excludedAmount";
  message: string;
}

export const NET_ASSET_ADJUSTMENT_ROWS_MAX_MESSAGE = `가감 항목 행은 모두 합해 최대 ${NET_ASSET_ADJUSTMENT_ROWS_MAX}개까지 입력할 수 있습니다.`;
export const NET_ASSET_ADJUSTMENT_ACCOUNT_MISSING_MESSAGE = "과목을 입력하세요.";
export const NET_ASSET_ADJUSTMENT_AMOUNT_MESSAGE = "금액은 0원 이상의 정수여야 합니다.";
export const NET_ASSET_ADJUSTMENT_EXCLUDED_OVER_MESSAGE = "칸에 넣지 않는 금액이 행의 금액보다 큽니다.";
export const NET_ASSET_ADJUSTMENT_EXCLUDED_UNSUPPORTED_MESSAGE = "이 칸은 넣지 않는 금액을 따로 적지 않습니다.";
const DUPLICATE_ROW_ID_MESSAGE = "행 식별자가 중복됩니다.";

const isWon = (n: number) => Number.isInteger(n) && n >= 0;

/** 금액 두 칸의 문제 — 없으면 null. 「총액으로 되돌리기」가 음수를 총액에 옮기지 않게 화면도 쓴다 */
export function netAssetAdjustmentAmountIssue(
  row: NetAssetAdjustmentRow,
): Pick<NetAssetAdjustmentRowsIssue, "field" | "message"> | null {
  if (!isWon(row.amount)) return { field: "amount", message: NET_ASSET_ADJUSTMENT_AMOUNT_MESSAGE };
  const excluded = row.excludedAmount ?? 0;
  if (!isWon(excluded)) return { field: "excludedAmount", message: NET_ASSET_ADJUSTMENT_AMOUNT_MESSAGE };
  if (excluded > 0 && !NET_ASSET_ADJUSTMENT_CELL_META[row.cell].excludedLabel) {
    return { field: "excludedAmount", message: NET_ASSET_ADJUSTMENT_EXCLUDED_UNSUPPORTED_MESSAGE };
  }
  if (excluded > row.amount) return { field: "excludedAmount", message: NET_ASSET_ADJUSTMENT_EXCLUDED_OVER_MESSAGE };
  return null;
}

/** 첫 문제 — 없으면 null */
export function netAssetAdjustmentRowsIssue(
  rows: readonly NetAssetAdjustmentRow[] | undefined,
): NetAssetAdjustmentRowsIssue | null {
  if (!rows || rows.length === 0) return null;
  if (rows.length > NET_ASSET_ADJUSTMENT_ROWS_MAX) return { message: NET_ASSET_ADJUSTMENT_ROWS_MAX_MESSAGE };
  const seen = new Set<string>();
  for (let index = 0; index < rows.length; index++) {
    const r = rows[index];
    if (seen.has(r.rowId)) return { index, field: "rowId", message: DUPLICATE_ROW_ID_MESSAGE };
    seen.add(r.rowId);
    if (!r.accountName || !r.accountName.trim()) {
      return { index, field: "accountName", message: NET_ASSET_ADJUSTMENT_ACCOUNT_MISSING_MESSAGE };
    }
    const amountIssue = netAssetAdjustmentAmountIssue(r);
    if (amountIssue) return { index, ...amountIssue };
  }
  return null;
}

/** ⑧ 메시지 */
export function validateNetAssetAdjustmentRows(
  rows: readonly NetAssetAdjustmentRow[] | undefined,
  itemName: string,
): string | null {
  const issue = netAssetAdjustmentRowsIssue(rows);
  if (!issue) return null;
  const row = issue.index === undefined ? undefined : rows?.[issue.index];
  if (!row) return `비상장주식 "${itemName}" — ${issue.message}`;
  const meta = NET_ASSET_ADJUSTMENT_CELL_META[row.cell];
  const order = (rows ?? []).slice(0, (issue.index ?? 0) + 1).filter((r) => r.cell === row.cell).length;
  const account = row.accountName?.trim() ? ` "${row.accountName.trim()}"` : "";
  return `비상장주식 "${itemName}" — ${meta.cellNum} ${meta.name} ${order}번째 행${account}: ${issue.message}`;
}
