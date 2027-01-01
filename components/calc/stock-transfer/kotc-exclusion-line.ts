/**
 * K-OTC 과세 제외 판정 한 줄 (소득세법 §94①3 나목 단서 · 같은 법 시행령 §157③) —
 * 입력 화면 미리보기와 결과 카드가 같은 문장을 쓴다. 값은 엔진 술어 `judgeKotcExclusionMajor`의 것이다.
 */
import type { KotcExclusionJudgment } from "@/lib/tax-engine/stock-transfer/stock-classification";

/** 소수 비율 → % (기준 경계가 반올림으로 뒤집혀 보이지 않게 4자리까지) */
const pct = (ratio: number) => (ratio * 100).toLocaleString("ko-KR", { maximumFractionDigits: 4 });

export function kotcExclusionLine(j: KotcExclusionJudgment): string {
  const verdict = j.isMajor ? "대주주이므로 과세 제외 미적용" : "대주주 아님";
  return `합산 지분율 ${pct(j.shareRatio)}% (기준 ${pct(j.ratioThreshold)}%) · 합산 시가총액 ${j.marketCap.toLocaleString("ko-KR")} (기준 ${j.capThreshold.toLocaleString("ko-KR")}) → ${verdict}`;
}
