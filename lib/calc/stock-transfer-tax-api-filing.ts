/**
 * 주식 양도세 ④ — 신고·가산세 본문 (800줄 정책 분리).
 *
 * `buildStockTransferApiBody`에서 옮겼다(로직 변경 없음). 국내주식·기타자산과 회원권이 같이 쓴다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { parseIntOrZero } from "./stock-transfer-tax-api-parse";

export function appendStockFilingBody(body: Record<string, unknown>, form: StockTransferFormData): void {
  // ── 신고 ──
  body.filingType = form.filingType || "preliminary";              // 3중 패턴 default: "preliminary"
  body.filingDate = form.filingDate || new Date().toISOString().split("T")[0];
  body.isElectronicFiling = form.isElectronicFiling;          // default: false
  body.filingViolation = form.filingViolation || "none";      // 3중 패턴 default: "none" — 가산세 게이트
  body.isFraudulent = form.isFraudulent;                      // default: false
  body.isInternationalTransaction = form.isInternationalTransaction;  // default: false
  // §48② 감면 배제 — 무신고에서만 뜻이 있다(다른 위반으로 바꿔도 폼 값은 남는다)
  if (form.filingViolation === "non_report" && form.lateFilingNotified) body.lateFilingNotified = true;

  // 가산세 상세 — 0·빈값이면 body 에 넣지 않는다(엔진 default 와 같은 뜻이라 payload 를 늘리지 않는다)
  {
    // 「당초 신고세액」은 **과소신고에만** 있는 개념이다(무신고는 신고 자체가 없다).
    // UI 도 그 축에서만 노출하지만, stale 값이 payload 로 새면 base 를 줄여 가산세가
    // 과소산정되므로 ④ 에서도 막는다(3중 패턴).
    const originalFiled =
      form.filingViolation === "under_report" ? parseIntOrZero(form.originalFiledTax) : 0;
    if (originalFiled > 0) body.originalFiledTax = originalFiled;
    const priorPaid = parseIntOrZero(form.priorPaidTax);
    if (priorPaid > 0) body.priorPaidTax = priorPaid;
    const interest = parseIntOrZero(form.interestSurcharge);
    if (interest > 0) body.interestSurcharge = interest;
    // §47조의3①1호 가목 base — **빈 문자열이면 보내지 않는다**(미입력 = 전액 부정).
    // 0 은 「부정행위분이 없다」는 유효한 선언이므로 0도 보낸다.
    if (form.fraudulentPortion.trim() !== "") {
      body.fraudulentPortion = parseIntOrZero(form.fraudulentPortion);
    }
    const unpaid = parseIntOrZero(form.unpaidTax);
    if (unpaid > 0) body.unpaidTax = unpaid;
    if (form.paymentDeadline) body.paymentDeadline = form.paymentDeadline;
    if (form.actualPaymentDate) body.actualPaymentDate = form.actualPaymentDate;
  }
  appendManualPenaltyBody(body, form);
}

/**
 * 가산세 직접 입력(Q-12) — 토글은 보내지 않는다. **값이 있으면 직접 입력**이고 0도 값이다.
 * 켜고 비운 칸은 `null`로 보내 ⑫가 거부한다(⑧과 같은 판정 — 빈값 ≠ 0). 빼고 보내면 자동 금액으로 계산돼 버린다.
 */
export function appendManualPenaltyBody(body: Record<string, unknown>, form: StockTransferFormData): void {
  const amount = (v: string) => (v.trim() === "" ? null : parseIntOrZero(v));
  if ((form.filingViolation || "none") !== "none" && form.filingPenaltyManual) {
    body.manualFilingPenalty = amount(form.filingPenaltyManualAmount);
  }
  if (form.latePaymentPenaltyManual) {
    body.manualLatePaymentPenalty = amount(form.latePaymentPenaltyManualAmount);
  }
}
