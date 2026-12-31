"use client";

/**
 * HeirCohabitFields — 상속인 카드의 동거주택 상속공제(§23의2) 칸: 결정·경정 시기 질문 · 동거 선언 · 동거기간.
 * (HeirEditor에서 분리 — 800줄 정책)
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { cohabitRateAndCap } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import {
  asksCohabitAssessmentDate,
  cohabitHouseholdRequirement,
  isCohabitDeductionEligibleHeir,
} from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { CohabitRequirementBlock } from "./CohabitRequirementBlock";

interface Props {
  heir: Heir;
  allHeirs: Heir[];
  deathDate: string | undefined;
  set: (patch: Partial<Heir>) => void;
}

export function HeirCohabitFields({ heir, allHeirs, deathDate, set }: Props) {
  const { rate, cap } = cohabitRateAndCap(deathDate);
  return (
    <>
      {/* 2022년 전 상속의 대습 며느리·사위 — 2022.1.1. 이후 결정·경정하면 대상이다 (법률 제18591호 부칙 제3조) */}
      {asksCohabitAssessmentDate(heir, deathDate) && (
        <ToggleCard
          tone="violet"
          title="상속세를 2022.1.1. 이후에 결정·경정"
          description="켜면 대습상속인이 된 며느리·사위도 동거주택 상속공제(§23의2) 대상으로 봅니다(법률 제18591호 부칙 제3조). 끄면 적용하지 않습니다."
          checked={heir.cohabitAssessedFrom2022 === true}
          onCheckedChange={(v) =>
            set(
              v
                ? { cohabitAssessedFrom2022: true }
                : {
                    cohabitAssessedFrom2022: undefined,
                    isCohabitant: undefined,
                    cohabitStartDate: undefined,
                    cohabitExcludedYears: undefined,
                    cohabitReasons: undefined,
                  },
            )
          }
        />
      )}

      {/* 동거주택 요건 (G5 적격 관계: 자녀·세대생략 손자녀·2022~ 대습배우자) */}
      {isCohabitDeductionEligibleHeir(heir, allHeirs, deathDate) && (
        <>
          <ToggleCard
            tone="violet"
            title="동거주택 상속공제 해당 (§23의2)"
            description={
              cap > 0
                ? `피상속인과 10년 이상 동거, ${cohabitHouseholdRequirement(deathDate)} 등 — 상속주택 평가액의 ${Math.round(rate * 100)}%, 최대 ${cap / 100_000_000}억`
                : "2009.1.1. 전 상속에는 없는 공제입니다"
            }
            checked={heir.isCohabitant ?? false}
            onCheckedChange={(v) =>
              set({
                isCohabitant: v,
                cohabitStartDate: v ? heir.cohabitStartDate : undefined,
                cohabitExcludedYears: v ? heir.cohabitExcludedYears : undefined,
                cohabitReasons: v ? heir.cohabitReasons : undefined,
              })
            }
          />

          {/* G3 동거기간 입력 블록 — isCohabitant ON 시만 노출 */}
          {heir.isCohabitant && (
            <CohabitRequirementBlock
              cohabitStartDate={heir.cohabitStartDate}
              cohabitReasons={heir.cohabitReasons}
              cohabitExcludedYears={heir.cohabitExcludedYears}
              birthDate={heir.birthDate}
              deathDate={deathDate}
              // patch를 그대로 넘긴다. 키를 나열해 재구성하면 patch에 없던 키가
              // `undefined` own property로 들어가 HeirEditor `set`의 spread에서 기존 값을 지운다
              // — 시작일 입력 후 사유 토글을 켜면 시작일이 사라지던 결함.
              onChange={set}
            />
          )}
        </>
      )}
    </>
  );
}
