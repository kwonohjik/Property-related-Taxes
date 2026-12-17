"use client";

/**
 * EvaluationCommitteeResultCard — §54⑥ 결과 카드 (PR-K-4)
 *
 * 평가심의위 신청 결과 + Range Indicator + 신청 기한 카운트다운.
 * - METHOD_LABEL lookup으로 적용 방법 한글 표시
 * - deviationPct 한글 표시 ("보충적 대비 -3.75%")
 * - 신청 기한 카운트다운 (상속·증여 분기)
 * - 기한 초과 음수일 + rose 경고
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-evaluation-committee-section-54-6.plan.md PR-K-4
 */

import { useMemo } from "react";
import { EvaluationCommitteeRangeIndicator } from "./EvaluationCommitteeRangeIndicator";
import { SimilarListedComparisonResultTable } from "./SimilarListedComparisonResultTable";
import { SimilarListedSelectionResultTable } from "./SimilarListedSelectionResultTable";
import {
  METHOD_LABEL,
  type EvaluationCommitteeResult,
} from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";
import {
  evaluationCommitteeApplicationDeadline,
  evaluationCommitteeNotificationDeadline,
  daysUntilDeadline,
} from "@/lib/calc/evaluation-committee-deadline";
import { applicationDeadlineFromFiling } from "@/lib/calc/evaluation-committee-deadline";
import { notificationDeadlineFromFiling } from "@/lib/calc/evaluation-committee-deadline";
import { EVALUATION_COMMITTEE_HOLIDAY_NOTE } from "@/lib/calc/evaluation-committee-deadline";
import { toOptionalDate } from "@/lib/api/date-coerce";

function formatLocalDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export interface EvaluationCommitteeResultCardProps {
  result: EvaluationCommitteeResult | undefined;
  /** 납세자 신청 평가액 (1주당) — Range Indicator 마커용 */
  taxpayerPerShareValuation: number;
  /** 신청 기한 산정용 기준일 (상속개시일 or 증여일) */
  baseDate?: Date;
  /** 기한 산정 분기 */
  taxKind?: "inheritance" | "gift";
  /**
   * 법정신고기한 `YYYY-MM-DD` — 상위 화면이 계산해 넘긴다(상속 §67④ 비거주자 9개월 · 증여 §68① 단서).
   * 없으면 기준일에서 본문 기한(상속 6개월 · 증여 3개월)을 파생한다.
   */
  filingDeadline?: string;
  /** 오늘 날짜 (테스트 주입용) */
  today?: Date;
}

