"use client";

/**
 * CombinedHoldingCard — 특수관계인 합산 입력 카드 (ST-03 · Q-2)
 *
 *  · 비상장 · 2022.12.31. 이전 상장 양도: 최대주주가 아니어도 합산하므로 **토글 없이** 항상 묻는다.
 *  · 그 밖(2023.1.1. 이후 상장 · 양도일 미입력 상장): 「최대주주그룹」 토글 안에서 묻는다.
 *
 * 어느 쪽이든 입력 칸은 한 벌이다(`CombinedShareInputs`).
 */

import type { ComponentProps } from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CombinedShareInputs } from "@/components/calc/stock-transfer/CombinedShareInputs";
import { CombinedShareHintsCard } from "./MajorShareholderCheckpointHints";

type InputProps = Omit<
  ComponentProps<typeof CombinedShareInputs>,
  "ratioLabel" | "sharesLabel" | "capLabel" | "aggregation" | "required"
>;

interface CombinedHoldingCardProps {
  inputProps: InputProps;
  /** 합산 토글 없이 합산하는 양도인가(`requiresAggregatedHolding`) */
  aggregation: boolean;
  /** ⑧이 합산 값을 요구하는가 */
  required: boolean;
  marketType: string;
  transferDate: string;
  isLargestShareholderGroup: boolean;
  onToggle: (v: boolean) => void;
}

/** 합산 대상 범위 — 2016.3.31. 이전은 특수관계인 전부, 2016.4.1.부터는 최대주주 여부에 따라 갈린다 */
function scopeText(transferDate: string): string {
  return transferDate && transferDate <= "2016-03-31"
    ? "특수관계인 전부를 합산합니다."
    : "본인 측이 최대주주그룹이면 친족(국세기본법 시행령 §1의2①)과 경영지배관계까지, 아니면 직계존비속·배우자·경영지배관계까지 합산합니다. 양도일 당시 시행령을 따릅니다.";
}

export function CombinedHoldingCard({
  inputProps,
  aggregation,
  required,
  marketType,
  transferDate,
  isLargestShareholderGroup,
  onToggle,
}: CombinedHoldingCardProps) {
  const { kotc } = inputProps;

  if (!aggregation) {
    return (
      <ToggleCard
        checked={isLargestShareholderGroup}
        onCheckedChange={onToggle}
        title="본인+특수관계인 합산 최대주주그룹 여부"
        description="§157① 단서 — 본인 단독 미달 시 특수관계인과 합산하여 최대주주그룹을 형성하는지"
        tone="violet"
      >
        <div className="mt-3 space-y-3">
          <CombinedShareInputs
            {...inputProps}
            ratioLabel="합산 지분율"
            sharesLabel="합산 보유 주식수"
            capLabel="합산 시가총액"
          />
          {/* 특수관계인 합산 범위 hint (창업투자조합 합류 — C-4) */}
          <CombinedShareHintsCard />
        </div>
      </ToggleCard>
    );
  }

  const title = kotc
    ? "K-OTC 과세 제외·대주주 판정 — 합산 (영 §157③)"
    : marketType === "unlisted"
      ? "특수관계인 합산 (영 §167의8①2호)"
      : "특수관계인 합산 — 2022.12.31. 이전 양도는 최대주주가 아니어도 합산합니다";
  const prefix = kotc ? "본인+직계존비속·배우자·경영지배관계 " : "";

  return (
    <div data-testid={kotc ? "kotc-exclusion-inputs" : "aggregated-holding-inputs"}>
      <ToneCard tone="violet" title={title} bodyClassName="space-y-3">
        <p className="text-xs text-violet-700 dark:text-violet-300">{scopeText(transferDate)}</p>
        <CombinedShareInputs
          {...inputProps}
          aggregation
          required={required}
          ratioLabel={`${prefix}합산 지분율`}
          sharesLabel={`${prefix}합산 보유 주식수`}
          capLabel={`${prefix}합산 시가총액`}
        />
        <CombinedShareHintsCard />
      </ToneCard>
    </div>
  );
}
