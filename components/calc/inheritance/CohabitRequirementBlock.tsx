"use client";

/**
 * CohabitRequirementBlock — §23의2①1호 동거기간 입력 블록 (Phase 4, G3)
 *
 * 동거주택 ToggleCard ON 시 노출.
 * - cohabitStartDate: 동거 시작일 (DateInput)
 * - cohabitReasons: §23의2② 부득이 사유 배열 (CohabitReasonList, Phase 4 신규)
 *   → cohabitExcludedYears(DecimalInput, @deprecated Phase 2)는 숨김 처리
 * - 동거연수 미리보기 (useMemo — calcCohabitYears 5인수, useEffect 금지)
 * - 10년 미만 rose/amber 경고 배지 (자동 배제 아님, 검증용)
 *
 * G6 겸용주택·오피스텔 적용 범위 hint 포함.
 *
 * 800줄 정책: HeirComposition.tsx 인라인 금지 — 별도 파일 분리.
 */

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { CohabitReasonList } from "./CohabitReasonList";
import { calcCohabitYears } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { formatCohabitPeriod } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import type { CohabitReason } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { CohabitYearsResult } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";

interface CohabitRequirementBlockProps {
  /** Heir.cohabitStartDate */
  cohabitStartDate: string | undefined;
  /**
   * Heir.cohabitReasons — 3-state Optional:
   *   undefined = 사유 미입력(legacy fallback)
   *   []        = 사유 활성, 빈 목록
   *   [...]     = 사유 데이터
   */
  cohabitReasons: CohabitReason[] | undefined;
  /** Heir.cohabitExcludedYears (@deprecated — legacy fallback 전달 전용, UI 입력 불가) */
  cohabitExcludedYears: number | undefined;
  /** 상속인 생년월일 (미성년 기간 제외 판정용) */
  birthDate: string | undefined;
  /** 상속개시일 (연수 계산 기준일) */
  deathDate: string | undefined;
  onChange: (patch: {
    cohabitStartDate?: string;
    cohabitReasons?: CohabitReason[] | undefined;
  }) => void;
}