export function EvaluationCommitteeResultCard({
  result,
  taxpayerPerShareValuation,
  baseDate,
  taxKind,
  filingDeadline,
  today,
}: EvaluationCommitteeResultCardProps) {
  // 신청기한은 «신고기한 그 자체»가 아니다 (상증령 §49의2⑤ — IG-058).
  //   상속 = 신고기한 − 4개월 · 증여 = 신고기한 − 70일
  // 종전에는 신고기한을 그대로 D-N으로 찍어 상속은 4개월·증여는 70일 늦은 날짜를 안내했다.
  const deadlineInfo = useMemo(() => {
    if (!taxKind) return null;
    const filing = toOptionalDate(filingDeadline);
    let deadline: Date;
    let notifyBy: Date;
    if (filing) {
      deadline = applicationDeadlineFromFiling(filing, taxKind);
      notifyBy = notificationDeadlineFromFiling(filing, taxKind);
    } else {
      if (!baseDate) return null;
      deadline = evaluationCommitteeApplicationDeadline(baseDate, taxKind);
      notifyBy = evaluationCommitteeNotificationDeadline(baseDate, taxKind);
    }
    const days = daysUntilDeadline(deadline, today);
    return { deadline, notifyBy, days };
  }, [baseDate, taxKind, filingDeadline, today]);

  if (!result) return null;

  // 자동 선정이 막히면(동률·후보 0개·입력 형식 오류) 엔진이 비교평가액을 0으로 돌려준다 — 편차·범위·경고는 무의미해 숨긴다
  const selectionBlocked = result.similarListed?.selection?.status === "blocked";
  const deviationPctStr = (result.deviationPct * 100).toFixed(2);
  const deviationSign = result.deviationPct >= 0 ? "+" : "";

  return (
    <div
      className="rounded-lg border border-emerald-300 bg-emerald-50/30 p-4 space-y-3 dark:bg-emerald-950/40"
      data-testid="evaluation-committee-result-card"
    >
      <div className="flex items-center gap-2 pb-2 border-b border-emerald-200">
        <span className="text-emerald-700 text-base dark:text-emerald-400">⚖️</span>
        <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
          §54⑥ 평가심의위원회 신청 결과 (참고용)
        </h4>
      </div>

      <p className="text-caption text-emerald-700 dark:text-emerald-300/80">
        본 결과는 보충적 평가가액(⑥)을 대체하지 않습니다. 평가심의위 신청 후 인가 시
        납세자가 별도로 신고서에 반영해야 합니다.
      </p>

      {!selectionBlocked && (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded border border-emerald-200 bg-white dark:bg-gray-900 p-2">
          <p className="text-emerald-700 text-micro dark:text-emerald-300/70">적용 평가방법</p>
          <p
            className="font-semibold text-emerald-900 mt-1 dark:text-emerald-200"
            data-testid="evaluation-committee-result-method"
          >
            {METHOD_LABEL[result.method]}
          </p>
        </div>
        <div className="rounded border border-emerald-200 bg-white dark:bg-gray-900 p-2">
          <p className="text-emerald-700 text-micro dark:text-emerald-300/70">보충적 대비 편차</p>
          <p
            className={`font-semibold mt-1 ${
              result.isWithinRange ? "text-emerald-900 dark:text-emerald-200" : "text-rose-700 dark:text-rose-300"
            }`}
            data-testid="evaluation-committee-result-deviation"
          >
            {deviationSign}
            {deviationPctStr}%
          </p>
        </div>
      </div>
      )}

      {result.similarListed?.selection && <SimilarListedSelectionResultTable selection={result.similarListed.selection} />}
      {result.similarListed && !selectionBlocked && <SimilarListedComparisonResultTable result={result.similarListed} />}

      {!selectionBlocked && (
        <EvaluationCommitteeRangeIndicator
          supplementary={result.supplementary}
          taxpayer={taxpayerPerShareValuation}
          lower={result.lower}
          upper={result.upper}
          isWithinRange={result.isWithinRange}
        />
      )}

      {deadlineInfo && (
        <div
          className={`rounded border p-2 text-xs ${
            deadlineInfo.days < 0
              ? "border-rose-300 bg-rose-50 text-rose-800"
              : deadlineInfo.days <= 30
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "border-emerald-200 bg-white dark:bg-gray-900 text-emerald-800 dark:text-emerald-200"
          }`}
          data-testid="evaluation-committee-deadline-card"
        >
          <p className="font-semibold">
            평가심의위 신청 기한 (상증령 §49의2⑤ —{" "}
            {taxKind === "inheritance" ? "상속세 신고기한 만료 4개월 전" : "증여세 신고기한 만료 70일 전"})
          </p>
          <p className="mt-1">
            기한일: {formatLocalDate(deadlineInfo.deadline)} ·{" "}
            {deadlineInfo.days < 0 ? (
              <strong>{Math.abs(deadlineInfo.days)}일 초과 (신청 불가)</strong>
            ) : deadlineInfo.days === 0 ? (
              <strong>오늘 마감</strong>
            ) : (
              <strong>D-{deadlineInfo.days}</strong>
            )}
          </p>
          <p className="mt-0.5 text-micro opacity-80">
            통지기한 (§49의2⑥ —{" "}
            {taxKind === "inheritance" ? "신고기한 만료 1개월 전" : "신고기한 만료 20일 전"}):{" "}
            {formatLocalDate(deadlineInfo.notifyBy)}
          </p>
          <p className="mt-0.5 text-micro opacity-80" data-testid="evaluation-committee-deadline-holiday-note">
            {EVALUATION_COMMITTEE_HOLIDAY_NOTE}
          </p>
        </div>
      )}

      {!selectionBlocked && result.warnings.length > 0 && (
        <div
          className="rounded border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-2 text-xs text-rose-800 dark:text-rose-200"
          data-testid="evaluation-committee-result-warnings"
        >
          {result.warnings.map((w, i) => (
            <p key={i}>⚠ {w.message}</p>
          ))}
        </div>
      )}
    </div>
  );
}
