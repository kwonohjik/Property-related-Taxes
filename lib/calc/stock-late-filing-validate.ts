/**
 * 주식 ⑧ — 「법정신고기한 이내인데 무신고」 차단. ⑫와 같은 leaf를 **④ 전송 body**로 부른다
 * (자산 분류·양도일을 ⑧에서 다시 파생하면 ⑫와 갈린다).
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { stockDeadlineFactsOf, stockLateFilingWithinDeadline } from "@/lib/api/stock-late-filing-refine";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { pickStockLateFiling } from "@/lib/tax-engine/stock-transfer/stock-late-filing";
import { deadlineFactsBySale } from "@/lib/tax-engine/stock-transfer/stock-transfer-finalize";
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

/**
 * 종목·매도 건의 신고기한이 달라 감면율이 갈리는 기한 후 신고인가 — 직접 입력 안내(Q-22)용.
 * 산출세액이 없는 종목은 계산 전이라 가리지 못한다. 세액 판정은 엔진이 한다.
 *
 * @param forms 신고 1건의 종목 전부(가산세 칸은 모두 같은 값이다)
 */
export function isStockLateFilingRateSplit(forms: StockTransferFormData[]): boolean {
  const axis = forms[0];
  const filingDate = toOptionalDate(axis?.filingDate);
  if (axis?.filingViolation !== "non_report" || !filingDate) return false;
  const facts = forms.flatMap((f) => {
    if (f.marketType === "exit_tax") return [];
    const body = buildStockTransferApiBody(f);
    const facts = stockDeadlineFactsOf(body);
    if (!facts) return [];
    const transferLots = ((body.transferLots as { transferDate: string }[] | undefined) ?? []).flatMap((l) => {
      const transferDate = toOptionalDate(l.transferDate);
      return transferDate ? [{ transferDate }] : [];
    });
    return deadlineFactsBySale({ ...facts, transferLots });
  });
  return pickStockLateFiling(
    { filingViolation: "non_report", filingDate, lateFilingNotified: axis.lateFilingNotified },
    facts,
  ).rateSplit === true;
}
