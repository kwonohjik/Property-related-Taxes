"use client";

/**
 * 가업·영농 사후관리 계산기의 「당초 상속세 신고 내용」 입력.
 * 추징세액은 산입액을 과세가액에 더하고 §24 한도를 다시 계산해 구하므로 과세표준 한 칸으로는 부족하다.
 */
import { CurrencyInput, formatKRW, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  buildOriginalReturn,
  needsLimitSubtraction,
  RECAPTURE_LIMIT_RECALC_NOTICE,
  RECAPTURE_SECTION24_THRESHOLD_NOTICE,
  type OriginalReturnForm,
} from "@/lib/calc/postmgmt-original-return";
import { recalcAfterAddback } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import type { RecaptureRecalculation } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";

export function OriginalReturnFields({
  value,
  onChange,
  originalDeduction,
}: {
  value: OriginalReturnForm;
  onChange: (next: OriginalReturnForm) => void;
  /** 공제받은 가업·영농 공제액 — 공제 합계보다 크면 오류 */
  originalDeduction: string;
}) {
  const built = buildOriginalReturn(value, parseAmount(originalDeduction));
  // 필수 3칸을 다 채우기 전에는 오류를 띄우지 않는다
  const filled = [value.taxableEstateValue, value.rawTotalDeduction, value.deductionLimit].every((v) => v !== "");
  const set = (key: keyof OriginalReturnForm) => (next: string) => onChange({ ...value, [key]: next });

  return (
    <ToneCard tone="sky" title="당초 상속세 신고 내용">
      <div data-testid="postmgmt-original-return" className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <CurrencyInput
            label="상속세 과세가액"
            value={value.taxableEstateValue}
            onChange={set("taxableEstateValue")}
            hint="별지 제9호서식 ⑱"
          />
          <CurrencyInput
            label="상속공제 항목 금액 합계 (한도 적용 전)"
            value={value.rawTotalDeduction}
            onChange={set("rawTotalDeduction")}
            hint="부표 3 — 가업·영농공제를 포함한 각 공제 항목 금액을 더한 값"
          />
          <CurrencyInput
            label="공제적용한도액"
            value={value.deductionLimit}
            onChange={set("deductionLimit")}
            hint="부표 3 ㉚"
          />
          {needsLimitSubtraction(value) && (
            <div className="md:col-span-2">
              <CurrencyInput
                label="§24 한도에서 빼는 금액"
                value={value.limitSubtraction}
                onChange={set("limitSubtraction")}
                hint="§24 1호~3호를 더한 값 — 1호: 선순위인 상속인이 아닌 자에게 유증등을 한 재산가액 / 2호: 선순위인 상속인의 상속 포기로 그 다음 순위 상속인이 상속받은 재산가액 / 3호: 상속세 과세가액에 가산한 증여재산가액에서 §53·§53의2·§54 공제액을 뺀 가액(당초 상속세 과세가액이 5억원을 초과한 경우에만 더합니다)"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                공제적용한도액이 0원이면 이 금액이 과세가액 이상이라는 것만 알 수 있어, 산입 후 한도(과세가액 + 산입액 −
                이 금액)를 구하려면 금액을 알아야 합니다.
              </p>
            </div>
          )}
          <CurrencyInput
            label="감정평가수수료 공제액"
            value={value.appraisalFee}
            onChange={set("appraisalFee")}
            hint="별지 제9호서식 ⑳ — 없으면 비워두세요"
          />
        </div>

        {filled && built.error && (
          <div data-testid="postmgmt-original-error">
            <ToneCard tone="rose">
              <p className="text-xs">{built.error}</p>
            </ToneCard>
          </div>
        )}
        {built.value && (
          <div className="space-y-1">
            <p className="flex justify-between gap-2 text-xs font-semibold">
              <span>당초 과세표준</span>
              <span className="font-mono tabular-nums" data-testid="postmgmt-original-tax-base">
                {formatKRW(recalcAfterAddback(built.value, 0).originalTaxBase)}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              과세가액 − 공제액(한도 적용) − 감정평가수수료. 별지 제9호서식 ㉑과 같은지 확인하세요.
            </p>
          </div>
        )}
      </div>
    </ToneCard>
  );
}

/** 결과 카드의 §24 재계산 안내 — 산입한 금액이 있을 때만 */
export function RecaptureRecalculationNotices({ recalculation }: { recalculation?: RecaptureRecalculation }) {
  if (!recalculation) return null;
  return (
    <div className="space-y-2" data-testid="postmgmt-limit-recalc-notice">
      <p className="text-xs text-muted-foreground">{RECAPTURE_LIMIT_RECALC_NOTICE}</p>
      {recalculation.section24ThresholdCrossed && (
        <div data-testid="postmgmt-section24-threshold-notice">
          <ToneCard tone="amber">
            <p className="text-xs">{RECAPTURE_SECTION24_THRESHOLD_NOTICE}</p>
          </ToneCard>
        </div>
      )}
    </div>
  );
}

/** 다시 계산한 값 4줄 (가업 — 영농은 산식 상세 `breakdown`이 같은 값을 싣는다) */
export function RecaptureRecalculationRows({ recalculation }: { recalculation: RecaptureRecalculation }) {
  const rows: [string, number][] = [
    ["당초 과세표준", recalculation.originalTaxBase],
    ["산입 후 상속세 과세가액", recalculation.estateValueAfter],
    ["다시 계산한 §24 공제 한도", recalculation.deductionLimitAfter],
    ["다시 계산한 과세표준", recalculation.taxBaseAfter],
  ];
  return (
    <ul className="space-y-1 text-caption" data-testid="postmgmt-recalc-rows">
      {rows.map(([label, amount]) => (
        <li key={label} className="flex justify-between gap-2">
          <span className="text-muted-foreground">{label}</span>
          <span className="font-mono tabular-nums">{formatKRW(amount)}</span>
        </li>
      ))}
    </ul>
  );
}
