"use client";

/**
 * ⑥ 상속인 및 수유자의 증여세액 공제 (⑫) — HeirGiftCreditDetailCard (§28)
 * ⓐ 증여세 산출세액 / ⓑ 한도((⑪ + *4 세대생략 할증) × 일반 증여 과세표준 / ⑥㉢) / ⓒ Min. 영리법인 제외.
 *   일반 증여 과세표준 = 직접배부 − 특례 증여 과세표준(조특법 §30의5⑩ — 특례분은 §28② 한도 밖).
 * §28① 단서: 제척기간 만료 증여세는 ⓐ에 남기고 따로 빼서 보인다(⑫a 서식 칸 그대로), 과세가액 5억원 이하면 ⓒ 0과 사유.
 * 2001.1.1. 전 상속개시분(echo giftCreditValueRatio): ⓑ = 산출세액 × 증여재산가액 ÷ (상속재산 + 상속인·수유자 가산 증여재산가액)
 *   + 할증 × 증여재산가액 ÷ 그 상속인 과세가액 상당액(구 §28② 후단 — 엔진 heirValueRatioLimit) + 「분모 구성 확인 필요」 고지.
 *   비율이 1 이상이거나 약분식이 각자가 납부할 상속세액(⑪ + 할증)을 넘으면 그 금액으로 제한한 행을 더 보인다(같은 헬퍼 판정).
 * echo: perHeir[h].priorGiftComputedTax/priorGiftCreditLimit/priorGiftCredit/computedTaxShare/
 *       directTaxBaseShare/priorGiftTaxBase(과세표준 0원)/priorGiftSpecialTaxBase/priorGiftTimeBarredTax/taxBaseShare ·
 *       heirAllocationResult.giftCreditExcludedByThreshold
 */

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { sortHeirs, labelOf } from "@/lib/calc/heir-allocation-summary";
import { DetailTable, DetailRow, ExpandButton } from "../deduction-breakdown/shared";
import { Frac } from "../shared/FormulaParts";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { INH } from "@/lib/tax-engine/legal-codes";
import { startupTaxCreditCitation } from "@/lib/tax-engine/special-treatment-citation";
import { familyBusinessAppliesStartupCitation } from "@/lib/tax-engine/special-treatment-citation";
import { heirValueRatioLimitDetail } from "@/lib/tax-engine/inheritance-gift-credit-value-ratio";

/** R2: 납세의무자(엔진 isTaxPayer)의 사전증여 증여세 산출세액 합 (⑫ 표시 조건) — 영리법인·상속인 외 자연인은 ⑩ */
export function hasHeirGiftCredit(result: InheritanceTaxResult, heirs: Heir[]): boolean {
  const perHeir = result.heirAllocationResult?.perHeir ?? {};
  return heirs
    .filter((h) => perHeir[h.id]?.isTaxPayer !== false)
    .reduce((s, h) => s + (perHeir[h.id]?.priorGiftComputedTax ?? 0), 0) > 0;
}