export function CohabitRequirementBlock({
  cohabitStartDate,
  cohabitReasons,
  cohabitExcludedYears,
  birthDate,
  deathDate,
  onChange,
}: CohabitRequirementBlockProps) {
  // 부득이 사유 토글 ON 여부: cohabitReasons !== undefined
  const hasReasonMode = cohabitReasons !== undefined;

  // 동거연수 미리보기 — calcCohabitYears 5인수 (useEffect → store 미러링 금지)
  const preview: CohabitYearsResult | null = useMemo(() => {
    if (!cohabitStartDate || !deathDate) return null;
    try {
      return calcCohabitYears(
        cohabitStartDate,
        deathDate,
        birthDate,
        cohabitReasons,                    // Phase 4: reasons 배열 전달
        cohabitExcludedYears ?? 0,         // legacy fallback (reasons===undefined 시만 사용)
      );
    } catch {
      return null;
    }
  }, [cohabitStartDate, deathDate, birthDate, cohabitReasons, cohabitExcludedYears]);

  return (
    <div
      className="ml-4 rounded-lg border border-violet-200 bg-violet-50/40 dark:border-violet-700 dark:bg-violet-900/20 p-3 space-y-3"
      data-testid="cohabit-requirement-block"
    >
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-200 dark:bg-violet-800 text-micro font-bold text-violet-800 dark:text-violet-200 select-none">
          G3
        </span>
        <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
          §23의2①1호 동거기간 검증 (선택 입력)
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <LawArticleModal legalBasis="상증법 §23의2" label="§23의2 동거주택공제" />
        <LawArticleModal legalBasis="상증령 §20의2" label="상증령 §20의2 부득이사유" />
      </div>

      <CollapsibleHintCard tone="violet" summary="§23의2 동거주택공제 요건 안내">
        <p className="text-violet-700 dark:text-violet-400 leading-relaxed">
          동거 시작일을 입력하면 10년 이상 요건 충족 여부를 미리 확인할 수 있습니다.
          상속개시일부터 소급 10년 이상(미성년자 기간 제외, 2016.1.1.~) 동거가 요건입니다.
          미입력 시 동거주택 체크박스 확인 상태를 그대로 신뢰합니다.
        </p>
      </CollapsibleHintCard>

      {/* 동거 시작일 */}
      <div className="space-y-1" data-testid="cohabit-start-date-input">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          동거 시작일 <span className="text-gray-600 dark:text-gray-400 font-normal">(선택)</span>
        </label>
        <DateInput
          value={cohabitStartDate ?? ""}
          onChange={(v) => onChange({ cohabitStartDate: v || undefined })}
        />
      </div>

      {/* §23의2② 부득이 사유 — Phase 4: 3-state 토글 + 배열 입력 */}
      <div className="space-y-2">
        <ToggleCard
          lawLinks="상증법"
          tone="violet"
          size="sm"
          title="§23의2② 부득이한 사유 있음"
          description="징집·취학·근무상 형편·질병 치료나 요양 등으로 함께 살지 못한 기간을 입력"
          checked={hasReasonMode}
          onCheckedChange={(v) => {
            if (v) {
              // ON: 활성 빈 배열로 전환 (3-state: [] = 활성 빈)
              onChange({ cohabitReasons: [] });
            } else {
              // OFF: undefined로 복귀 (legacy fallback 경로)
              onChange({ cohabitReasons: undefined });
            }
          }}
          data-testid="cohabit-reasons-toggle"
        />

        {hasReasonMode && (
          <CohabitReasonList
            reasons={cohabitReasons!}
            onChange={(reasons) => onChange({ cohabitReasons: reasons })}
          />
        )}

        {/* @deprecated cohabitExcludedYears — 구 이력 값이 있을 때만 안내 표시 */}
        {!hasReasonMode && (cohabitExcludedYears ?? 0) > 0 && (
          <div className="rounded border border-amber-200 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-900/20 px-2 py-1.5 text-micro text-amber-700 dark:text-amber-300">
            이전에 입력한 제외 연수({cohabitExcludedYears}년)가 있습니다.
            정확한 계산을 위해 위 &ldquo;부득이한 사유 있음&rdquo; 토글을 켜서 사유별로 입력해주세요.
          </div>
        )}

        {!hasReasonMode && (cohabitExcludedYears ?? 0) === 0 && (
          <p className="text-micro text-violet-700 dark:text-violet-400">
            징집·취학·근무상 형편·질병 치료나 요양(상증령 §20의2②)으로 함께 살지 못한 기간은 계속
            동거로 보되 동거기간에는 넣지 않습니다. 그 밖의 이유로 따로 산 적이 있으면 다시 함께 산 날을
            동거 시작일로 넣으세요.
          </p>
        )}
      </div>

      {/* 동거 시작일 미입력 안내 hint (계산 차단 아님 — 안내만) */}
      {!cohabitStartDate && (
        <div
          className="rounded-md border border-amber-200 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-900/20 p-2.5 text-caption text-amber-700 dark:text-amber-300"
          data-testid="cohabit-start-date-missing-hint"
        >
          동거 시작일을 입력하지 않으면 동거 10년 요건이 확인되지 않습니다.
          입력하지 않아도 계산은 진행되며, 최종 판단은 신고 시 결정됩니다.
        </div>
      )}

      {/* 동거연수 미리보기 */}
      {preview && (
        <div
          className={`rounded-md border p-2.5 space-y-1 text-xs ${
            preview.meetsRequirement
              ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-900/20"
              : "border-rose-200 bg-rose-50/60 dark:border-rose-700 dark:bg-rose-900/20"
          }`}
          data-testid="cohabit-years-preview"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <span
              className={
                preview.meetsRequirement
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-rose-700 dark:text-rose-300"
              }
            >
              {preview.meetsRequirement ? "✓ 10년 요건 충족" : "⚠ 10년 요건 미달"}
            </span>
          </div>
          <div className="text-gray-600 dark:text-gray-400 space-y-0.5">
            <p>
              산입 기간 합계:{" "}
              <strong>{formatCohabitPeriod(preview.rawYears, preview.rawMonths)}</strong>
              {preview.minorYearsDeducted > 0 && (
                <span className="text-amber-700 dark:text-amber-400">
                  {" "}(미성년 {preview.minorYearsDeducted}년 제외)
                </span>
              )}
            </p>
            {preview.restartDate && (
              <p className="text-amber-700 dark:text-amber-400" data-testid="cohabit-years-restart">
                동거가 끊겨 {preview.restartDate}부터 다시 셉니다
              </p>
            )}
            {(preview.reasonExcludedDays ?? 0) > 0 && (
              <p>
                부득이 사유 제외:{" "}
                <span className="text-amber-700 dark:text-amber-400">
                  {preview.reasonExcludedDays!.toLocaleString("ko-KR")}일
                </span>
              </p>
            )}
            {preview.usedLegacyFallback && (
              <p>
                부득이 사유 제외:{" "}
                <span className="text-amber-700 dark:text-amber-400">{preview.reasonExcludedYears}년</span> (수동 입력값 사용)
              </p>
            )}
            <p>
              유효 동거기간:{" "}
              <strong
                className={
                  preview.meetsRequirement
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-rose-700 dark:text-rose-300"
                }
              >
                {formatCohabitPeriod(preview.effectiveYears, preview.effectiveMonths)}
              </strong>
            </p>
          </div>

          {preview.hasReconstructionLeaseNote && (
            <p className="text-emerald-700 dark:text-emerald-400 text-micro">
              재건축 기간 전세로 함께 산 기간을 동거기간에 넣었습니다(재산세과-248 — 확인 필요).
            </p>
          )}

          {!preview.meetsRequirement && (
            <p className="text-rose-700 dark:text-rose-400 text-micro">
              동거기간이 10년 미만입니다 — 이 상속인의 동거주택 지분은 동거주택 상속공제(§23의2①1호)에서 제외됩니다.
              계산기는 동거주택 지분을 받은 상속인마다 따로 판정합니다. 부득이한 사유로 함께 살지 못한
              기간이 있으면 위 토글을 켜고 입력하세요.
            </p>
          )}
        </div>
      )}

      {/* G6 겸용주택·오피스텔 적용 범위 안내 (조합원입주권·분양권은 자산 카드 RadioCardGroup으로 대체) */}
      <CollapsibleHintCard tone="sky" summary="§23의2 적용 범위 안내 (G6)">
        <div className="text-sky-700 dark:text-sky-300 space-y-0.5">
          <p>• 겸용주택: 주택 면적이 주택 외 면적보다 큰 경우 전부 주택으로 봄</p>
          <p>• 상시주거용 오피스텔: 실제 주거 사용 확인 시 적용 가능</p>
        </div>
      </CollapsibleHintCard>
    </div>
  );
}
