/**
 * 기한 후 신고 감면(국세기본법 §48②) 표시 — 가산세 행 아래에 붙는다. 결과 카드 셋(단건·국외·합산)이 공용.
 *
 * 감면 전·감면액·고지는 엔진 echo다(화면에서 다시 계산하지 않는다). 감면율이 0이면 감면 줄은 없고,
 * 확인 필요 고지만 있을 수 있다.
 */
import { LATE_FILING_45_3 } from "@/lib/tax-engine/legal-codes/common";
import type { StockLateFilingEcho } from "@/lib/tax-engine/stock-transfer/stock-late-filing";

export function StockLateFilingLines({
  echo,
  showGross,
  className = "text-xs",
}: {
  echo: StockLateFilingEcho;
  /** 위 산식 줄에 감면 전 금액이 없는 화면에서 「감면 전」 줄을 더한다 */
  showGross?: boolean;
  className?: string;
}) {
  const rate = echo.lateFilingReductionRate ?? 0;
  // 근거 문구의 「(국세기본법 §45의3)」은 기한 후 신고 자체의 조문이라 감면 줄에서는 뺀다
  const ruleRef = echo.lateFilingRuleRef?.replace(` (${LATE_FILING_45_3})`, "");
  return (
    <>
      {rate > 0 && (
        <>
          {showGross && (
            <span className={`block ${className}`}>
              감면 전 {(echo.grossFilingPenalty ?? 0).toLocaleString("ko-KR")}
            </span>
          )}
          <span data-testid="stock-late-filing-reduction" className={`block ${className}`}>
            기한 후 신고 감면 {Math.round(rate * 100)}%{ruleRef ? ` (${ruleRef})` : ""} −
            {(echo.lateFilingReductionAmount ?? 0).toLocaleString("ko-KR")}
          </span>
        </>
      )}
      {echo.lateFilingNotice && (
        <span data-testid="stock-late-filing-notice" className={`block ${className}`}>
          {echo.lateFilingNotice}
        </span>
      )}
    </>
  );
}
