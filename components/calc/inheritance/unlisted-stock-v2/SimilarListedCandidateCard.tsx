"use client";

/**
 * SimilarListedCandidateCard — 자동 선정 후보 1개 입력 (운영규정 §19·§20)
 *
 * 후보당 칸이 10개라 표 대신 카드 1개로 둔다(모바일 가로 스크롤·라벨 대응 문제).
 * 칸 순서 = 엔진 판정 순서: 제외 법인 → 일반기준 → 1주당 두 값(㉳) → 규모 → 업종 → 자본이익률 → 종가평균.
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { SimilarListedCandidate } from "@/lib/tax-engine/property-valuation/similar-listed-selection";

const TEXT_INPUT_CLASS =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-400";

/** 업종코드(세세분류 5자리) 입력 — 숫자만 */
export function IndustryCodeInput({
  value,
  onChange,
  ariaLabel,
  testId,
}: {
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
  testId: string;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={5}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 5))}
      className={TEXT_INPUT_CLASS}
      data-testid={testId}
    />
  );
}

type AmountKey = "totalAssets" | "sales" | "perShareOrdinaryIncome" | "perShareNetAsset" | "avgClosingPrice";

const AMOUNT_FIELDS: Array<{ key: AmountKey; label: string }> = [
  { key: "perShareOrdinaryIncome", label: "1주당 경상이익" },
  { key: "perShareNetAsset", label: "1주당 순자산가액" },
  { key: "totalAssets", label: "자산총계" },
  { key: "sales", label: "매출액" },
];

export function SimilarListedCandidateCard({
  index,
  candidate,
  canRemove,
  onChange,
  onRemove,
}: {
  index: number;
  candidate: SimilarListedCandidate;
  canRemove: boolean;
  onChange: (patch: Partial<SimilarListedCandidate>) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const amountInput = (key: AmountKey, label: string) => (
    <CurrencyInput
      label={`후보 ${n} ${label}`}
      hideLabel
      hideUnit
      placeholder=""
      value={String(candidate[key] || "")}
      onChange={(raw) => onChange({ [key]: parseAmount(raw) })}
    />
  );

  return (
    <div data-testid={`similar-listed-sel-candidate-${index}`}>
      <ToneCard
        tone="emerald"
        title={`후보 ${n}`}
        bodyClassName="space-y-3"
        titleExtra={
          canRemove ? (
            <button
              type="button"
              onClick={onRemove}
              className="ml-auto text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
              aria-label={`후보 ${n} 삭제`}
              data-testid={`similar-listed-sel-remove-${index}`}
            >
              삭제
            </button>
          ) : undefined
        }
      >
        <FieldCard label="법인명" stacked>
          <input
            type="text"
            aria-label={`후보 ${n} 법인명`}
            value={candidate.name}
            onChange={(e) => onChange({ name: e.target.value })}
            className={TEXT_INPUT_CLASS}
            data-testid={`similar-listed-sel-name-${index}`}
          />
        </FieldCard>

        <div className="grid gap-3 sm:grid-cols-2">
          <ToggleCard
            tone="rose"
            size="sm"
            checked={candidate.excludedEntity}
            onCheckedChange={(v) => onChange({ excludedEntity: v })}
            title={`후보 ${n} 선정 제외 법인(집합투자기구·SPAC·지주회사 등)`}
            data-testid={`similar-listed-sel-excluded-${index}`}
          />
          <ToggleCard
            tone="violet"
            size="sm"
            checked={candidate.generalCriteriaMet}
            onCheckedChange={(v) => onChange({ generalCriteriaMet: v })}
            title={`후보 ${n} 일반기준(㉮~㉲) 충족`}
            data-testid={`similar-listed-sel-general-${index}`}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {AMOUNT_FIELDS.map((f) => (
            <FieldCard key={f.key} label={f.label} stacked>
              {amountInput(f.key, f.label)}
            </FieldCard>
          ))}
          <FieldCard label="업종코드" hint="세세분류 5자리" stacked>
            <IndustryCodeInput
              value={candidate.industryCode}
              onChange={(v) => onChange({ industryCode: v })}
              ariaLabel={`후보 ${n} 업종코드`}
              testId={`similar-listed-sel-code-${index}`}
            />
          </FieldCard>
          <FieldCard label="자본이익률" hint="비교요소일람표의 값 (소수)" stacked>
            <DecimalInput
              allowNegative
              aria-label={`후보 ${n} 자본이익률`}
              value={candidate.roe}
              onChange={(v) => onChange({ roe: v })}
              placeholder=""
              data-testid={`similar-listed-sel-rate-${index}`}
            />
          </FieldCard>
          <FieldCard label="2개월간 종가평균액" hint="선정된 법인만 입력" stacked>
            {amountInput("avgClosingPrice", "2개월간 종가평균액")}
          </FieldCard>
        </div>
      </ToneCard>
    </div>
  );
}
