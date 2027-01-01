/**
 * 주식 ⑧ — 「법정신고기한 이내인데 무신고」 차단. ⑫와 같은 leaf를 **④ 전송 body**로 부른다
 * (자산 분류·양도일을 ⑧에서 다시 파생하면 ⑫와 갈린다).
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { stockLateFilingWithinDeadline } from "@/lib/api/stock-late-filing-refine";
import { buildStockTransferApiBody } from "./stock-transfer-tax-api";
import type { StockValidationError } from "./stock-transfer-tax-validate";

/** @param forms 신고 1건의 종목 전부(확정 종목 + 편집기) */
export function stockLateFilingWithinDeadlineErrors(
  forms: StockTransferFormData[],
): StockValidationError[] {
  // 국외전출세는 가산세 칸이 없는 별도 트랙이다
  const filings = forms.filter((f) => f.marketType !== "exit_tax");
  if (!filings.some((f) => f.filingViolation === "non_report")) return [];
  const issue = stockLateFilingWithinDeadline(
    // ④는 빈 신고일을 오늘로 채운다 — 빈 신고일은 「신고일을 입력하세요」가 따로 막는다
    filings.map((f) => ({ ...buildStockTransferApiBody(f), filingDate: f.filingDate || undefined })),
  );
  return issue ? [{ field: "filingViolation", message: issue.message, severity: "error" }] : [];
}
