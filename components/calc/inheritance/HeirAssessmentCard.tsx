"use client";

/**
 * 상속인별 자격 평가 카드 (부록 A UI, 2026-05-22)
 *
 * 법령 근거: 시행령 §16③ (상속인 단위) + §16⑭ (피상속인 또는 상속인)
 * 엔진: evaluateFarmingEligibilityForHeir / deriveQualifiedHeirIds
 *
 * 정책:
 *   - mirror-pattern 위반 0건 — useEffect 미사용, 직접 onChange
 *   - single-source-engine-helper — 엔진 헬퍼 import 직접 사용
 */

import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import { useMemo } from "react";

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { evaluateFarmingEligibilityForHeir } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { isHeirIncomeTestExempt } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { farmingIncomeArticle, hasFarmingGrossReceiptTest } from "@/lib/tax-engine/data/farming-income-article";
import { GROSS_RECEIPT_TEST_DESCRIPTION } from "@/components/calc/inheritance/farming-copy";
import { SUCCESSOR_DESCRIPTION } from "@/components/calc/inheritance/farming-copy";
import { SUCCESSOR_LAW_REFS } from "@/components/calc/inheritance/farming-copy";
import { INCOME_EXEMPT_REASON } from "@/components/calc/inheritance/farming-copy";
import type {
  FarmingHeirAssessment,
  FarmingInheritanceInput,
} from "@/lib/tax-engine/types/inheritance-farming.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { heirShortLabel } from "@/components/calc/inheritance/HeirAllocationInput";

export interface HeirAssessmentCardProps {
  farming: FarmingInheritanceInput;
  heir: Heir;
  assessment: FarmingHeirAssessment;
  onUpdate: (next: FarmingHeirAssessment) => void;
  /** 상속개시일 — 소득 기준 조문·총수입금액 칸·미리보기를 가른다 (엔진과 단일 진실) */
  deathDate?: string;
}

export function HeirAssessmentCard({
  farming,
  heir,
  assessment,
  onUpdate,
  deathDate,
}: HeirAssessmentCardProps) {
  const evalResult = useMemo(
    () => evaluateFarmingEligibilityForHeir(farming, assessment, deathDate),
    [farming, assessment, deathDate],
  );

  const d = (s: string) => farmingDecreeText(s, deathDate);
  const incomeExempt = isHeirIncomeTestExempt(farming, assessment, deathDate);
  const incomeArticle = farmingIncomeArticle(deathDate);

  const update = (patch: Partial<FarmingHeirAssessment>) => {
    onUpdate({ ...assessment, ...patch });
  };

  return (
    <div
      className={`rounded-md border p-3 space-y-2 ${
        evalResult.eligible
          ? "border-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/20 dark:border-emerald-800"
          : "border-amber-300 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-800"
      }`}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold">
          {heirShortLabel(heir)}
        </p>
        <span
          className={`text-micro font-semibold px-1.5 py-0.5 rounded ${
            evalResult.eligible
              ? "bg-emerald-200 text-emerald-900 dark:bg-emerald-800 dark:text-emerald-100"
              : "bg-amber-200 text-amber-900 dark:bg-amber-800 dark:text-amber-100"
          }`}
        >
          {evalResult.eligible ? "✓ 자격 충족" : "⚠️ 미충족"}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <LawArticleModal legalBasis="상증령 §16" label={`상증령 §16③${incomeArticle.isCurrent ? "·⑭" : ""} 영농 상속인 요건`} />
      </div>

      <ToggleCard
        lawRefs={SUCCESSOR_LAW_REFS}
        tone="violet"
        size="sm"
        title="후계자 트랙 (재정경제부령)"
        description={SUCCESSOR_DESCRIPTION}
        checked={assessment.isDesignatedSuccessor ?? false}
        onCheckedChange={(v) =>
          update({ isDesignatedSuccessor: v ? true : undefined })
        }
      />

      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        size="sm"
        title="18세 이상"
        checked={assessment.heirIsAdult}
        onCheckedChange={(v) => update({ heirIsAdult: v })}
        disabled={assessment.isDesignatedSuccessor === true}
        disabledReason="후계자 트랙 — 18세 요건 면제"
      />

      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        size="sm"
        title={
          farming.type === "personal"
            ? "2년 직접 영농 종사"
            : "2년 법인 종사"
        }
        description="피상속인이 65세 이전(65세 포함)에 사망한 경우 이 요건은 면제됩니다"
        checked={assessment.heirTwoYearFarming}
        onCheckedChange={(v) => update({ heirTwoYearFarming: v })}
        disabled={assessment.isDesignatedSuccessor === true}
        disabledReason="후계자 트랙 — 2년 종사 요건 면제"
      />

      {farming.type === "personal" && (
        <ToggleCard
          lawLinks="상증령"
          tone="violet"
          size="sm"
          title={d("거주지 충족 (§16③1호나)")}
          checked={assessment.heirResidenceMet}
          onCheckedChange={(v) => update({ heirResidenceMet: v })}
          disabled={assessment.isDesignatedSuccessor === true}
          disabledReason="후계자 트랙 — 거주 요건 면제"
        />
      )}

      {farming.type === "corporate" && (
        <ToggleCard
          lawLinks="상증령"
          tone="violet"
          size="sm"
          title={d("신고기한 임원 + 2년 내 대표이사 (§16③2호나)")}
          checked={assessment.heirCorporateOfficer ?? false}
          onCheckedChange={(v) =>
            update({ heirCorporateOfficer: v ? true : undefined })
          }
        />
      )}

      {farming.type === "personal" && (
        <>
          <ToggleCard
            lawLinks={incomeArticle.isCurrent ? "상증령" : undefined}
            tone="rose"
            size="sm"
            title={`${incomeArticle.label} — 사업소득금액+총급여 3,700만원 이상 과세기간`}
            description="본인 해당 — 종사 요건 기간 안의 과세기간만. 영농·부동산임대·농어가부업 소득 제외"
            checked={!incomeExempt && (assessment.hasDisqualifyingIncome ?? false)}
            onCheckedChange={(v) =>
              update({ hasDisqualifyingIncome: v ? true : undefined })
            }
            disabled={incomeExempt}
            disabledReason={INCOME_EXEMPT_REASON}
          />
          {hasFarmingGrossReceiptTest(deathDate) && (
            <ToggleCard
              lawLinks="상증령"
              tone="rose"
              size="sm"
              title="§16⑭2호 — 총수입금액 기준 이상 과세기간"
              description={`본인 해당 — ${GROSS_RECEIPT_TEST_DESCRIPTION}`}
              checked={!incomeExempt && (assessment.hasDisqualifyingGrossReceipt ?? false)}
              onCheckedChange={(v) =>
                update({ hasDisqualifyingGrossReceipt: v ? true : undefined })
              }
              disabled={incomeExempt}
              disabledReason={INCOME_EXEMPT_REASON}
            />
          )}
        </>
      )}

      {!evalResult.eligible && evalResult.reasons.length > 0 && (
        <ul className="text-micro text-amber-800 dark:text-amber-200 list-disc pl-4">
          {evalResult.reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
