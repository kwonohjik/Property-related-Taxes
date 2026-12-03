/**
 * 주식 양도세 — 상증법 §45의3~§45의5 증여의제이익의 취득가액 가산 (소득세법 시행령 §163⑩1호)
 *
 * 영 §163⑩1호: 「상속세 및 증여세법」… 제45조의3부터 제45조의5까지의 규정에 따라 … 증여세를 과세받은 경우에는
 * … 증여재산가액(같은 법 제45조의3부터 제45조의5까지의 규정에 따라 증여세를 과세받은 경우에는 **증여의제이익**을 말한다)
 * … 을 취득가액에 더하거나 뺀다. — KoreanLaw MCP 실독 2026-12-03.
 *
 * 증여의제이익은 그 사업연도 말 보유 주식 전체에 대한 것이므로 양도한 주식에 해당하는 부분만 더한다:
 *   가산액 = 증여의제이익 × 양도 주식수 ÷ 증여의제이익 계산 당시 보유 주식수 (원 미만 절사)
 *
 * v1 범위 — 실지거래가액 · 매매 취득 · 합계 또는 1주당 단가 입력(단건). 그 밖은 막는다(조용히 무시하지 않는다).
 * 범위·값 판정은 `deemedProfit453Issue` 하나다 — ⑧ validate·⑤ 카드 표시가 같은 함수를 쓴다.
 */
import { safeMultiplyThenDivide } from "../tax-utils";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";

export interface DeemedProfit453ScopeFacts {
  acquisitionMode: StockTransferInput["acquisitionMode"];
  acquisitionActualInputMode?: StockTransferInput["acquisitionActualInputMode"];
  /** 엔진 취득원인 — 폼의 `toEngineAcquisitionCause` 결과(«bonus_untaxed» 포함)도 받는다. «purchase»만 범위 안 */
  acquisitionCause: string;
  /** 일자별 다건 취득 또는 분할 양도 입력 */
  hasLots: boolean;
  /**
   * 의제취득일 전 매수(`isPreDeemedPurchase`) — 영 §176의2④가 취득가액을 ①·② 중 큰 금액으로 **새로 정해**
   * 실가에 더한 가산분이 사라진다(PR #3902 리뷰 실측). 의제취득가액에 증여의제이익을 어떻게 더하는지는
   * 근거 미확보라 v1 범위에서 막는다.
   */
  isPreDeemedPurchase: boolean;
}

export interface DeemedProfit453Issue {
  path: "deemedProfit453" | "deemedProfit453HeldShares";
  message: string;
}

/** 범위 판정 — 카드를 띄울 수 있는 입력 구조인가. 범위 안이면 null */
export function deemedProfit453ScopeIssue(f: DeemedProfit453ScopeFacts): DeemedProfit453Issue | null {
  const path = "deemedProfit453" as const;
  if (f.acquisitionMode !== "actual")
    return { path, message: "증여의제이익 가산(소득세법 시행령 §163⑩1호)은 취득가액을 실지거래가액으로 계산할 때만 반영합니다" };
  if (f.hasLots || f.acquisitionActualInputMode === "lots")
    return { path, message: "일자별 다건·분할 양도 입력에서는 증여의제이익 가산을 지원하지 않습니다 — 취득가액을 합계 또는 1주당 단가로 입력하세요" };
  if (f.acquisitionCause !== "purchase")
    return { path, message: "증여의제이익 가산은 매매로 취득한 주식만 지원합니다 — 상속·증여·합병으로 취득한 주식은 확인 필요" };
  if (f.isPreDeemedPurchase)
    return { path, message: "의제취득일 전에 매수한 주식은 증여의제이익 가산을 지원하지 않습니다 — 의제취득가액(소득세법 시행령 §176의2④)과 함께 적용하는 방법은 확인 필요" };
  return null;
}

/** 범위 + 값 판정. 문제 없으면 null */
export function deemedProfit453Issue(
  f: DeemedProfit453ScopeFacts & { deemedProfit?: number; heldShares?: number; shareCount: number },
): DeemedProfit453Issue | null {
  const scope = deemedProfit453ScopeIssue(f);
  if (scope) return scope;
  if (!f.deemedProfit || f.deemedProfit <= 0) return { path: "deemedProfit453", message: "증여의제이익을 입력하세요" };
  if (!f.heldShares || f.heldShares <= 0)
    return { path: "deemedProfit453HeldShares", message: "증여의제이익 계산 당시 보유 주식수를 입력하세요" };
  if (f.shareCount > f.heldShares)
    return {
      path: "deemedProfit453HeldShares",
      message: "양도 주식수가 증여의제이익 계산 당시 보유 주식수보다 많습니다 — 그 뒤에 취득한 주식분은 이 칸으로 계산할 수 없습니다(확인 필요)",
    };
  return null;
}

export type DeemedProfit453Echo = NonNullable<StockTransferResult["deemedProfit453Addition"]>;

/** STEP 3 직전 호출 — 취득가액에 더할 금액. 입력이 없으면 0 */
export function resolveDeemedProfit453(
  input: StockTransferInput,
  hasLots: boolean,
  isPreDeemedPurchase: boolean,
): { delta: number; echo?: DeemedProfit453Echo } {
  const deemedProfit = input.deemedProfit453;
  const heldShares = input.deemedProfit453HeldShares;
  if (deemedProfit === undefined && heldShares === undefined) return { delta: 0 };
  const issue = deemedProfit453Issue({
    acquisitionMode: input.acquisitionMode,
    acquisitionActualInputMode: input.acquisitionActualInputMode,
    acquisitionCause: input.acquisitionCause,
    hasLots,
    isPreDeemedPurchase,
    deemedProfit,
    heldShares,
    shareCount: input.shareCount,
  });
  if (issue) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, issue.message, { path: issue.path });
  const addition = safeMultiplyThenDivide(deemedProfit!, input.shareCount, heldShares!);
  return { delta: addition, echo: { deemedProfit: deemedProfit!, heldShares: heldShares!, soldShares: input.shareCount, addition } };
}
