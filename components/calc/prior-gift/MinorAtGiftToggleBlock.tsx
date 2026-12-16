"use client";

/**
 * MinorAtGiftToggleBlock — 증여 당시 수증자 미성년 여부 토글 (항목 C)
 *
 * 표시 조건:
 *   - 상속세 모드(showIsHeir=true)
 *   - doneeRelation === "lineal_descendant" (피상속인 관점 자녀)
 *   - 매칭 Heir.birthDate 미입력 시에만 토글 노출
 *   - birthDate 있으면 자동 판정 안내만 표시 (토글 숨김)
 *
 * 엔진 단일 진실: isDoneeMinorAtGift (prior-gift-deduction-perspective.ts)
 *   birthDate + giftDate 우선 → 미입력 시 doneeWasMinorAtGift fallback.
 *
 * 설계: docs/02-design/features/inheritance-prior-gift-followup-3items.ui.design.md §C
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { civilAdultAge } from "@/lib/tax-engine/civil-adult-age";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import { formatDeductionLimit } from "@/lib/calc/gift-deduction-era-notes";
import { hasGiftDate } from "@/lib/calc/gift-deduction-era-notes";
import { linealAscendantDeductionText } from "@/lib/calc/gift-deduction-era-notes";
import { differenceInYears } from "@/lib/tax-engine/utc-date";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

interface MinorAtGiftToggleBlockProps {
  gift: PriorGift;
  set: (patch: Partial<PriorGift>) => void;
  /** 매칭된 Heir의 생년월일 (있으면 자동 도출, 없으면 토글 표시) */
  heirBirthDate?: string;
  /**
   * 수증자를 고르지 않은 행(수동 경로) — 생년월일을 받을 곳이 없어 이 답이 계산을 정한다.
   * 성년·미성년을 고르는 라디오(기본값 없음)로 보이고, 고르지 않으면 ⑧·⑫가 막는다(prior-gift-manual-row-rule.ts — 사용자 결정 2026-12-16).
   */
  manual?: boolean;
  /** 수동 경로 라디오 name — 행마다 달라야 한다 */
  groupName?: string;
  /**
   * 수동 경로 — 이 답을 골라야 계산되는가(⑧과 같은 술어 `isManualMinorAnswerRequired`, 목록이 필요해 Editor가 계산해 넘긴다).
   * "inWindow" = 수동 행 1개 — §13 합산 기간 안일 때만 막는다(화면은 상속개시일을 몰라 단서를 붙인다) · "all" = 2개 이상 — 기간 밖도 막는다.
   */
  answerRequired?: false | "inWindow" | "all";
}

/** 자동 판정 결과의 §53 한도 — 사전증여일 기준 */
function adultLimitText(giftDate: string, minor: boolean): string {
  if (!hasGiftDate(giftDate)) return "";
  const { limits } = resolveGiftDeductionRule(giftDate);
  const limit = minor ? limits.lineal_ascendant_minor : limits.lineal_ascendant_adult;
  return ` ${minor ? "미성년" : "성년"} 직계존속 공제 ${formatDeductionLimit(limit)} 원 적용.`;
}

export function MinorAtGiftToggleBlock({
  gift,
  set,
  heirBirthDate,
  manual = false,
  groupName = "doneeWasMinorAtGift",
  answerRequired = false,
}: MinorAtGiftToggleBlockProps) {
  // birthDate + giftDate 모두 있으면 자동 판정 안내만 표시
  if (heirBirthDate && gift.giftDate) {
    const ageAtGift = differenceInYears(
      new Date(gift.giftDate),
      new Date(heirBirthDate),
    );
    return (
      <p className="text-caption text-emerald-700 dark:text-emerald-400">
        ⓘ 증여 당시 만 {ageAtGift}세 (자동 판정 — §53 공제 자동 적용).
        {adultLimitText(gift.giftDate, ageAtGift < civilAdultAge(gift.giftDate))}
      </p>
    );
  }

  // 수동 경로 — 성년·미성년을 고르게 한다(종전 토글은 끈 상태가 「성년」과 「모름」을 가르지 못했다)
  if (manual) {
    return (
      <div className="space-y-1" data-testid="prior-gift-minor-at-gift-radio">
        <p className="text-xs font-medium">증여 당시 수증자 나이</p>
        <RadioCardGroup
          name={groupName}
          tone="amber"
          layout="inline"
          aria-label="증여 당시 수증자 나이"
          value={gift.doneeWasMinorAtGift === true ? "minor" : gift.doneeWasMinorAtGift === false ? "adult" : ""}
          onChange={(v) => set({ doneeWasMinorAtGift: v === "minor" })}
          options={[
            { value: "minor", label: "증여 당시 미성년", testId: "prior-gift-minor-at-gift-minor" },
            { value: "adult", label: "증여 당시 성년", testId: "prior-gift-minor-at-gift-adult" },
          ]}
        />
        <p className="text-caption text-muted-foreground">
          {linealAscendantDeductionText(gift.giftDate)}
          {/* 차단 대상일 때만(⑧·⑫와 같은 술어 — 수동 행 1개면 공제 자동 도출 행만, 2개 이상이면 같은 수증자 통산에 쓰여 모두) */}
          {answerRequired === "all" && " 고르기 전에는 계산할 수 없습니다."}
          {answerRequired === "inWindow" && " 고르기 전에는 계산할 수 없습니다(상속세 합산 기간 밖 증여는 제외)."}
        </p>
      </div>
    );
  }

  // birthDate 없음 → 토글로 수동 입력
  return (
    <ToggleCard
      tone="amber"
      title="증여 당시 미성년이었음"
      description={`${linealAscendantDeductionText(gift.giftDate)} 수증자 생년월일(1단계) 미입력 시 토글로 지정하세요.`}
      checked={gift.doneeWasMinorAtGift === true}
      onCheckedChange={(v) => set({ doneeWasMinorAtGift: v || undefined })}
    />
  );
}