export function HeirGiftCreditDetailCard({
  result,
  heirs,
}: {
  result: InheritanceTaxResult;
  heirs: Heir[];
}) {
  const [open, setOpen] = useState(false);
  if (!hasHeirGiftCredit(result, heirs)) return null;

  const perHeir = result.heirAllocationResult?.perHeir ?? {};
  const rows = sortHeirs(heirs).filter(
    (h) => perHeir[h.id]?.isTaxPayer !== false && (perHeir[h.id]?.priorGiftComputedTax ?? 0) > 0,
  );
  const total = rows.reduce((s, h) => s + (perHeir[h.id]?.priorGiftCredit ?? 0), 0);
  const excludedByThreshold = result.heirAllocationResult?.giftCreditExcludedByThreshold === true;
  const valueRatio = result.heirAllocationResult?.giftCreditValueRatio;

  return (
    <div data-testid="calc-basis-card-heir-credit">
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm">상속인·수유자 증여세액공제 <span className="text-muted-foreground">(⑫)</span></span>
        <span className="flex items-center gap-1">
          <span className="font-mono text-sm tabular-nums">{formatKRW(total)}</span>
          <ExpandButton expanded={open} onClick={() => setOpen((v) => !v)} />
        </span>
      </div>
      <div className={open ? "block" : "hidden print:block"}>
        <DetailTable>
          {rows.map((h) => {
            const p = perHeir[h.id]!;
            // 조특법 특례 증여세는 ⓐ(증여세 산출세액)에 들어 있지만 §28② 후단 한도(ⓑ)를 받지 않는다 — 일반분·특례분을 나눠 보인다
            const specialCut = p.priorGiftSpecialCut ?? 0;
            // ⓔ 중 공제할 산출세액이 남지 않아 공제하지 않은 몫 — 나머지는 다른 납세의무자에게 배부한다(다 못 나눈 금액은 집계표 고지, 옛 이력에는 이 echo가 없다)
            const specialNonRefundable = p.priorGiftSpecialNonRefundable ?? 0;
            const specialMoved = specialCut - specialNonRefundable;
            const specialKept = p.priorGiftSpecialCredit ?? 0;
            const specialFull = specialKept + specialCut;
            const name = labelOf(h.id, heirs);
            // ⓑ 한도는 비율로 배부한 ⑪로 낸다 — 비율 없이 나눠 더한 몫(unratedTaxShare)은 뺀다(엔진과 같음)
            const ratioTax = p.computedTaxShare - (p.unratedTaxShare ?? 0);
            // ⑬ 합계 음수 조정으로 ⑫c에서 뺀 금액 — ⓒ는 빼기 전, ⑫c는 뺀 후
            const trimmed = p.priorGiftCreditTrimmed ?? 0;
            const creditBeforeTrim = p.priorGiftCredit + trimmed;
            // ⓑ 각자가 납부할 상속세액 = ⑪ + 그 상속인 §27 할증(*4) — 할증이 있으면 두 항을 나눠 보인다(엔진 ⑫b와 같음).
            // ⓑ 분자 = 일반 증여 과세표준. 특례 과세표준이 있으면 직접배부에서 뺀 값을 보인다(엔진 ⑫b 분자와 같음).
            // §28① 단서 전단: 제척기간 만료 증여는 증여세(ⓐ에서 뺌)만 공제 밖 — 한도 분자(가산한 증여재산의 과세표준)에는 남는다(엔진 ⑫b·⑫c와 같음)
            const specialTaxBase = p.priorGiftSpecialTaxBase ?? 0;
            const barredTax = p.priorGiftTimeBarredTax ?? 0;
            // 과세표준 0원이면 직접배부는 0이고 증여 과세표준은 priorGiftTaxBase echo에 남는다(엔진 ⑫b는 과세표준상당액 0이라 0)
            const zeroBaseGiftTaxBase = p.priorGiftTaxBase;
            const giftBase = zeroBaseGiftTaxBase ?? p.directTaxBaseShare;
            const giftBaseLabel = zeroBaseGiftTaxBase !== undefined ? "증여재산 과세표준" : "직접배부";
            // 가목 음수를 0 처리한 결과(echo) — ⓑ 비율은 100%까지만(엔진 heirPriorGiftCreditLimit capAtTaxBaseShare)
            const capped =
              result.heirAllocationResult?.clampedTaxBaseShareByHeir !== undefined && giftBase > p.taxBaseShare;
            const numerator = capped
              ? `과세표준상당액 ${formatKRW(p.taxBaseShare)} (${giftBaseLabel} ${formatKRW(giftBase)} · 100% 상한)`
              : specialTaxBase > 0
                ? `일반 증여 과세표준 ${formatKRW(giftBase - specialTaxBase)} (${giftBaseLabel} ${formatKRW(giftBase)} − 특례 증여 과세표준 ${formatKRW(specialTaxBase)})`
                : `${giftBaseLabel} ${formatKRW(giftBase)}`;
            const aLessBarred = barredTax > 0 ? "ⓐ − 제척기간 만료분과" : "ⓐ와";
            return (
              <div key={h.id}>
                <DetailRow
                  label={`${name} ⓐ ${specialFull > 0 ? "일반 " : ""}증여세 산출세액`}
                  value={formatKRW((p.priorGiftComputedTax ?? 0) - specialFull)}
                />
                {barredTax > 0 && (
                  <DetailRow
                    label={`ⓐ 중 증여세 부과제척기간 만료분 — 공제 제외 (${TAX_CREDIT.GIFT_TAX_CREDIT}① 단서)`}
                    value={`−${formatKRW(barredTax)}`}
                    indent
                    muted
                  />
                )}
                {excludedByThreshold ? (
                  <DetailRow
                    label={`${name} ⓒ 사전증여세액공제 — 상속세 과세가액 5억원 이하라 공제하지 않음 (${TAX_CREDIT.GIFT_TAX_CREDIT}① 단서)`}
                    value={formatKRW(p.priorGiftCredit)}
                    deduction
                  />
                ) : (
                  <>
                    <DetailRow label={`${name} ⓑ 공제 한도`} value={formatKRW(p.priorGiftCreditLimit ?? 0)} />
                    {valueRatio ? (
                      <>
                      <DetailRow
                        label={
                          <>
                            = 산출세액 {formatKRW(valueRatio.computedTax)} ×{" "}
                            <Frac
                              top={`증여재산가액 ${formatKRW(p.priorGiftCreditValueRatioGiftValue ?? 0)}`}
                              bottom={`상속재산 + 상속인·수유자 증여재산가액 ${formatKRW(valueRatio.heirsEstateValue)}`}
                            />
                            {p.generationSkipSurcharge > 0 && (
                              <>
                                {" "}+ 세대생략 할증 {formatKRW(p.generationSkipSurcharge)} ×{" "}
                                <Frac
                                  top={`증여재산가액 ${formatKRW(p.priorGiftCreditValueRatioGiftValue ?? 0)}`}
                                  bottom={`과세가액 상당액 ${formatKRW(p.taxableValueShare)}`}
                                />
                              </>
                            )}
                          </>
                        }
                        value=""
                        indent
                        muted
                      />
                      {heirValueRatioLimitDetail(
                        {
                          ...valueRatio,
                          surcharge: p.generationSkipSurcharge,
                          heirValue: p.taxableValueShare,
                          payableTax: ratioTax + p.generationSkipSurcharge,
                        },
                        p.priorGiftCreditValueRatioGiftValue ?? 0,
                      ).cappedAtPayable && (
                        <DetailRow
                          label={`→ 비율이 1을 넘거나 위 금액이 각자가 납부할 상속세액(산출세액 배부 ${formatKRW(ratioTax)}${p.generationSkipSurcharge > 0 ? ` + 세대생략 할증 ${formatKRW(p.generationSkipSurcharge)}` : ""})을 넘어 그 금액을 한도로 함 — 분모 구성 확인 필요`}
                          value=""
                          indent
                          muted
                        />
                      )}
                      </>
                    ) : zeroBaseGiftTaxBase !== undefined ? (
                    <DetailRow
                      label={`= 상속세 과세표준이 0원이라 과세표준상당액 0원 — 한도 0 (${numerator})`}
                      value=""
                      indent
                      muted
                    />
                    ) : capped && p.taxBaseShare <= 0 ? (
                    <DetailRow
                      label={`= 과세표준상당액이 음수라 0원으로 봐 한도 0 (${giftBaseLabel} ${formatKRW(giftBase)})`}
                      value=""
                      indent
                      muted
                    />
                    ) : (
                    <DetailRow
                      label={
                        <>
                          ={" "}
                          {p.generationSkipSurcharge > 0
                            ? `(산출세액 배부 ${formatKRW(ratioTax)} + 세대생략 할증 ${formatKRW(p.generationSkipSurcharge)})`
                            : `산출세액 배부 ${formatKRW(ratioTax)}`}{" "}
                          ×{" "}
                          <Frac
                            top={numerator}
                            bottom={`과세표준상당액 ${formatKRW(p.taxBaseShare)}`}
                          />
                        </>
                      }
                      value=""
                      indent
                      muted
                    />
                    )}
                    {specialFull > 0 ? (
                      <>
                        <DetailRow
                          label={`${name} ⓒ 일반 증여세액공제 = ${aLessBarred} ⓑ 중 작은 금액`}
                          value={formatKRW(creditBeforeTrim - specialKept)}
                        />
                        <DetailRow
                          label={`${name} ⓓ 특례 증여세액(${startupTaxCreditCitation(result.appliedLawDate)}·${familyBusinessAppliesStartupCitation(result.appliedLawDate)} — ⓑ 한도 없음)`}
                          value={formatKRW(specialFull)}
                        />
                        {specialMoved > 0 && (
                          <DetailRow
                            label={`${name} ⓔ ⓓ 중 ⑪ + 할증을 넘어 이 사람에게서 빼지 않은 금액`}
                            value={`−${formatKRW(specialMoved)}`}
                            indent
                            muted
                          />
                        )}
                        {specialNonRefundable > 0 && (
                          <DetailRow
                            label={`${name} ⓕ ⓓ 중 공제할 산출세액이 남지 않아 공제하지 않은 금액 (환급하지 않음)`}
                            value={`−${formatKRW(specialNonRefundable)}`}
                            indent
                            muted
                          />
                        )}
                        {trimmed > 0 && (
                          <DetailRow label={`${name} ⓖ ⑬ 합계가 음수가 되지 않게 뺀 금액`} value={`−${formatKRW(trimmed)}`} indent muted />
                        )}
                        <DetailRow
                          label={`${name} ⑫c 사전증여세액공제 = ⓒ + ⓓ${specialMoved > 0 ? " − ⓔ" : ""}${specialNonRefundable > 0 ? " − ⓕ" : ""}${trimmed > 0 ? " − ⓖ" : ""}`}
                          value={formatKRW(p.priorGiftCredit)}
                          deduction
                        />
                      </>
                    ) : trimmed > 0 ? (
                      <>
                        <DetailRow label={`${name} ⓒ ${aLessBarred} ⓑ 중 작은 금액`} value={formatKRW(creditBeforeTrim)} />
                        <DetailRow label={`${name} ⓓ ⑬ 합계가 음수가 되지 않게 뺀 금액`} value={`−${formatKRW(trimmed)}`} indent muted />
                        <DetailRow label={`${name} ⑫c 사전증여세액공제 = ⓒ − ⓓ`} value={formatKRW(p.priorGiftCredit)} deduction />
                      </>
                    ) : (
                      <DetailRow
                        label={`${name} ⓒ 사전증여세액공제 = ${aLessBarred} ⓑ 중 작은 금액`}
                        value={formatKRW(p.priorGiftCredit)}
                        deduction
                      />
                    )}
                  </>
                )}
              </div>
            );
          })}
          {valueRatio && !excludedByThreshold && (
            <div className="px-3 py-2 text-caption text-muted-foreground leading-relaxed">
              ⓘ 2001.1.1. 전 상속개시분이라 ⓑ 한도는 과세표준 비율이 아니라 재산가액 비율({TAX_CREDIT.GIFT_TAX_CREDIT_PRE2001} 후단)입니다.
              「상속재산」은 상속세 과세가액 상당액으로 보고, 상속인·수유자가 아닌 사람이 받은 증여재산가액은 분모에서 뺐습니다({INH.TAXPAYER_SHARE_GIFTS_PRE2001}).
              분모에 채무·비과세 재산을 어떻게 반영하는지 당시 해석례를 찾지 못했습니다 — 분모 구성 확인 필요.
            </div>
          )}
        </DetailTable>
      </div>
    </div>
  );
}
