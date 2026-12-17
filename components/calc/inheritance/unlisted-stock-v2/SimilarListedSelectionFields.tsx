"use client";

/**
 * SimilarListedSelectionFields — 「후보에서 자동 선정」 입력 (평가심의위원회 운영규정 §19·§20)
 *
 * 순서 = 엔진 순서: 평가대상(직전 사업연도) → 후보 목록 → 평가대상 1주당 두 값(§21 비교용, 직접 입력과 공용).
 * 결과(선정표·비교평가표)는 EvaluationCommitteeResultCard가 엔진 결과로 그린다.
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { SimilarListedComparisonInput } from "@/lib/tax-engine/property-valuation/similar-listed-comparison";
import {
  SIMILAR_LISTED_MAX_CANDIDATES,
  SIMILAR_LISTED_UNVERIFIED_DIVISION,
  type SimilarListedCandidate,
  type SimilarListedSelectionInput,
  type SimilarListedSelectionTarget,
} from "@/lib/tax-engine/property-valuation/similar-listed-selection";
import { IndustryCodeInput, SimilarListedCandidateCard } from "./SimilarListedCandidateCard";
import { SimilarListedTargetPerShareFields } from "./SimilarListedTargetPerShareFields";
import { makeEmptyCandidate } from "./similar-listed-selection-form";

export interface SimilarListedSelectionFieldsProps {
  /** 계산기 입력 전체 — 평가대상 1주당 두 값을 함께 수정한다 */
  value: SimilarListedComparisonInput;
  selection: SimilarListedSelectionInput;
  onChange: (next: SimilarListedComparisonInput) => void;
}

export function SimilarListedSelectionFields({ value, selection, onChange }: SimilarListedSelectionFieldsProps) {
  const { target, candidates } = selection;
  const setSelection = (next: SimilarListedSelectionInput) => onChange({ ...value, selection: next });
  const setTarget = (patch: Partial<SimilarListedSelectionTarget>) =>
    setSelection({ ...selection, target: { ...target, ...patch } });
  const setCandidate = (idx: number, patch: Partial<SimilarListedCandidate>) =>
    setSelection({ ...selection, candidates: candidates.map((c, i) => (i === idx ? { ...c, ...patch } : c)) });

  return (
    <div className="space-y-3" data-testid="similar-listed-sel-form">
      <ToneCard tone="sky" title="평가대상 법인 — 직전 사업연도" bodyClassName="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2" data-testid="similar-listed-sel-target">
          <FieldCard
            label="업종코드"
            hint="세세분류 5자리"
            warning={
              target.industryCode.startsWith(SIMILAR_LISTED_UNVERIFIED_DIVISION)
                ? "중분류 95(소비자용품 수리업)는 소분류까지만 적용합니다 — 해당 여부 확인 필요"
                : undefined
            }
            stacked
          >
            <IndustryCodeInput
              value={target.industryCode}
              onChange={(v) => setTarget({ industryCode: v })}
              ariaLabel="평가대상 업종코드"
              testId="similar-listed-sel-target-code"
            />
          </FieldCard>
          <FieldCard label="자산총계" stacked>
            <CurrencyInput
              label="평가대상 자산총계"
              hideLabel
              hideUnit
              placeholder=""
              value={String(target.totalAssets || "")}
              onChange={(raw) => setTarget({ totalAssets: parseAmount(raw) })}
              data-testid="similar-listed-sel-target-assets"
            />
          </FieldCard>
          <FieldCard label="매출액" stacked>
            <CurrencyInput
              label="평가대상 매출액"
              hideLabel
              hideUnit
              placeholder=""
              value={String(target.sales || "")}
              onChange={(raw) => setTarget({ sales: parseAmount(raw) })}
              data-testid="similar-listed-sel-target-sales"
            />
          </FieldCard>
          <FieldCard label="당기순이익" hint="손실이면 앞에 -를 붙여 입력" stacked>
            <CurrencyInput
              label="평가대상 당기순이익"
              hideLabel
              hideUnit
              allowNegative
              placeholder=""
              value={String(target.netIncome || "")}
              onChange={(raw) => setTarget({ netIncome: parseAmount(raw) })}
              data-testid="similar-listed-sel-target-net-income"
            />
          </FieldCard>
          <FieldCard label="사업연도 월수" hint="1년 미만이면 월수 입력 (1~12)" unit="개월" stacked>
            <CurrencyInput
              label="평가대상 사업연도 월수"
              hideLabel
              hideUnit
              placeholder=""
              value={String(target.fiscalMonths || "")}
              onChange={(raw) => setTarget({ fiscalMonths: parseAmount(raw) })}
              data-testid="similar-listed-sel-target-months"
            />
          </FieldCard>
        </div>
      </ToneCard>

      <div className="space-y-3" data-testid="similar-listed-sel-candidates">
        {candidates.map((c, idx) => (
          <SimilarListedCandidateCard
            key={idx}
            index={idx}
            candidate={c}
            canRemove={candidates.length > 1}
            onChange={(patch) => setCandidate(idx, patch)}
            onRemove={() => setSelection({ ...selection, candidates: candidates.filter((_, i) => i !== idx) })}
          />
        ))}
        {candidates.length < SIMILAR_LISTED_MAX_CANDIDATES && (
          <button
            type="button"
            onClick={() => setSelection({ ...selection, candidates: [...candidates, makeEmptyCandidate()] })}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-900 dark:text-emerald-300"
            data-testid="similar-listed-sel-add"
          >
            + 후보 추가 ({candidates.length}/{SIMILAR_LISTED_MAX_CANDIDATES})
          </button>
        )}
      </div>

      <SimilarListedTargetPerShareFields value={value} onChange={onChange} />
    </div>
  );
}
