"use client";

/**
 * CohabitReasonList — §23의2② 부득이한 사유 배열 입력 위젯 (Phase 4)
 *
 * CohabitRequirementBlock 내부에서 사용.
 * - 3-state Optional 패턴: undefined(미사용) / [](활성 빈) / [...](데이터)
 * - 각 행: 유형 Select + 시작일·종료일 + 삭제(rose) · 요양은 질병 요건 질문(3-state)
 * - 행별 효과 배지: 제외(−) rose / 산입(+) emerald / 동거 단절 amber — 효과는 엔진 `cohabitReasonEffect`
 *
 * 800줄 정책: CohabitRequirementBlock에서 분리.
 */

import { DateInput } from "@/components/ui/date-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { COHABIT_EFFECT_LABEL } from "@/lib/calc/cohabit-reason-labels";
import { COHABIT_REASON_BASIS } from "@/lib/calc/cohabit-reason-labels";
import { COHABIT_REASON_NAME } from "@/lib/calc/cohabit-reason-labels";
import { cohabitReasonEffect } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { INH } from "@/lib/tax-engine/legal-codes";
import type { CohabitReasonBreakdown } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { CohabitReason, CohabitReasonType } from "@/lib/tax-engine/types/inheritance-gift.types";

// ============================================================
// 상수
// ============================================================

/** 효과별 배지 스타일 (정적 매핑 — dynamic class JIT purge 방지) */
const EFFECT_BADGE: Record<CohabitReasonBreakdown["effect"], string> = {
  excluded:
    "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-700",
  included:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700",
  not_recognized:
    "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700",
};

const REASON_TYPES: CohabitReasonType[] = [
  "conscription",
  "mobilization",
  "schooling",
  "work",
  "medical",
  "reconstruction_lease",
  "overseas_grad",
];

// ============================================================
// Props
// ============================================================

interface CohabitReasonListProps {
  /**
   * 3-state: undefined=미사용(위젯 숨김) / []=활성 빈 / [...]=데이터
   * 부모(CohabitRequirementBlock)가 토글을 제어하고
   * 이 컴포넌트는 항상 배열([] 또는 [...])을 받음.
   */
  reasons: CohabitReason[];
  onChange: (reasons: CohabitReason[]) => void;
}

// ============================================================
// 개별 행 컴포넌트
// ============================================================

interface ReasonRowProps {
  reason: CohabitReason;
  index: number;
  onUpdate: (patch: Partial<CohabitReason>) => void;
  onRemove: () => void;
}

