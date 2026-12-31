"use client";

/**
 * 공익법인 출연 특수관계법인 주식 한도 입력 (§16②, 갭5a)
 *
 * 토글 ON 시 유형·주식수 입력 → 엔진 computeRelatedStockExcess로 초과분 실시간 미리보기.
 * 유형 선택지는 상속개시일·신고기한으로 갈린다(2021.1.1. 이후 개시 사업연도 10·20·5% / 그 전 5·10·20%).
 * 둘 다 가능한 구간은 출연받은 사업연도를 먼저 묻고, 답에 맞는 유형만 내놓는다(답·유형은 대신 고르지 않는다).
 * 단일 진실: UI 자체 한도 재계산 금지 — 엔진 헬퍼 직접 import (single-source-engine-helper).
 * 정책: native checkbox/radio 금지(ToggleCard/RadioCardGroup), useEffect→store 미러링 금지(onChange 직접).
 */

import { useMemo } from "react";

import {
  CurrencyInput,
  parseAmount,
  formatKRW,
} from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  computeRelatedStockExcess,
  relatedStockEra,
  relatedStockTypeOptions,
  type PublicInterestType,
  type RelatedStockBusinessYear,
  type RelatedStockOpening,
} from "@/lib/tax-engine/public-interest-stock-limit";
import { relatedStockBusinessYearIssue } from "@/lib/calc/inheritance-validate-exemption";
import type { ExemptionCheckedItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const TYPE_LABELS: Record<PublicInterestType, { label: string; description: string }> = {
  general: { label: "일반 공익법인 (한도 10%)", description: "§16②2호 본문" },
  charity_no_voting: { label: "자선·장학·사회복지 + 의결권 미행사 (20%)", description: "§16②2호 가목" },
  mutual_investment_restricted: { label: "상호출자제한기업집단 특수관계 (5%)", description: "§16②2호 나목" },
  art48_11_unmet: { label: "§48⑪ 요건 미충족 (5%)", description: "§16②2호 다목" },
  legacy_general: {
    label: "성실공익법인이 아닌 곳 (5%)",
    description: "2017.7.1. 이후 출연분은 상호출자제한기업집단 특수관계 성실공익법인도 5%",
  },
  legacy_sincere: { label: "성실공익법인 (10%)", description: "2008.1.1. 이후 출연분" },
  legacy_sincere_charity: {
    label: "성실공익법인 + 의결권 미행사 + 자선·장학·사회복지 (20%)",
    description: "2018.1.1. 이후 출연분",
  },
};

const BUSINESS_YEAR_OPTIONS: Array<{ value: RelatedStockBusinessYear; label: string; description: string }> = [
  { value: "before_2021", label: "예 — 2020.12.31. 이전에 시작", description: "종전 비율(5%·10%·20%)" },
  { value: "from_2021", label: "아니요 — 2021.1.1. 이후에 시작", description: "현행 비율(10%·20%·5%)" },
];

function ShareField({
  label,
  unit,
  value,
  onChange,
  testid,
}: {
  label: string;
  unit: string;
  value: number | undefined;
  onChange: (n: number | undefined) => void;
  testid: string;
}) {
  return (
    <div data-testid={testid}>
      <label className="block text-xs text-gray-600 dark:text-gray-400 mb-1">
        {label} <span className="text-gray-600 dark:text-gray-400">({unit})</span>
      </label>
      <CurrencyInput
        label=""
        hideUnit
        value={value != null && value > 0 ? String(value) : ""}
        onChange={(v) => {
          const n = parseAmount(v);
          onChange(n > 0 ? n : undefined);
        }}
        placeholder={label}
      />
    </div>
  );
}

interface RelatedStockLimitInputProps {
  item: ExemptionCheckedItem;
  onPatch: (patch: Partial<ExemptionCheckedItem>) => void;
  /** 상속개시일·거주 구분 — 유형 선택지의 시기 */
  opening?: RelatedStockOpening;
}

export function RelatedStockLimitInput({ item, onPatch, opening }: RelatedStockLimitInputProps) {
  const enabled = item.publicInterestType != null;
  const era = relatedStockEra(opening);
  const defaultType: PublicInterestType = era === "legacy" ? "legacy_general" : "general";
  const options = relatedStockTypeOptions(opening, item.relatedStockBusinessYear).map((value) => ({
    value,
    ...TYPE_LABELS[value],
  }));
  const yearIssue = relatedStockBusinessYearIssue(item, opening ?? {});

  const preview = useMemo(() => {
    if (item.publicInterestType == null || yearIssue) return null;
    const donated = item.relatedStockDonatedShares ?? 0;
    const total = item.relatedStockTotalShares ?? 0;
    const value = item.relatedStockValuePerShare ?? 0;
    if (donated <= 0 || total <= 0 || value <= 0) return null;
    return computeRelatedStockExcess({
      donatedShares: donated,
      totalShares: total,
      priorHeld: item.relatedStockPriorHeld ?? 0,
      type: item.publicInterestType,
      valuePerShare: value,
      opening,
      businessYear: item.relatedStockBusinessYear,
    });
  }, [
    opening,
    yearIssue,
    item.relatedStockBusinessYear,
    item.publicInterestType,
    item.relatedStockDonatedShares,
    item.relatedStockTotalShares,
    item.relatedStockPriorHeld,
    item.relatedStockValuePerShare,
  ]);

  return (
    <ToggleCard
      tone="violet"
      title="내국법인 주식 출연 — 특수관계법인 주식 한도 (§16②)"
      description="출연재산에 내국법인 의결권 주식이 포함되면 공익법인 유형별 한도를 넘는 초과분이 상속세 과세가액에 산입됩니다."
      checked={enabled}
      onCheckedChange={(on) =>
        onPatch(
          on
            ? { publicInterestType: defaultType }
            : {
                publicInterestType: undefined,
                relatedStockBusinessYear: undefined,
                relatedStockDonatedShares: undefined,
                relatedStockTotalShares: undefined,
                relatedStockPriorHeld: undefined,
                relatedStockValuePerShare: undefined,
              },
        )
      }
    >
      <div className="space-y-2" data-testid="pi-type-radio">
        {era === "transition" && (
          <div className="space-y-1" data-testid="pi-business-year">
            <p id={`pi-year-label-${item.ruleId}`} className="text-sm font-medium">
              주식을 출연받은 공익법인의 사업연도가 2021.1.1. 전에 시작했나요?
            </p>
            <p className="text-xs text-muted-foreground">
              2021.1.1. 이후 개시하는 과세기간·사업연도 분부터 현행 비율입니다(법률 제17654호 부칙 §3·§5).
            </p>
            <RadioCardGroup<RelatedStockBusinessYear>
              name={`pi-year-${item.ruleId}`}
              layout="stack"
              tone="violet"
              aria-labelledby={`pi-year-label-${item.ruleId}`}
              value={item.relatedStockBusinessYear ?? ""}
              options={BUSINESS_YEAR_OPTIONS}
              onChange={(v) => onPatch({ relatedStockBusinessYear: v })}
            />
          </div>
        )}
        {yearIssue && (
          <ToneCard tone="amber">
            <p data-testid="pi-era-notice" className="text-xs text-amber-800 dark:text-amber-200">
              {yearIssue}
            </p>
          </ToneCard>
        )}
        <RadioCardGroup<PublicInterestType>
          name={`pi-type-${item.ruleId}`}
          layout="stack"
          tone="violet"
          value={item.publicInterestType ?? defaultType}
          options={options}
          onChange={(v) => onPatch({ publicInterestType: v })}
        />
        <ShareField
          label="발행주식총수등 (자기주식 제외)"
          unit="주"
          testid="pi-total-shares"
          value={item.relatedStockTotalShares}
          onChange={(n) => onPatch({ relatedStockTotalShares: n })}
        />
        <ShareField
          label="출연 주식수"
          unit="주"
          testid="pi-donated-shares"
          value={item.relatedStockDonatedShares}
          onChange={(n) => onPatch({ relatedStockDonatedShares: n })}
        />
        <ShareField
          label="출연 당시 기보유분 (§16②1호 합산)"
          unit="주"
          testid="pi-prior-held"
          value={item.relatedStockPriorHeld}
          onChange={(n) => onPatch({ relatedStockPriorHeld: n })}
        />
        <ShareField
          label="1주당 평가액"
          unit="원"
          testid="pi-value-per-share"
          value={item.relatedStockValuePerShare}
          onChange={(n) => onPatch({ relatedStockValuePerShare: n })}
        />
        {preview?.notice && (
          <ToneCard tone="amber">
            <p data-testid="pi-era-notice" className="text-xs text-amber-800 dark:text-amber-200">
              {preview.notice}
            </p>
          </ToneCard>
        )}
        {preview && (
          <div
            data-testid="pi-excess-preview"
            className="rounded-md border border-violet-200 bg-violet-100/60 p-2 text-xs text-violet-800 dark:border-violet-800 dark:bg-violet-900/30 dark:text-violet-200"
          >
            한도 {preview.limitShares.toLocaleString("ko-KR")}주 · 초과 {preview.excessShares.toLocaleString("ko-KR")}주 → 과세가액 산입{" "}
            <strong>{formatKRW(preview.excessStockAmount)}</strong>
            {preview.excessShares === 0 && " (한도 이내 — 전액 불산입)"}
          </div>
        )}
      </div>
    </ToggleCard>
  );
}
