"use client";

/**
 * SimilarListedComparisonResultTable — 유사상장법인 주가 비교평가액 계산 표 (별지 제4호 서식 3·4번 재현)
 *
 * 법인별: 2개월간 종가평균액 · 1주당 경상이익 · 1주당 순자산가액 · 비교평가비율 · 비교평가액(종가평균 × 비율)
 * 하단: 합계 · 평균(원 단위 이하 절사) · 최소 평가액(순자산가치 × 80%) · 비교평가액(큰 금액) · 최대주주 할증평가액
 */

import type { EvaluationCommitteeResult } from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";

const fmt = (n: number) => n.toLocaleString("ko-KR");
const fmtRatio = (hundredths: number) => (hundredths / 100).toFixed(2);
const NUM = "px-2 py-1 text-right font-mono tabular-nums";

export function SimilarListedComparisonResultTable({
  result,
}: {
  result: NonNullable<EvaluationCommitteeResult["similarListed"]>;
}) {
  // 2 → 「2를」, 3 → 「3을」 (가중치는 2·3뿐 — 운영규정 §21②)
  const withObj = (w: number) => `${w}${w === 2 ? "를" : "을"}`;
  const weightText = `경상이익 비율에 ${withObj(result.incomeWeight)}, 순자산가액 비율에 ${withObj(result.netAssetWeight)} 곱해 더한 뒤 5로 나눈 값`;
  return (
    <div className="space-y-2" data-testid="similar-listed-result">
      <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
        유사상장법인 주가 비교평가액 (평가심의위원회 운영규정 §21)
      </p>
      <div className="overflow-x-auto rounded border border-emerald-200 bg-white dark:bg-gray-900">
        <table className="w-full text-xs">
          <thead className="bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <tr>
              <th className="px-2 py-1 text-left">법인명</th>
              <th className="px-2 py-1 text-right">2개월간 종가평균액</th>
              <th className="px-2 py-1 text-right">1주당 경상이익</th>
              <th className="px-2 py-1 text-right">1주당 순자산가액</th>
              <th className="px-2 py-1 text-right">비교평가비율</th>
              <th className="px-2 py-1 text-right">비교평가액</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((r, i) => (
              <tr key={i} className="border-t border-emerald-100" data-testid={`similar-listed-row-${i}`}>
                <td className="px-2 py-1">{r.name.trim() || `유사상장법인 ${i + 1}`}</td>
                <td className={NUM}>{fmt(r.avgClosingPrice)}</td>
                <td className={NUM}>{fmt(r.perShareOrdinaryIncome)}</td>
                <td className={NUM}>{fmt(r.perShareNetAsset)}</td>
                <td className={NUM} data-testid={`similar-listed-ratio-${i}`}>{fmtRatio(r.ratioHundredths)}</td>
                <td className={NUM} data-testid={`similar-listed-value-${i}`}>{fmt(r.comparisonValue)}</td>
              </tr>
            ))}
            <tr className="border-t border-emerald-200 font-semibold">
              <td className="px-2 py-1" colSpan={5}>합계</td>
              <td className={NUM} data-testid="similar-listed-sum">{fmt(result.sum)}</td>
            </tr>
            <tr className="border-t border-emerald-100 font-semibold">
              <td className="px-2 py-1" colSpan={5}>평균값 (합계를 유사상장법인 수 {result.rows.length}로 나눈 값, 원 단위 이하 절사)</td>
              <td className={NUM} data-testid="similar-listed-average">{fmt(result.average)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-xs">
        <dt>최소 평가액 (보충적 평가의 1주당 순자산가치 {fmt(result.netAssetValuePerShare)}원 × 80%)</dt>
        <dd className={NUM} data-testid="similar-listed-minimum">{fmt(result.minimumValue)}</dd>
        <dt className="font-semibold">
          유사상장법인 주가 비교평가액 (평균값과 최소 평가액 중 큰 금액
          {result.minimumApplied ? " — 최소 평가액 적용" : " — 평균값 적용"})
        </dt>
        <dd className={`${NUM} font-semibold`} data-testid="similar-listed-comparison-value">
          {fmt(result.comparisonValue)}
        </dd>
        {result.premiumPerShare !== undefined && (
          <>
            <dt>
              최대주주 할증평가액 (비교평가액 × {((1 + result.premiumRate) * 100).toFixed(0)}% — 상증법 §63③)
            </dt>
            <dd className={NUM} data-testid="similar-listed-premium">{fmt(result.premiumPerShare)}</dd>
          </>
        )}
      </dl>

      <p className="text-micro leading-snug text-muted-foreground">
        비교평가비율 = {weightText}
        {result.incomeWeight === 2 ? " — 부동산과다보유법인(운영규정 §21② 단서)" : ""}. 경상이익 비율은 평가대상 법인의
        1주당 경상이익을 유사상장법인의 1주당 경상이익으로 나눈 값이고, 순자산가액 비율은 1주당 순자산가액끼리 같은
        방식으로 나눈 값입니다. 비율은 소수점 셋째 자리에서
        반올림했습니다(교재 방식 — 운영규정 §21 본문과 별지 제4호 서식 작성요령에는 반올림 문구가 없습니다). 법인별
        비교평가액은 원 미만을 절사합니다.
      </p>
    </div>
  );
}
