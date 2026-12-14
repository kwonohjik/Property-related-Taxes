"use client";

/**
 * SimilarListedComparisonFields — 유사상장법인 주가 비교평가액 계산기 입력 (평가심의위원회 운영규정 §20·§21)
 *
 * EvaluationCommitteeToggle에서 평가방법 = 유사상장사례비교법일 때만 렌더.
 * ON이면 신청 평가액은 엔진이 계산한 비교평가액으로 대체된다(`isSimilarListedActive`).
 * 계산 결과는 EvaluationCommitteeResultCard의 비교평가표에 표시.
 */

import { useState } from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import {
  SIMILAR_LISTED_MAX_COMPANIES,
  type SimilarListedCompany,
  type SimilarListedComparisonInput,
} from "@/lib/tax-engine/property-valuation/similar-listed-comparison";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const EMPTY_COMPANY: SimilarListedCompany = {
  name: "",
  avgClosingPrice: 0,
  perShareOrdinaryIncome: 0,
  perShareNetAsset: 0,
};

const DEFAULT_INPUT: SimilarListedComparisonInput = {
  targetPerShareOrdinaryIncome: 0,
  targetPerShareNetAsset: 0,
  companies: [{ ...EMPTY_COMPANY }],
};

type NumericCompanyKey = "avgClosingPrice" | "perShareOrdinaryIncome" | "perShareNetAsset";

const COMPANY_FIELDS: Array<{ key: NumericCompanyKey; label: string }> = [
  { key: "avgClosingPrice", label: "2개월간 종가평균액" },
  { key: "perShareOrdinaryIncome", label: "1주당 경상이익" },
  { key: "perShareNetAsset", label: "1주당 순자산가액" },
];

export interface SimilarListedComparisonFieldsProps {
  /** undefined = 계산기 OFF */
  value: SimilarListedComparisonInput | undefined;
  onChange: (next: SimilarListedComparisonInput | undefined) => void;
}

