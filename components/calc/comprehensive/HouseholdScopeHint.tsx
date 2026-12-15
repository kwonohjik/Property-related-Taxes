"use client";

/**
 * 「1세대 1주택자」 토글 아래 — 혼인·동거봉양 합가 시 각각 1세대로 보는 기간 안내 (집행기준 2-1의2-4).
 *
 * 엔진은 세대 판정을 하지 않는다(1세대 1주택자 = 사용자 토글). 이 안내는 합가한 부모·혼인한 배우자의
 * 주택 때문에 토글을 잘못 끄는 일을 막기 위한 것이며 세액 계산을 바꾸지 않는다.
 *
 * 연혁 (KoreanLaw 실독 — 시행령 §1의2·부칙):
 * - ④ 혼인: 5년(2009.2.4.~) → 10년(대통령령 제34994호 2024.11.12., 부칙 제2조 = 2024년 납세의무 성립분부터)
 * - ⑤ 동거봉양: 10년(2018.2.13.~, 지원 연도 2021~ 전부). 대통령령 제35352호(2025.2.28. 공포 시행)로
 *   「소유자 본인 또는 그 배우자의」 직계존속이 법문에 명시됨 → 2025년분부터 그 문언으로 표시.
 */
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { COMPREHENSIVE } from "@/lib/tax-engine/legal-codes/comprehensive";

/** 시행령 §1의2④ 혼인 기간 — 2024년분부터 10년, 그 전 5년 */
export function marriageSeparateYears(assessmentYear: number): 5 | 10 {
  return assessmentYear >= 2024 ? 10 : 5;
}

export function HouseholdScopeHint({ assessmentYear }: { assessmentYear: number }) {
  const marriageYears = marriageSeparateYears(assessmentYear);
  const parents =
    assessmentYear >= 2025 ? "본인 또는 배우자의 60세 이상 직계존속" : "60세 이상 직계존속";
  return (
    <div data-testid="comprehensive-household-scope-hint">
      <CollapsibleHintCard tone="sky" summary="혼인·동거봉양 합가 — 각각 1세대로 보는 기간">
        <div className="space-y-1 text-sky-900 dark:text-sky-200">
          <p>
            아래 기간 안이면 상대방 세대의 주택은 내 세대의 주택 수에 넣지 않고 1세대 1주택자 여부를
            판단합니다. 기간은 과세기준일(6월 1일) 현재로 봅니다 (
            <LawArticleModal legalBasis={COMPREHENSIVE.HOUSEHOLD_SCOPE} label="시행령 §1의2④⑤" />
            ).
          </p>
          <p>
            · 혼인: 혼인한 날부터 {marriageYears}년 동안은 주택을 소유한 사람과 혼인한 사람을 각각
            1세대로 봅니다 ({assessmentYear}년분 기준 — 2023년분까지 5년, 2024년분부터 10년).
          </p>
          <p>
            · 동거봉양 합가: {parents}을 동거봉양하려고 합가한 경우 합가한 날부터 10년 동안 각각
            1세대로 봅니다. 직계존속 중 한 사람이 60세 미만이어도 해당합니다. 합가할 때 60세
            미만이었다가 그 뒤 60세가 된 경우에는 10년 중 60세 이상인 기간만 해당합니다.
          </p>
        </div>
      </CollapsibleHintCard>
    </div>
  );
}
