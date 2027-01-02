/**
 * 주식 ⑧ — 가산세 직접 입력(Q-12)을 **켜고 비운** 칸 차단. 국내·회원권과 국외가 같이 부른다.
 *
 * 빈 값은 0이 아니다(0원은 0을 적는다). ④(`appendManualPenaltyBody`)와 같은 조건을 쓴다 —
 * 「해당 없음」이면 신고불성실 직접 입력은 전송되지 않으므로 막지 않는다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockValidationError } from "./stock-transfer-tax-validate";

export function stockManualPenaltyErrors(form: StockTransferFormData): StockValidationError[] {
  const errors: StockValidationError[] = [];
  if (
    (form.filingViolation || "none") !== "none" &&
    form.filingPenaltyManual &&
    form.filingPenaltyManualAmount.trim() === ""
  ) {
    errors.push({
      field: "filingPenaltyManualAmount",
      message: "「신고불성실가산세 직접 입력」을 켰습니다. 금액을 적으세요 (0원이면 0).",
      severity: "error",
    });
  }
  if (form.latePaymentPenaltyManual && form.latePaymentPenaltyManualAmount.trim() === "") {
    errors.push({
      field: "latePaymentPenaltyManualAmount",
      message: "「납부지연가산세 직접 입력」을 켰습니다. 금액을 적으세요 (0원이면 0).",
      severity: "error",
    });
  }
  return errors;
}