function ReasonRow({ reason, index, onUpdate, onRemove }: ReasonRowProps) {
  const effect = cohabitReasonEffect(reason);
  const unanswered = reason.type === "medical" && reason.needsOverOneYearTreatment === undefined;

  return (
    <div
      className="rounded-md border border-violet-100 dark:border-violet-800 bg-white dark:bg-violet-950/30 p-2.5 space-y-2"
      data-testid={`cohabit-reason-row-${index}`}
    >
      {/* 행 헤더: 번호 + 효과 배지 + 삭제 */}
      <div className="flex items-center gap-2">
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-800 text-micro font-bold text-violet-700 dark:text-violet-300 select-none">
          {index + 1}
        </span>
        <span
          className={`text-micro font-semibold px-1.5 py-0.5 rounded border ${EFFECT_BADGE[effect]}`}
          data-testid={`cohabit-reason-effect-badge-${index}`}
        >
          {unanswered ? "질병 요건 답 필요" : COHABIT_EFFECT_LABEL[effect]}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="ml-auto text-micro text-rose-700 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-200 font-medium"
          data-testid={`cohabit-reason-remove-${index}`}
          aria-label={`${index + 1}번 사유 삭제`}
        >
          삭제
        </button>
      </div>

      {/* 유형 Select */}
      <div className="space-y-0.5">
        <label className="block text-micro font-medium text-gray-600 dark:text-gray-400">
          사유 유형
        </label>
        <Select
          value={reason.type}
          onValueChange={(v) => onUpdate({ type: v as CohabitReasonType, needsOverOneYearTreatment: undefined })}
        >
          <SelectTrigger
            className="h-8 text-xs"
            data-testid={`cohabit-reason-type-select-${index}`}
          >
            <SelectValue placeholder="유형 선택" />
          </SelectTrigger>
          <SelectContent>
            {REASON_TYPES.map((t) => (
              <SelectItem key={t} value={t} className="text-xs">
                {COHABIT_REASON_NAME[t]} — {COHABIT_REASON_BASIS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* 시작일·종료일 */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-0.5">
          <label className="block text-micro font-medium text-gray-600 dark:text-gray-400">
            따로 살기 시작한 날
          </label>
          <DateInput
            value={reason.startDate}
            onChange={(v) => onUpdate({ startDate: v })}
            data-testid={`cohabit-reason-start-${index}`}
          />
        </div>
        <div className="space-y-0.5">
          <label className="block text-micro font-medium text-gray-600 dark:text-gray-400">
            다시 함께 산 날
          </label>
          <DateInput
            value={reason.endDate}
            onChange={(v) => onUpdate({ endDate: v })}
            data-testid={`cohabit-reason-end-${index}`}
          />
          <p className="text-micro text-muted-foreground">상속개시일까지 떨어져 살았으면 상속개시일을 넣습니다.</p>
        </div>
      </div>

      {/* 유형별 안내/경고 */}
      {reason.type === "overseas_grad" && (
        <div
          className="rounded border border-amber-200 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/20 px-2 py-1.5 text-micro text-amber-700 dark:text-amber-300"
          data-testid={`cohabit-reason-overseas-warning-${index}`}
        >
          국외 학교 취학은 부득이한 사유에 해당하지 않습니다({INH.COHABIT_REASON_RULE} 1호 · 사전-2024-법규재산-0419). 동거가
          끊긴 것으로 보고 다시 함께 산 날부터 10년을 셉니다. 국내 대학원은 「취학」을 고르세요.
        </div>
      )}
      {reason.type === "medical" && (
        <div className="space-y-1" data-testid={`cohabit-reason-medical-${index}`}>
          <p className="text-micro font-medium text-violet-700 dark:text-violet-300">
            1년 이상의 치료나 요양이 필요한 질병인가요? ({INH.COHABIT_REASON_RULE} 3호 — 떨어져 산 기간이 아니라 질병의 요건입니다)
          </p>
          <RadioCardGroup
            name={`cohabit-reason-medical-${index}`}
            tone="violet"
            layout="inline"
            value={reason.needsOverOneYearTreatment === undefined ? "" : reason.needsOverOneYearTreatment ? "yes" : "no"}
            onChange={(v) => onUpdate({ needsOverOneYearTreatment: v === "yes" })}
            options={[
              { value: "yes", label: "예 — 떨어져 산 날만 뺍니다" },
              { value: "no", label: "아니오 — 동거가 끊긴 것으로 봅니다" },
            ]}
          />
        </div>
      )}
      {reason.type === "mobilization" && (
        <div
          className="rounded border border-amber-200 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/20 px-2 py-1.5 text-micro text-amber-700 dark:text-amber-300"
          data-testid={`cohabit-reason-mobilization-note-${index}`}
        >
          시행령({INH.COHABIT_REASON_CONSCRIPTION})에는 「징집」만 적혀 있습니다. 징집과 같게 계산하고 결과에 확인 필요를 표시합니다.
          집에서 출퇴근했으면 함께 산 기간이므로 넣지 마세요.
        </div>
      )}
      {reason.type === "reconstruction_lease" && (
        <div className="rounded border border-emerald-200 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-900/20 px-2 py-1 text-micro text-emerald-700 dark:text-emerald-300">
          재건축 기간 전세로 함께 산 기간은 동거기간에 넣습니다(재산세과-248, 2012.7.4.). 그 뒤 다시 확인한 회신은 찾지
          못했습니다(확인 필요). 따로 살았으면 이 사유가 아닙니다.
        </div>
      )}
    </div>
  );
}

// ============================================================
// 메인 컴포넌트
// ============================================================

export function CohabitReasonList({ reasons, onChange }: CohabitReasonListProps) {
  function addReason() {
    onChange([
      ...reasons,
      { type: "conscription", startDate: "", endDate: "" } as CohabitReason,
    ]);
  }

  function updateReason(index: number, patch: Partial<CohabitReason>) {
    const next = reasons.map((r, i) => (i === index ? { ...r, ...patch } : r));
    onChange(next);
  }

  function removeReason(index: number) {
    onChange(reasons.filter((_, i) => i !== index));
  }

  return (
    <div className="space-y-2" data-testid="cohabit-reason-list">
      {reasons.length === 0 && (
        <p className="text-micro text-violet-700 dark:text-violet-400 italic">
          사유 행이 없습니다. 아래 &ldquo;사유 추가&rdquo; 버튼으로 입력하세요.
        </p>
      )}

      {reasons.map((reason, index) => (
        <ReasonRow
          key={index}
          reason={reason}
          index={index}
          onUpdate={(patch) => updateReason(index, patch)}
          onRemove={() => removeReason(index)}
        />
      ))}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={addReason}
        className="w-full text-xs border-violet-300 text-violet-700 dark:border-violet-600 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-900/30"
        data-testid="cohabit-reason-add-button"
      >
        + 사유 추가
      </Button>
    </div>
  );
}
