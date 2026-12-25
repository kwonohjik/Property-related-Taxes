/**
 * 가산세 표시 산식 포맷터 — 화면·신고서·수정신고가 **같은 문자열**을 쓰게 한다. 확인 필요 고지 수집도 여기 둔다.
 *
 * `transfer-tax-penalty.ts`에서 분리(파일 크기 정책). 포맷터는 외부 import 호환을 위해 그 파일이 재수출한다.
 * 고지는 산식에 붙이지 않는다 — 겸용·다필지·다건 화면은 이 산식을 그리지 않아 고지가 사라진다. 결과 `warnings`로 싣는다.
 */
import { applyRate, truncateToWon } from "./tax-utils";
import type { DelayedPaymentResult, FilingPenaltyResult } from "./transfer-tax-penalty";
import type { TransferTaxPenaltyResult } from "./transfer-tax-penalty";

/**
 * 신고불성실가산세 표시 라벨.
 *
 * 가목(부정행위 40%)·나목(그 밖 10%)이 **혼합**되면 `penaltyRate`는 실효세율이라
 * 정수 %로 반올림해 「(20%)」처럼 적으면 국세기본법에 없는 세율로 읽힌다. 혼합이면 세율을 쓰지 않는다.
 */
export function formatFilingPenaltyLabel(f: FilingPenaltyResult): string {
  if (f.fraudSplit) return "신고불성실가산세 (가목·나목 혼합)";
  // 🔴 G-05 — §48② 감면이 붙으면 「20%」만 적는 라벨이 금액을 설명하지 못한다.
  if (f.lateFilingReductionRate > 0) {
    return (
      `신고불성실가산세 (${(f.penaltyRate * 100).toFixed(0)}%` +
      ` · 기한 후 신고 감면 ${Math.round(f.lateFilingReductionRate * 100)}%)`
    );
  }
  return `신고불성실가산세 (${(f.penaltyRate * 100).toFixed(0)}%)`;
}

/**
 * 신고불성실가산세 표시 산식.
 *
 * 혼합이면 §47의3①1호 가목·나목으로 분해해 적는다 — 실효세율을 곱한 문자열은
 * 표시 금액을 재현하지 못한다(실측: 기준 1억·부정행위분 3,300만 → 산식 20,000,000 vs 금액 19,900,000).
 */
export function formatFilingPenaltyFormula(
  f: FilingPenaltyResult,
  baseLabel = "납부세액",
): string {
  const s = f.fraudSplit;
  if (s) {
    const fraudPart = truncateToWon(applyRate(s.fraudBase, s.fraudRate));
    const normalPart = truncateToWon(applyRate(s.normalBase, s.normalRate));
    return (
      `가목 ${s.fraudBase.toLocaleString("ko-KR")} × ${(s.fraudRate * 100).toFixed(0)}% = ${fraudPart.toLocaleString("ko-KR")}` +
      ` + 나목 ${s.normalBase.toLocaleString("ko-KR")} × ${(s.normalRate * 100).toFixed(0)}% = ${normalPart.toLocaleString("ko-KR")}`
    );
  }
  const gross =
    `${baseLabel ? baseLabel + " " : ""}${f.penaltyBase.toLocaleString("ko-KR")}` +
    ` × ${(f.penaltyRate * 100).toFixed(0)}%`;
  // 🔴 G-05 — 감면이 있으면 「감면 전 − 감면액」까지 적어야 산식이 금액을 재현한다.
  if (f.lateFilingReductionRate > 0) {
    return (
      `${gross} = ${f.grossFilingPenalty.toLocaleString("ko-KR")}` +
      ` − 감면 ${Math.round(f.lateFilingReductionRate * 100)}%` +
      ` ${f.lateFilingReductionAmount.toLocaleString("ko-KR")}`
    );
  }
  return gross;
}

/**
 * 납부지연가산세 표시 라벨. 이자율 구간이 둘 이상이면 대표 이자율 하나를 적지 않는다.
 */
export function formatDelayedPaymentLabel(d: DelayedPaymentResult): string {
  if (d.breakdown.length > 1) {
    return `납부지연가산세 (총 ${d.elapsedDays}일 · 이자율 ${d.breakdown.length}구간)`;
  }
  return `납부지연가산세 (${d.elapsedDays}일 × ${(d.dailyRate * 100).toFixed(4)}%)`;
}

/**
 * 납부지연가산세 표시 산식.
 *
 * 구간이 둘 이상이면 구간별로 풀어 쓴다 — 단일 이자율 표기는 자기모순이 된다
 * (실측: 2021-12-01 기한 → 2022-06-01 납부에서 산식 4,004,000 vs 금액 4,229,000).
 */
export function formatDelayedPaymentFormula(
  d: DelayedPaymentResult,
  baseLabel = "미납세액",
): string {
  if (d.breakdown.length > 1) {
    return d.breakdown
      .map(
        (b) =>
          `${b.effectiveFrom} 시행분 ${b.days}일 × ${(b.dailyRate * 100).toFixed(4)}% = ${b.amount.toLocaleString("ko-KR")}`,
      )
      .join(" + ");
  }
  return `${baseLabel ? baseLabel + " " : ""}${d.unpaidTax.toLocaleString("ko-KR")} × ${d.elapsedDays}일 × ${(d.dailyRate * 100).toFixed(4)}%`;
}

/**
 * 양도세 결과에 실린 가산세 확인 필요 고지 — 소득세분·농특세분·수정신고분에서 모으고 같은 문구는 한 번만.
 * 가산세가 0원이어도 싣는다(기한 6/30 · 납부 7/1은 끝일이 가산세 유무를 가른다).
 */
export function transferPenaltyNotices(r: {
  penaltyDetail?: TransferTaxPenaltyResult;
  ruralSurtaxDelayedPenalty?: { delayed: DelayedPaymentResult };
  amendmentDetail?: { latePaymentNotice?: string };
}): string[] {
  const all = [
    r.penaltyDetail?.filingPenalty?.lateFilingNotice,
    r.penaltyDetail?.delayedPaymentPenalty?.notice,
    r.ruralSurtaxDelayedPenalty?.delayed.notice,
    r.amendmentDetail?.latePaymentNotice,
  ];
  return [...new Set(all.filter((n): n is string => !!n))];
}
