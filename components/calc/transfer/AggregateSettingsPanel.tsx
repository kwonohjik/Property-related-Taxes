"use client";

import { maxAnnualBasicDeductionUsed } from "@/lib/tax-engine/long-residence-basic-deduction";
import { useMemo } from "react";
import { ignoredAssetPriorBasicDeductionNotices } from "@/lib/calc/transfer-prior-basic-deduction";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import type { MultiTransferFormData } from "@/lib/stores/multi-transfer-tax-store";
import { computeAutoPriorPaid } from "@/lib/calc/multi-prior-filed";
import { lastFiledExcludedNotice } from "@/lib/calc/multi-prior-filed";
import { aggregatePenaltyNotice } from "@/lib/calc/filing-unit-correction";

type BasicDeductionAllocation = MultiTransferFormData["basicDeductionAllocation"];

const BASIC_DEDUCTION_ALLOCATION_OPTIONS: RadioCardOption<BasicDeductionAllocation>[] = [
  {
    value: "EARLIEST_TRANSFER",
    label: "양도일 빠른 순 배분 (기본값 · 법정 순서)",
    description: "감면소득금액 외의 양도소득금액에서 먼저, 그 안에서 양도일이 이른 자산부터 (소득세법 §103②)",
  },
  {
    value: "FIRST",
    label: "입력 순서 우선 배분",
    description: "감면소득금액 외에서 먼저 공제하되, 목록 첫 번째 자산부터",
  },
];

interface AggregateSettingsPanelProps {
  form: MultiTransferFormData;
  onChange: (updates: Partial<MultiTransferFormData>) => void;
}

export function AggregateSettingsPanel({ form, onChange }: AggregateSettingsPanelProps) {
  // 미편집 시 기납부세액 = 신고일 필터 자동 파생(§111③). 편집 시 사용자 입력값 표시.
  const derived = useMemo(() => computeAutoPriorPaid(form.properties), [form.properties]);
  const priorPaidTaxValue = form.priorPaidTaxEdited ? form.priorPaidTax : String(derived.national);
  // 🔴 두 칸은 **각자의 편집 플래그**를 본다(H5 — 공유하면 한쪽 편집이 다른 쪽 자동값을 지운다).
  const priorPaidLocalValue = form.priorPaidLocalTaxEdited
    ? form.priorPaidLocalTax
    : String(derived.local);
  const showAutoBadge =
    (!form.priorPaidTaxEdited || !form.priorPaidLocalTaxEdited) &&
    (derived.national > 0 || derived.local > 0);
  // SR1225-57 — 자동값을 쓰는 동안 자동 합계에서 빠진 마지막 신고분을 알린다(Q-34 · 값은 그대로)
  const lastFiledNotice =
    !form.priorPaidTaxEdited || !form.priorPaidLocalTaxEdited ? lastFiledExcludedNotice(form.properties) : undefined;
  return (
    <div className="space-y-6">
      {/* 과세연도 */}
      <div className="space-y-2">
        <Label>과세연도</Label>
        <Select
          value={String(form.taxYear)}
          onValueChange={(v) => { if (v) onChange({ taxYear: parseInt(v) }); }}
        >
          <SelectTrigger className="w-32">
            <span>{form.taxYear}년</span>
          </SelectTrigger>
          <SelectContent>
            {/* 앞으로 양도할 건(세법 개정이 확정된 해)도 계산한다 */}
            {Array.from({ length: 13 }, (_, i) => new Date().getFullYear() + 3 - i).map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}년
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          모든 양도 건의 양도일이 해당 연도 내에 있어야 합니다.
        </p>
      </div>

      {/* 연간 기사용 기본공제 */}
      <div className="space-y-2">
        <Label>연간 기사용 기본공제</Label>
        <div className="max-w-xs">
          <CurrencyInput
            label="연간 기사용 기본공제"
            hideLabel
            value={form.annualBasicDeductionUsed}
            onChange={(v) => onChange({ annualBasicDeductionUsed: v })}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          이 계산 전에 당해 연도에 이미 사용한 기본공제액 (최대 {maxAnnualBasicDeductionUsed(form.taxYear).toLocaleString("ko-KR")}).
          {form.taxYear >= 2027 && " 250만원을 넘는 금액은 장기거주 1세대1주택(소득세법 §103① 단서)에서 공제받은 금액입니다."}
        </p>
        {ignoredAssetPriorBasicDeductionNotices(form.properties).map((notice, i) => (
          <ToneCard key={i} tone="amber">
            <p className="text-xs">{notice}</p>
          </ToneCard>
        ))}
      </div>

      {/* 기본공제 배분 전략 */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Label>기본공제 배분 전략 (소득세법 §103)</Label>
          <LawArticleModal legalBasis="소득세법 §103" label="§103 기본공제" />
        </div>
        <RadioCardGroup<BasicDeductionAllocation>
          name="basicDeductionAllocation"
          options={BASIC_DEDUCTION_ALLOCATION_OPTIONS}
          value={form.basicDeductionAllocation}
          onChange={(v) => onChange({ basicDeductionAllocation: v })}
          tone="sky"
        />
      </div>

      {/* 예정신고 기납부세액 정산 (§111③) */}
      <div className="space-y-3 border-t pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Label>예정신고 기납부세액</Label>
          <LawArticleModal legalBasis="소득세법 §111③" label="§111③ 확정신고 정산" />
          {showAutoBadge && (
            <Badge
              variant="secondary"
              data-testid="prior-paid-tax-auto-badge"
              className="bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 text-micro"
            >
              자동 (참고)
            </Badge>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 max-w-xl">
          <div>
            <CurrencyInput
              label="예정신고 기납부세액 (양도소득세)"
              value={priorPaidTaxValue}
              onChange={(v) => onChange({ priorPaidTax: v, priorPaidTaxEdited: true })}
            />
            <p className="mt-1 text-xs text-muted-foreground">양도소득세(국세) 예정신고 납부액</p>
          </div>
          <div>
            <CurrencyInput
              label="예정신고 기납부 지방소득세"
              value={priorPaidLocalValue}
              onChange={(v) => onChange({ priorPaidLocalTax: v, priorPaidLocalTaxEdited: true })}
            />
            <p className="mt-1 text-xs text-muted-foreground">지방소득세 예정신고 납부액</p>
          </div>
        </div>
        {lastFiledNotice && (
          <p className="text-xs text-muted-foreground" data-testid="prior-paid-last-filed-notice">
            {lastFiledNotice}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          확정신고 시 결정세액에서 공제되어 추가납부·환급액을 산출합니다. 실제 예정신고 납부액을 입력하세요.
        </p>
      </div>

      <p className="text-xs text-muted-foreground border-t pt-4">
        {aggregatePenaltyNotice(form)}
      </p>
    </div>
  );
}
