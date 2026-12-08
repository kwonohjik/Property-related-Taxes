/**
 * 5년 후 기준시가 안분(령 §40① 준용)의 «5년간 발생분» 1단계 산식 문구 — 부호 케이스별 (US-79).
 * 하이브리드(§98의3·§98의5·§98의6·§98의7·§99의2)와 §98의8이 공유한다. 계산에는 쓰이지 않는 표시 전용.
 * 부호 정책 출처: 부동산거래관리과-136(분자 음수 → 0원) · 부동산거래관리과-525(분모 음수 → 양도소득금액 전체) · 분모 0 → 전액(US-36, 부동산납세과-412 요지 문언).
 */
import {
  ALLOCATION_DENOMINATOR_ZERO_FULL_NOTICE,
  ALLOCATION_NONPOSITIVE_DENOMINATOR_BELOW_FULL_RATE_NOTICE,
  type New993SignCase,
} from "./new-99-3";

export function describeAllocationFormula(args: {
  signCase: New993SignCase;
  transferIncome: number;
  stdAtAcq: number;
  stdAt5Y: number;
  stdAtTransfer: number;
  /** 감면·공제율 — 100% 미만이면 (+,−)·(+,0)에 «감면율 적용 후 상한 = 전액» 고지를 붙인다 */
  rate?: number;
}): string {
  const { signCase, transferIncome, stdAtAcq, stdAt5Y, stdAtTransfer } = args;
  const incomeText = transferIncome.toLocaleString("ko-KR");
  if ((signCase === "pos_neg" || signCase === "pos_zero") && (args.rate ?? 1) < 1) {
    const why = signCase === "pos_neg" ? "양도시 기준시가가 취득시 기준시가보다 낮아 분모가 음수" : "양도시 기준시가가 취득시 기준시가와 같아 분모가 0";
    return `${why}이므로 5년간 발생분을 양도소득금액 ${incomeText} 이상으로 보아 감면율 적용 후 양도소득금액 ${incomeText} 전액 공제 — ${ALLOCATION_NONPOSITIVE_DENOMINATOR_BELOW_FULL_RATE_NOTICE}`;
  }
  switch (signCase) {
    case "neg_pos":
      return "5년시점 기준시가가 취득시 기준시가보다 낮아 분자가 음수이므로 5년간 발생분은 0원 (부동산거래관리과-136)";
    case "pos_neg":
      return `양도시 기준시가가 취득시 기준시가보다 낮아 분모가 음수이므로 양도소득금액 ${incomeText} 전액을 5년간 발생분으로 봄 (부동산거래관리과-525)`;
    case "pos_zero":
      return `양도시 기준시가가 취득시 기준시가와 같아 분모가 0이므로 양도소득금액 ${incomeText} 전액을 5년간 발생분으로 봄 — ${ALLOCATION_DENOMINATOR_ZERO_FULL_NOTICE}`;
    case "all_negative":
      return "분자와 분모가 모두 음수이거나 0이어서 5년간 발생분은 0원으로 봄";
    default:
      return `양도소득금액 ${incomeText} × (5년시점 기준시가 ${stdAt5Y.toLocaleString("ko-KR")} − 취득시 기준시가 ${stdAtAcq.toLocaleString("ko-KR")}) ÷ (양도시 기준시가 ${stdAtTransfer.toLocaleString("ko-KR")} − 취득시 기준시가 ${stdAtAcq.toLocaleString("ko-KR")})`;
  }
}

/**
 * 결과 `warnings`에 싣는 «확인 필요» 고지 — `describeAllocationFormula`가 산식 step 문구에 붙이는 고지와 같은 조건·같은 상수.
 * (분자 > 0 · 분모 0: 전액 / 분자 > 0 · 분모 ≤ 0 · 율 < 100%: 감면율 적용 후 상한 = 전액). 해당 없으면 빈 배열. 계산에는 쓰이지 않는다.
 * 분모 음수 · 율 100%(부동산거래관리과-525)와 분자 ≤ 0(부동산거래관리과-136)은 해석례가 있어 고지하지 않는다.
 */
export function allocationNoticeWarnings(signCase: New993SignCase, rate: number): string[] {
  if ((signCase === "pos_neg" || signCase === "pos_zero") && rate < 1) {
    return [ALLOCATION_NONPOSITIVE_DENOMINATOR_BELOW_FULL_RATE_NOTICE];
  }
  if (signCase === "pos_zero") return [ALLOCATION_DENOMINATOR_ZERO_FULL_NOTICE];
  return [];
}
