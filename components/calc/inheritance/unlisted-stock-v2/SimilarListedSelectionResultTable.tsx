"use client";

/**
 * SimilarListedSelectionResultTable — 유사상장법인 자동 선정 결과 (평가심의위원회 운영규정 §19·§20)
 *
 * 후보마다 업종 단계·일반기준·규모기준·제외 여부·자본이익률·결과(선정/탈락 사유) — 별지 제4호 서식 부표2의 판정 축.
 * 선정이 막히면(blocked) 엔진 `blockedMessage`를 그대로 보여 준다(⑧·⑫와 같은 문구).
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE } from "@/components/calc/shared/tones";
import type {
  SimilarListedCandidateVerdict,
  SimilarListedRejectCode,
  SimilarListedSelectionResult,
} from "@/lib/tax-engine/property-valuation/similar-listed-selection";

const REJECT_LABEL = {
  excluded_entity: "선정 제외 법인",
  general_criteria: "일반기준 미충족",
  non_positive_metrics: "1주당 경상이익·순자산가액이 양수 아님",
  scale_assets: "자산총계 5배 초과",
  scale_sales: "매출액 5배 초과",
  industry: "업종 불일치",
  not_in_level: "적용 업종 단계 밖",
  rank_out: "상·하위 2위 밖",
  tie_blocked: "자본이익률 동률",
} satisfies Record<SimilarListedRejectCode, string>;

const LEVEL_LABEL: Record<number, string> = { 5: "세세분류", 4: "세분류", 3: "소분류", 2: "중분류" };

const TH = "px-2 py-1 text-left";
const TD_NUM = "px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap";

function Mark({ ok }: { ok: boolean }) {
  return <span aria-label={ok ? "충족" : "미충족"}>{ok ? "○" : "×"}</span>;
}

function resultOf(v: SimilarListedCandidateVerdict): { text: string; selected: boolean } {
  // side가 없으면 1개 선정(§20① 단서) — 상위·하위로 가르지 않는다
  if (v.selected) return { text: `${v.side === "upper" ? "상위 " : v.side === "lower" ? "하위 " : ""}선정`, selected: true };
  return { text: v.rejectCode ? REJECT_LABEL[v.rejectCode] : "탈락", selected: false };
}

export function SimilarListedSelectionResultTable({ selection }: { selection: SimilarListedSelectionResult }) {
  const blocked = selection.status === "blocked";
  const selectedCount = selection.verdicts.filter((v) => v.selected).length;
  const showTable = selection.verdicts.length > 0 && selection.blockedReason !== "invalid_input";

  return (
    <div className="space-y-2" data-testid="similar-listed-sel-result">
      <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
        유사상장법인 자동 선정 (평가심의위원회 운영규정 §19·§20)
      </p>

      {blocked && (
        <div
          role="alert"
          data-testid="similar-listed-sel-blocked"
          data-reason={selection.blockedReason}
        >
          <ToneCard tone="rose">
            <p className={`text-xs ${TONE.rose.title}`}>{selection.blockedMessage}</p>
          </ToneCard>
        </div>
      )}

      {!blocked && (
        <p className="text-xs text-emerald-900 dark:text-emerald-200" data-testid="similar-listed-sel-level">
          적용 업종 단계 {selection.appliedLevelLabel} · 선정 {selectedCount}개 · 평가대상 자본이익률{" "}
          <span className="font-mono tabular-nums" data-testid="similar-listed-sel-target-rate-result">
            {selection.target.roeText}
          </span>
          {selection.capApplied ? " (도·소매·소비자용품 수리업 — 소분류까지)" : ""}
          {selection.singleSelection ? " · 1개 선정 (운영규정 §20① 단서)" : ""}
        </p>
      )}

      {showTable && (
        <div className="overflow-x-auto rounded border border-emerald-200 bg-white dark:border-emerald-800 dark:bg-gray-900">
          <table className="w-full text-xs">
            <thead className="bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              <tr>
                <th className={TH}>법인명</th>
                <th className={TH}>업종</th>
                <th className={TH}>일반기준</th>
                <th className={TH}>규모기준</th>
                <th className={TH}>제외 법인</th>
                <th className="px-2 py-1 text-right">자본이익률</th>
                <th className={TH}>결과</th>
              </tr>
            </thead>
            <tbody>
              {selection.verdicts.map((v, i) => {
                const result = resultOf(v);
                return (
                  <tr key={i} className="border-t border-emerald-100 dark:border-emerald-900" data-testid={`similar-listed-sel-row-${i}`}>
                    <td className="px-2 py-1">{v.name.trim() || `후보 ${i + 1}`}</td>
                    <td className="px-2 py-1" data-testid={`similar-listed-sel-industry-${i}`}>
                      {v.industryOk ? LEVEL_LABEL[v.matchedPrefixLen] : "불일치"}
                    </td>
                    <td className="px-2 py-1" data-testid={`similar-listed-sel-general-r-${i}`}>
                      <Mark ok={v.generalOk && v.positiveOk} />
                    </td>
                    <td className="px-2 py-1" data-testid={`similar-listed-sel-scale-${i}`}>
                      <Mark ok={v.scaleAssetsOk && v.scaleSalesOk} />
                    </td>
                    <td className="px-2 py-1" data-testid={`similar-listed-sel-excluded-r-${i}`}>
                      {v.entityOk ? "—" : "해당"}
                    </td>
                    <td className={TD_NUM} data-testid={`similar-listed-sel-rate-r-${i}`}>
                      {v.roeText}
                    </td>
                    <td className="px-2 py-1" data-testid={`similar-listed-sel-result-${i}`}>
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs ${result.selected ? TONE.emerald.badge : TONE.slate.badge}`}
                      >
                        {result.text}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selection.unverifiedDivision95 && (
        <p className="text-caption text-muted-foreground" data-testid="similar-listed-sel-note-95">
          평가대상 업종코드 95는 소분류까지만 적용했습니다 — 소비자용품 수리업 해당 여부 확인 필요
        </p>
      )}
      <p className="text-caption text-muted-foreground">
        일반·규모기준을 충족한 법인 중 세세분류부터 순차로 2개 이상을 고르고, 자본이익률이 가까운 상위 2·하위 2개를
        선정합니다 (평가심의위원회 운영규정 §19·§20)
      </p>
    </div>
  );
}
