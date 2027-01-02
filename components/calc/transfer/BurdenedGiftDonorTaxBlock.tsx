"use client";

/**
 * 부담부증여 ⑤ Phase 3 — 증여세 통합 입력(수증자 정보, 상증법 §53·§56·§57·§69).
 * `BurdenedGiftBlock`에서 800줄 정책으로 분리(2026-10-16, 동작 무변경).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { burdenedDescendantRecheckNotice } from "@/lib/calc/gift-deduction-era-notes";
import { formatDeductionLimit } from "@/lib/calc/gift-deduction-era-notes";
import { hasGiftDate } from "@/lib/calc/gift-deduction-era-notes";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import { filingCreditPercent } from "@/lib/tax-engine/credits/filing-credit";
import { bgDonorChangePatch } from "@/lib/calc/transfer-bg-prior-gifts";
import { bgDoneeHouseholdAsked } from "@/lib/calc/transfer-bg-donee-household";
import { DoneeSameHouseholdField } from "./DoneeSameHouseholdField";
import { DONOR_RELATION_OPTIONS } from "./burdened-gift-block-options";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 양도일 = 증여일 — §53 공제 한도·관계 재확인 안내의 기준 */
  transferDate?: string;
}

export function BurdenedGiftDonorTaxBlock({ asset, onChange, transferDate }: Props) {
  const recheckNotice = burdenedDescendantRecheckNotice(asset.bgDonorRelation, transferDate);
  const limits = hasGiftDate(transferDate) ? resolveGiftDeductionRule(transferDate).limits : undefined;
  const spreadText = limits
    ? `양도일(증여일) 기준 ${formatDeductionLimit(limits.other_relative)} ↔ ${formatDeductionLimit(limits.spouse)} 원으로 `
    : "";
  return (
        <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-3 space-y-2 dark:bg-violet-950/40">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-200 text-micro font-bold text-violet-800 select-none">
              §53
            </span>
            <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
              증여세 통합 입력 (수증자 정보 — 상증법 §53·§56·§57·§69)
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <LawArticleModal legalBasis="상속세및증여세법 §53" label="상증법 §53" />
              <LawArticleModal legalBasis="상속세및증여세법 §56" label="상증법 §56" />
              <LawArticleModal legalBasis="상속세및증여세법 §57" label="상증법 §57" />
              <LawArticleModal legalBasis="상속세및증여세법 §69" label="상증법 §69" />
            </div>
          </div>
          <p className="text-caption text-violet-700 dark:text-violet-300">
            무상이전분(증여가액 C − 채무액 B)에 대한 증여세 동시 산출. 수증자가 별도 신고·납부.
          </p>
          {/*
            🔴 hint가 「미선택 시 직계비속(성년) 기본값」이라 안내했는데 ⑧은 선택을 **차단**한다
               (`transfer-tax-validate-bg.ts:192`) — 안내를 믿고 넘어간 사용자는 원인 모를 차단을
               만났다 (2026-09-05 · 코드리뷰 Q21).

            저장소 정책 둘이 충돌하는 자리다: 3중 패턴은 「④·엔진 fallback이 있으면 validate도
            인정하라」, 루트 규약은 「미입력은 검증 오류로 차단하라」. **후자를 택했다** —
            상증법 §53 증여재산공제가 관계에 따라 크게 갈리므로(현행 1천만 ↔ 6억) 사용자가 모르고
            지나가면 안 되는 크기다. ⇒ 기본값 문장을 걷고 필수로 표기한다.

            ④·엔진의 기본값은 남긴다 — 마법사를 거치지 않고 조립된 입력(직접 fixture)용 안전망이다.
          */}
          <FieldCard
            stacked
            required
            label="증여자-수증자 관계"
            hint={`상증법 §53 증여재산공제가 관계에 따라 ${spreadText}갈립니다. 반드시 선택하세요.`}
          >
            <RadioCardGroup
              name={`bgDonorRelation-${asset.assetId ?? "primary"}`} data-field="bgDonorRelation"
              layout="stack"
              columns={3}
              value={asset.bgDonorRelation || ""}
              onChange={(v) =>
                onChange(bgDonorChangePatch(asset, { bgDonorRelation: v as AssetForm["bgDonorRelation"] }))
              }
              options={DONOR_RELATION_OPTIONS.map((o) => ({
                value: o.value,
                label: o.label,
              }))}
            />
          </FieldCard>
          {bgDoneeHouseholdAsked(asset) && asset.bgDonorRelation && (
            <DoneeSameHouseholdField
              name={asset.assetId ?? "primary"}
              field="bgDoneeSameHousehold"
              isSpouse={asset.bgDonorRelation === "spouse"}
              value={asset.bgDoneeSameHousehold ?? ""}
              onChange={(v) => onChange({ bgDoneeSameHousehold: v })}
            />
          )}
          {recheckNotice && (
            <div data-testid="bg-descendant-recheck">
              <ToneCard tone="amber">
                <p className="text-xs">{recheckNotice}</p>
              </ToneCard>
            </div>
          )}
          {/* §53 후단 — 공제 한도는 관계 구분(같은 호) 단위라, 합산되지 않는 증여에서 받은 공제도 한도에서 뺀다. 증여세 계산기 칸과 같은 의미. */}
          <FieldCard
            field="bgPriorUsedDeduction"
            label="10년 내 기사용 증여재산공제 합계"
            hint="합산되지 않는 증여(같은 공제 구분의 다른 증여자분, 1천만원 미만분, 아래 목록에서 사망을 표시한 회차)에서 10년 안에 이미 받은 공제. 목록의 합산 회차분은 자동 계산합니다. 없으면 0."
          >
            <CurrencyInput
              label=""
              value={asset.bgPriorUsedDeduction ?? ""}
              onChange={(v) => onChange({ bgPriorUsedDeduction: v })}
              data-testid="bg-prior-used-deduction"
            />
          </FieldCard>
          <div className="space-y-2">
            {/* 세대생략 증여 — ON 시 미성년 토글 펼침 (children은 checked일 때만 렌더) */}
            <ToggleCard
              variant="card"
              size="sm"
              tone="violet"
              title="세대생략 증여"
              description="§57 — 30% 또는 미성년 20억 초과 40% 할증"
              checked={asset.bgIsGenerationSkip}
              onCheckedChange={(v) => onChange(bgDonorChangePatch(asset, { bgIsGenerationSkip: v }))}
            >
              <ToggleCard
                variant="card"
                size="sm"
                tone="violet"
                title="수증자 미성년"
                description="세대생략 증여재산가액 20억 초과 시 40% 할증"
                checked={asset.bgIsMinorDonee}
                onCheckedChange={(v) => onChange({ bgIsMinorDonee: v })}
              />
            </ToggleCard>
            <ToggleCard
              variant="card"
              size="sm"
              tone="emerald"
              title="법정신고기한 내 신고"
              description={`§69 신고세액공제 ${filingCreditPercent(transferDate)}%`}
              checked={asset.bgIsFiledOnTime}
              onCheckedChange={(v) => onChange({ bgIsFiledOnTime: v })}
            />
          </div>
        </div>
  );
}
