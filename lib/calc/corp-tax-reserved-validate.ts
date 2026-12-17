/**
 * ③ 유보금액 행 단위 입력(PR-0c · D-8) 검증 — ⑧·⑫ 공용 leaf.
 * ⑧ `validateUnlistedStockV2`·도구 빌더 `buildStockValuationResult`와 ⑫ `unlistedNetAssetCalculationSchema`
 * superRefine이 같은 함수·같은 문구로 막는다(`book-floor-validate.ts`와 같은 모양).
 * 처리 미선택은 막는다 — 화면에 기본값이 없으므로 API·validate도 「미선택 = 차단」(3중 패턴).
 */
import {
  CORP_TAX_RESERVED_ROWS_MAX,
  type CorpTaxReservedRow,
} from "@/lib/tax-engine/property-valuation/corp-tax-reserved";

export interface CorpTaxReservedRowsIssue {
  /** 행 번호(0부터) — 행 수 초과는 undefined */
  index?: number;
  field?: "rowId" | "accountName" | "endingBalance" | "treatment";
  message: string;
}

export const CORP_TAX_RESERVED_ROWS_MAX_MESSAGE = `유보금액 행은 최대 ${CORP_TAX_RESERVED_ROWS_MAX}개까지 입력할 수 있습니다.`;
export const CORP_TAX_RESERVED_ACCOUNT_MISSING_MESSAGE = "유보금액 행의 과목을 입력하세요.";
export const CORP_TAX_RESERVED_TREATMENT_MISSING_MESSAGE =
  "③에서 빼는 유보인지(㉠ 보험 책임준비금 등 · ㉡ 제충당금·제준비금 · ㉢ 상증령으로 평가한 자산 · 포함) 고르세요.";
const NOT_INTEGER_MESSAGE = "유보금액 행의 기말잔액은 원 단위 정수여야 합니다.";
const DUPLICATE_ROW_ID_MESSAGE = "유보금액 행 식별자가 중복됩니다.";

/** 첫 문제 — 없으면 null */
export function corpTaxReservedRowsIssue(
  rows: readonly CorpTaxReservedRow[] | undefined,
): CorpTaxReservedRowsIssue | null {
  if (!rows || rows.length === 0) return null;
  if (rows.length > CORP_TAX_RESERVED_ROWS_MAX) return { message: CORP_TAX_RESERVED_ROWS_MAX_MESSAGE };
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (seen.has(r.rowId)) return { index: i, field: "rowId", message: DUPLICATE_ROW_ID_MESSAGE };
    seen.add(r.rowId);
    if (!r.accountName || !r.accountName.trim()) {
      return { index: i, field: "accountName", message: CORP_TAX_RESERVED_ACCOUNT_MISSING_MESSAGE };
    }
    if (!Number.isInteger(r.endingBalance)) return { index: i, field: "endingBalance", message: NOT_INTEGER_MESSAGE };
    if (r.treatment === undefined) {
      return { index: i, field: "treatment", message: CORP_TAX_RESERVED_TREATMENT_MISSING_MESSAGE };
    }
  }
  return null;
}

/** ⑧ 메시지 */
export function validateCorpTaxReservedRows(
  rows: readonly CorpTaxReservedRow[] | undefined,
  itemName: string,
): string | null {
  const issue = corpTaxReservedRowsIssue(rows);
  if (!issue) return null;
  const where =
    issue.index === undefined
      ? ""
      : ` ${issue.index + 1}번째 행${rows?.[issue.index]?.accountName?.trim() ? ` "${rows[issue.index].accountName.trim()}"` : ""}`;
  return `비상장주식 "${itemName}" — 유보금액${where}: ${issue.message}`;
}
