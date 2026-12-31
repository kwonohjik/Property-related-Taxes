"use client";

/**
 * GoodwillInputsSection — 영업권 보완 입력 (PR-0d · 계획 D-13 · D-16)
 *
 *   아. 매입 무체재산권(감가상각 후) — 상증령 §59② 단서 · 부표3 제5쪽 「아」
 *   §55③2호 단서 가·나목 — 2호(사업개시 3년 미만 등)여도 법인전환 요건을 갖추면 영업권 합산 (2015.2.3.~)
 *   §59② 괄호 — 단서 적용 시 가중평균에 개인사업 기간 순손익액 포함 (2020.2.11.~ · 연도별 직접 입력)
 *
 * 노출 술어는 엔진·⑧과 같은 헬퍼(resolveGoodwillExclusionReason·resolveGoodwillProviso). store에는 onChange로만 쓴다.
 */

import { useMemo } from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup, type RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type {
  UnlistedGoodwillInputs,
  UnlistedStockValuationInput,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { resolveSection54_4_2ByBusinessStart } from "@/lib/tax-engine/property-valuation/section-54-4-2-business-period";
import { isSection54_4_2ByBusinessStart } from "@/lib/tax-engine/property-valuation/section-54-4-2-business-period";
import { resolveGoodwillExclusionReason } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { hasSection55_3_2Proviso } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { hasSection59_2PersonalPeriod } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { PRE2020_PROVISO_UNSUPPORTED_MESSAGE } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { netAssetOnlyReasonsOf } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import { goodwillInputsIssue } from "@/lib/calc/goodwill-inputs-validate";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { VALUATION } from "@/lib/tax-engine/legal-codes";

type SlotKind = "corporate" | "personal";

const SLOT_OPTIONS: RadioCardOption<SlotKind>[] = [
  { value: "corporate", label: "법인 사업연도 금액" },
  { value: "personal", label: "직접 입력 · 개인사업 기간(전환 연도는 합계)" },
];

const WEIGHT = [3, 2, 1] as const;

function won(n: number): string {
  return `${n < 0 ? "△" : ""}${Math.abs(n).toLocaleString("ko-KR")}원`;
}

export interface GoodwillInputsSectionProps {
  /** effectiveInput(평가기준일 fallback 적용) */
  input: UnlistedStockValuationInput;
  onChange: (next: UnlistedGoodwillInputs | undefined) => void;
}

export function GoodwillInputsSection({ input, onChange }: GoodwillInputsSectionProps) {
  const g = input.goodwillInputs;
  const evaluationDate = toOptionalDate(input.evaluationDate);
  const autoLt3y = isSection54_4_2ByBusinessStart(
    resolveSection54_4_2ByBusinessStart(input.businessStartDate, evaluationDate),
  );
  const isLt3y = resolveGoodwillExclusionReason(netAssetOnlyReasonsOf(input), autoLt3y) === "lt3y";
  const provisoVisible = isLt3y && hasSection55_3_2Proviso(evaluationDate);
  const provisoOn = provisoVisible && g?.section55_3_2Proviso === true;
  const personalEra = hasSection59_2PersonalPeriod(evaluationDate);
  const issue = goodwillInputsIssue(input, evaluationDate);
  const intangibleCalcWithoutA =
    g?.purchasedIntangibleNet === undefined &&
    (input.netAssetValueRaw.evaluationDeltaRows ?? []).some((r) => r.calc?.kind === "intangible");

  // 법인 사업연도 순손익액(참고값 — D-16 「법인 부분 세무조정 금액은 참고값」)
  const corporateIncomes = useMemo(() => {
    if (!provisoOn || !personalEra) return null;
    try {
      return evaluateUnlistedStockV2(input).fiscalYearBreakdowns.map((b) => b.finalNetIncome);
    } catch {
      return null;
    }
  }, [input, provisoOn, personalEra]);

  const patch = (p: Partial<UnlistedGoodwillInputs>) => onChange({ ...g, ...p });

  const setSlot = (i: number, slot: { amount?: number } | null) => {
    const slots = [...(g?.personalPeriodSlots ?? [null, null, null])] as NonNullable<
      UnlistedGoodwillInputs["personalPeriodSlots"]
    >;
    slots[i] = slot;
    patch({ personalPeriodSlots: slots });
  };

  return (
    <ToneCard
      tone="amber"
      title={`영업권 입력 (별지 5쪽 「아」 · ${VALUATION.UNLISTED_GOODWILL_BUSINESS_PERIOD_PROVISO})`}
      bodyClassName="space-y-2"
    >
      <div data-testid="goodwill-inputs-section" className="space-y-2">
        <FieldCard
          label="아. 매입 무체재산권(감가상각 후)"
          unit="원"
          hint={`매입한 무체재산권 중 영업권에 포함해 평가하는 것의 금액(${VALUATION.UNLISTED_GOODWILL_PURCHASED_INTANGIBLE}) — 감가상각비를 뺀 금액으로, 순자산에 들어 있어 영업권 계산액(사)에서 뺍니다. 없으면 비워 둡니다.`}
        >
          <CurrencyInput
            label="아. 매입 무체재산권(감가상각 후)"
            hideLabel
            hideUnit
            data-testid="goodwill-intangible-input"
            value={g?.purchasedIntangibleNet === undefined ? "" : String(g.purchasedIntangibleNet)}
            onChange={(v) => patch({ purchasedIntangibleNet: v.trim() === "" ? undefined : parseAmount(v) })}
          />
        </FieldCard>
        {intangibleCalcWithoutA && (
          <p data-testid="goodwill-intangible-notice" className="text-caption text-amber-800 dark:text-amber-200">
            ② 평가차액에 무체재산권을 계산한 행이 있습니다. 영업권에 포함해 평가하는 권리라면 ①과 ②를 합해 자산에 들어간
            금액을 「아」에 넣습니다. 특허권 등 따로 평가하는 권리는 넣지 않습니다.
          </p>
        )}

        {provisoVisible && (
          <ToggleCard
            tone="amber"
            variant="card"
            title="§55③2호 단서 해당 (개인사업자 법인전환)"
            description="개인사업자가 무체재산권 현물출자 또는 사업 양도·양수(조특령 §29②)로 법인전환 · 그 법인이 사업용 무형자산을 계속 사용 · 개인·법인 사업기간 합계 3년 이상 — 모두 해당하면 2호여도 영업권을 합산합니다"
            checked={provisoOn}
            onCheckedChange={(on) =>
              patch(on ? { section55_3_2Proviso: true } : { section55_3_2Proviso: undefined, personalPeriodSlots: undefined })
            }
            data-testid="goodwill-proviso-toggle"
          >
            {!personalEra ? (
              <ToneCard tone="rose" className="py-2">
                <p data-testid="goodwill-proviso-pre2020" className="text-caption">
                  {PRE2020_PROVISO_UNSUPPORTED_MESSAGE}
                </p>
              </ToneCard>
            ) : (
              <div className="space-y-2" data-testid="goodwill-personal-slots">
                <p className="text-caption text-amber-800 dark:text-amber-200">
                  영업권 가중평균(가)에 개인사업 기간을 포함합니다({VALUATION.UNLISTED_GOODWILL_PERSONAL_PERIOD}). 법인 사업연도가
                  없는 연도는 개인사업 기간 순손익액을, 법인전환 연도는 개인 부분과 법인 부분의 합계를 직접 넣습니다.
                  법령·상증칙·평가서 작성방법에 개인사업 기간 순손익의 산정 방법이 없습니다 — 확인 필요(구법 국세청
                  해석 재삼46014-197: 사업소득금액에 법인 순손익 가감 규정 준용).
                </p>
                {[0, 1, 2].map((i) => {
                  const slot = g?.personalPeriodSlots?.[i] ?? null;
                  const kind: SlotKind = slot ? "personal" : "corporate";
                  const label = input.fiscalYears[i]?.fiscalYearLabel || `${i + 1}년전`;
                  return (
                    <div key={i} className="space-y-1 border-t border-amber-200 pt-1.5 first:border-t-0 first:pt-0">
                      <p className="text-caption font-semibold text-amber-900 dark:text-amber-200">
                        {label} (가중치 ×{WEIGHT[i]})
                        {corporateIncomes && (
                          <span className="ml-2 font-normal font-mono tabular-nums text-gray-600 dark:text-gray-400">
                            법인 사업연도 순손익액(참고) {won(corporateIncomes[i])}
                          </span>
                        )}
                      </p>
                      <RadioCardGroup<SlotKind>
                        name={`goodwill-slot-kind-${i}`}
                        aria-label={`${label} 가중평균에 넣을 금액`}
                        layout="inline"
                        tone="amber"
                        value={kind}
                        onChange={(next) => setSlot(i, next === "personal" ? {} : null)}
                        options={SLOT_OPTIONS.map((o) => ({ ...o, testId: `goodwill-slot-${i}-${o.value}` }))}
                      />
                      {slot && (
                        <CurrencyInput
                          label={`${label} 개인사업 기간 순손익액`}
                          allowNegative
                          hideUnit
                          data-testid={`goodwill-personal-amount-${i}`}
                          value={slot.amount === undefined ? "" : String(slot.amount)}
                          onChange={(v) => setSlot(i, v.trim() === "" ? {} : { amount: parseAmount(v) })}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </ToggleCard>
        )}

        {issue && (
          <ToneCard tone="rose" className="py-2">
            <p data-testid="goodwill-inputs-error" className="text-caption">
              {issue.message}
            </p>
          </ToneCard>
        )}
      </div>
    </ToneCard>
  );
}