export function SimilarListedComparisonFields({ value, onChange }: SimilarListedComparisonFieldsProps) {
  const isOn = value !== undefined;
  const [discardOpen, setDiscardOpen] = useState(false);

  const handleToggle = (next: boolean) => {
    if (next) {
      onChange({ ...DEFAULT_INPUT, companies: [{ ...EMPTY_COMPANY }] });
    } else if (value && hasSimilarListedData(value)) {
      setDiscardOpen(true); // 입력값이 있으면 확인 후 폐기
    } else {
      onChange(undefined);
    }
  };

  const setCompany = (idx: number, patch: Partial<SimilarListedCompany>) => {
    if (!value) return;
    onChange({
      ...value,
      companies: value.companies.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    });
  };

  return (
    <>
    <ToggleCard
      lawLinks="상증법"
      tone="emerald"
      checked={isOn}
      onCheckedChange={handleToggle}
      title="유사상장법인 주가 비교평가액 계산"
      description="선정한 유사상장법인(최대 4개)의 주가로 비교평가액을 계산해 신청 평가액으로 씁니다 (평가심의위원회 운영규정 §20·§21)"
    >
      {isOn && value && (
        <div className="space-y-3 mt-2" data-testid="similar-listed-form">
          <FieldCard
            label="평가대상 법인 — 1주당 경상이익"
            hint="직전·직전전 사업연도 경상이익 평균을 발행주식총수로 나눈 금액 (원) — 운영규정 §22①"
          >
            <CurrencyInput
              label="평가대상 1주당 경상이익"
              hideLabel
              hideUnit
              value={String(value.targetPerShareOrdinaryIncome || "")}
              onChange={(raw) => onChange({ ...value, targetPerShareOrdinaryIncome: parseAmount(raw) })}
            />
          </FieldCard>
          <FieldCard
            label="평가대상 법인 — 1주당 순자산가액"
            hint="직전 사업연도말 재무상태표 기준 (원) — 운영규정 §22⑤. 최소 평가액(80%)은 계산기가 계산한 1주당 순자산가치(영 §54②)로 따로 계산합니다."
          >
            <CurrencyInput
              label="평가대상 1주당 순자산가액"
              hideLabel
              hideUnit
              value={String(value.targetPerShareNetAsset || "")}
              onChange={(raw) => onChange({ ...value, targetPerShareNetAsset: parseAmount(raw) })}
            />
          </FieldCard>

          <div className="space-y-2" data-testid="similar-listed-companies">
            <div className="overflow-x-auto rounded-md border border-emerald-200 dark:border-emerald-800">
              <table className="w-full min-w-[36rem] text-sm">
                <thead className="bg-emerald-50/60 dark:bg-emerald-950/40">
                  <tr className="text-caption font-semibold text-emerald-800 dark:text-emerald-200">
                    <th className="px-2 py-1.5 text-left">유사상장법인</th>
                    {COMPANY_FIELDS.map((f) => (
                      <th key={f.key} className="px-2 py-1.5 text-right">
                        {f.label}
                      </th>
                    ))}
                    <th className="w-10 px-2 py-1.5" aria-label="삭제" />
                  </tr>
                </thead>
                <tbody>
                  {value.companies.map((c, idx) => (
                    <tr
                      key={idx}
                      className="border-t border-emerald-100 dark:border-emerald-900"
                      data-testid={`similar-listed-company-${idx}`}
                    >
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          aria-label={`유사상장법인 ${idx + 1} 법인명`}
                          value={c.name}
                          onChange={(e) => setCompany(idx, { name: e.target.value })}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-400"
                          data-testid={`similar-listed-name-${idx}`}
                        />
                      </td>
                      {COMPANY_FIELDS.map((f) => (
                        <td key={f.key} className="px-2 py-1.5">
                          <CurrencyInput
                            label={`유사상장법인 ${idx + 1} ${f.label}`}
                            hideLabel
                            hideUnit
                            placeholder=""
                            value={String(c[f.key] || "")}
                            onChange={(raw) => setCompany(idx, { [f.key]: parseAmount(raw) })}
                          />
                        </td>
                      ))}
                      <td className="px-2 py-1.5 text-center">
                        {value.companies.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              onChange({ ...value, companies: value.companies.filter((_, i) => i !== idx) })
                            }
                            className="text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
                            aria-label={`유사상장법인 ${idx + 1} 삭제`}
                            data-testid={`similar-listed-remove-${idx}`}
                          >
                            삭제
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-0.5 text-caption text-muted-foreground">
              <li>2개월간 종가평균액: 평가기준일 이전 2개월간 보통주 종가의 평균 (원, 운영규정 §21③)</li>
              <li>1주당 경상이익·1주당 순자산가액: 유사상장법인 비교요소일람표의 금액 (원)</li>
            </ul>
            {value.companies.length < SIMILAR_LISTED_MAX_COMPANIES && (
              <button
                type="button"
                onClick={() => onChange({ ...value, companies: [...value.companies, { ...EMPTY_COMPANY }] })}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-900 dark:text-emerald-300"
                data-testid="similar-listed-add"
              >
                + 유사상장법인 추가
              </button>
            )}
            <p className="text-caption text-muted-foreground">
              자본이익률이 평가대상 법인과 가장 가까운 상위 2개·하위 2개 법인을 선정해 입력하세요
              (운영규정 §20②). 선정 요건(§19) 충족 여부는 직접 확인해야 합니다.
            </p>
          </div>
        </div>
      )}
    </ToggleCard>

    <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
      <DialogContent data-testid="similar-listed-discard-dialog">
        <DialogHeader>
          <DialogTitle>유사상장법인 비교평가 입력 폐기</DialogTitle>
          <DialogDescription>
            입력한 평가대상 법인 값과 유사상장법인 정보가 모두 폐기됩니다. 계속 진행할까요?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={() => setDiscardOpen(false)}
            className="px-3 py-1.5 text-sm rounded-md border border-input bg-background hover:bg-muted"
            data-testid="similar-listed-discard-cancel"
          >
            취소 (입력 유지)
          </button>
          <button
            type="button"
            onClick={() => {
              onChange(undefined);
              setDiscardOpen(false);
            }}
            className="px-3 py-1.5 text-sm rounded-md bg-rose-600 text-white hover:bg-rose-700"
            data-testid="similar-listed-discard-confirm"
          >
            폐기 후 OFF
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

/** 계산기에 입력값이 하나라도 있는지 — 폐기 확인 Dialog 판정 (부모 토글도 같이 쓴다) */
export function hasSimilarListedData(v: SimilarListedComparisonInput): boolean {
  return (
    v.targetPerShareOrdinaryIncome > 0 ||
    v.targetPerShareNetAsset > 0 ||
    v.companies.some(
      (c) => c.name.trim() !== "" || c.avgClosingPrice > 0 || c.perShareOrdinaryIncome > 0 || c.perShareNetAsset > 0,
    )
  );
}
