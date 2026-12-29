"use client";

/**
 * ⑤ 상속인·수유자가 아닌 자(영리법인·상속인 외 자연인)의 증여세액 공제 (⑩) — CorporateGiftCreditDetailCard (§28)
 * ⑩a 증여세 산출세액 / ⑩b 한도(산출세액×그 사람의 증여 과세표준÷과세표준) / ⑩c Min
 * 대상 = 엔진 isTaxPayer === false 전원 — 상속인별 집계표 ⑩a~c와 같은 집합(RO2612 view-inheritance-07).
 * ⑩c = 영리법인 사전증여 §28 공제(priorGiftCreditAmount) + 상속인 외 자연인 공제(nonHeirGiftCredit).
 *   영리법인 유증분 §3의2① 면제는 증여세액공제가 아니어서 넣지 않는다 — 집계표 ⑩d (view-inheritance-04).
 * §28① 단서: 제척기간 만료 증여세는 ⓐ에서 따로 빼서 보이고, 과세가액 5억원 이하면 ⓒ 0인 사유를 밝힌다.
 * 2001.1.1. 전 상속개시분(echo giftCreditValueRatio): 상속인 외 자연인 ⓑ = 산출세액 × 증여재산가액 ÷ 상속세 과세가액
 *   (구 §28② 전단 — 엔진 valueRatioLimit) + 「분모 구성 확인 필요」 고지. 영리법인 수증은 그 시기 ⑧·⑫에서 막는다.
 *   증여재산가액이 과세가액 이상(비율 1 이상)이면 한도 = 산출세액인 행을 더 보인다(같은 헬퍼 판정).
 * echo: perHeir.priorGiftComputedTax/priorGiftCreditLimit/nonHeirGiftCreditLimit/nonHeirGiftCredit/
 *       priorGiftTimeBarredTax/priorGiftTaxBase(과세표준 0원) · corporateExemption.priorGiftCreditAmount ·
 *       heirAllocationResult.giftCreditExcludedByThreshold
 */

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { sortHeirs, labelOf, hasCorporateLegateeGift } from "@/lib/calc/heir-allocation-summary";
import { DetailTable, DetailRow, SubTotalRow, ExpandButton } from "../deduction-breakdown/shared";
import { Frac } from "../shared/FormulaParts";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { corporateExemptionArticleLabel } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { isValueRatioAtCap } from "@/lib/tax-engine/inheritance-gift-credit-value-ratio";

export function CorporateGiftCreditDetailCard({
  result,
  heirs,
}: {
  result: InheritanceTaxResult;
  heirs: Heir[];
}) {
  const [open, setOpen] = useState(false);
  const a = result.heirAllocationResult;
  const perHeir = a?.perHeir ?? {};
  const corps = sortHeirs(heirs).filter((h) => perHeir[h.id]?.isTaxPayer === false);
  // 수증자를 고르지 않은 비상속인 증여 — 상속인 열이 없어 합계로만(사용자 결정 2026-12-17, 엔진 echo manualNonHeirGifts)
  const manual = a?.manualNonHeirGifts;
  if (corps.length === 0 && !manual) return null;

  const exemption =
    (result.corporateExemption?.priorGiftCreditAmount ?? 0) +
    corps.reduce((s, h) => s + (perHeir[h.id]?.nonHeirGiftCredit ?? 0), 0) +
    (manual?.credit ?? 0);
  // 납부의무자와 유증받은 영리법인의 직접배부 합 — 나눌 순재산이 없을 때 엔진이 쓰는 분모(directTaxBaseTotal)
  const rowsDirectTotal = Object.values(perHeir).reduce(
    (s, p) => s + (p.isTaxPayer !== false || p.corporateLegateeGiftTaxShare !== undefined ? p.directTaxBaseShare : 0),
    0,
  );
  const excludedByThreshold = a?.giftCreditExcludedByThreshold === true;
  const valueRatio = a?.giftCreditValueRatio;
  const hasBarred =
    corps.some((h) => (perHeir[h.id]?.priorGiftTimeBarredTax ?? 0) > 0) || (manual?.timeBarredTax ?? 0) > 0;
  const bequestExemption = corps.reduce(
    (s, h) => s + (perHeir[h.id]?.corporateBequestExemption ?? 0),
    0,
  );

  return (
    <div data-testid="calc-basis-card-corporate-credit">
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm">상속인·수유자 외 증여세액공제{hasCorporateLegateeGift(perHeir) && " — 유증받은 영리법인 포함"} <span className="text-muted-foreground">(⑩)</span></span>
        <span className="flex items-center gap-1">
          <span className="font-mono text-sm tabular-nums">{formatKRW(exemption)}</span>
          <ExpandButton expanded={open} onClick={() => setOpen((v) => !v)} />
        </span>
      </div>
      <div className={open ? "block" : "hidden print:block"}>
        <DetailTable>
          {corps.map((h) => {
            const p = perHeir[h.id];
            if (!p) return null;
            const isNatural = p.nonHeirGiftCreditLimit !== undefined; // 상속인 외 자연인 (§28② 본문)
            const barredTax = p.priorGiftTimeBarredTax ?? 0;
            // 과세표준 0원이면 ⑥ 직접배부는 0 — 증여 과세표준은 priorGiftTaxBase echo에 남는다
            const giftBase = p.priorGiftTaxBase ?? p.directTaxBaseShare ?? 0;
            // 유증도 받은 영리법인(수유자) — §28② 후단 한도 = 배부대상 산출세액 × 증여 과세표준 ÷ ⑪ 배부 분모
            const isCorpLegatee = p.corporateLegateeGiftTaxShare !== undefined;
            const excess = p.corporateLegateeGiftExcess ?? 0;
            // 가목이 음수면 엔진이 증여 과세표준을 그 법인의 과세표준상당액까지(순재산이 없으면 직접배부 합의 비율로) 줄여 계산한다
            const limitBase = isCorpLegatee ? Math.max(0, Math.min(giftBase, p.taxBaseShare)) : giftBase;
            const limitByDirect =
              isCorpLegatee && (a?.indirectDistributionBase ?? 1) <= 0 && (a?.indirectNumerator ?? 0) < 0;
            return (
              <div key={h.id}>
                <DetailRow label={`${labelOf(h.id, heirs)} ⓐ 증여세 산출세액`} value={formatKRW(p.priorGiftComputedTax ?? 0)} />
                {barredTax > 0 && (
                  <DetailRow
                    label={`ⓐ 중 증여세 부과제척기간 만료분 — 공제 제외 (${TAX_CREDIT.GIFT_TAX_CREDIT}① 단서)`}
                    value={`−${formatKRW(barredTax)}`}
                    indent
                    muted
                  />
                )}
                <DetailRow
                  label={`${labelOf(h.id, heirs)} ⓑ 공제 한도`}
                  value={formatKRW((isNatural ? p.nonHeirGiftCreditLimit : p.priorGiftCreditLimit) ?? 0)}
                />
                {valueRatio && isNatural ? (
                  <>
                  <DetailRow
                    label={
                      <>
                        = 산출세액 {formatKRW(valueRatio.computedTax)} ×{" "}
                        <Frac
                          top={`증여재산가액 ${formatKRW(p.priorGiftCreditValueRatioGiftValue ?? 0)}`}
                          bottom={`상속세 과세가액 ${formatKRW(valueRatio.taxableEstateValue)}`}
                        />
                      </>
                    }
                    value=""
                    indent
                    muted
                  />
                  {isValueRatioAtCap(p.priorGiftCreditValueRatioGiftValue ?? 0, valueRatio.taxableEstateValue) && (
                    <DetailRow
                      label="→ 증여재산가액이 상속세 과세가액 이상이라 비율 1 — 한도 = 산출세액 (분모 구성 확인 필요)"
                      value=""
                      indent
                      muted
                    />
                  )}
                  </>
                ) : result.taxBase <= 0 ? (
                // 과세표준 0원 — 분모 0인 분수 대신 사유 한 줄(⑫ HeirGiftCreditDetailCard와 같은 처리 · 엔진 ⓑ는 taxBase > 0 가드로 0)
                <DetailRow
                  label={`= 상속세 과세표준이 0원이라 한도 0 (${isNatural ? "증여재산 과세표준" : "영리법인 과세표준"} ${formatKRW(giftBase)})`}
                  value=""
                  indent
                  muted
                />
                ) : (
                <DetailRow
                  label={
                    <>
                      = {isCorpLegatee ? "배부대상 산출세액" : "산출세액"}{" "}
                      {formatKRW(isCorpLegatee ? (a?.distributableTax ?? 0) : result.computedTax)} ×{" "}
                      {/* 분자는 «그 법인 하나의» 과세표준이어야 한다 — ⓑ 한도(p.priorGiftCreditLimit)가
                          그렇게 계산된 값이다. 종전에는 `taxBase − computedTaxShareDenominator`로
                          역산했는데, 엔진 분모는 `taxBase − corporateGiftTaxBase −
                          nonPayerNaturalGiftTaxBase`라 그 역산값은 (전 영리법인 합계 + 비상속인
                          자연인 사전증여 과세표준)이 된다. 법인이 2곳 이상이거나 비상속인 자연인
                          사전증여가 있으면 산식과 값이 어긋났다. 엔진 echo를 행마다 그대로 쓴다. */}
                      <Frac
                        top={
                          limitBase < giftBase
                            ? `과세표준상당액 ${formatKRW(limitBase)} (증여 과세표준 ${formatKRW(giftBase)} · 100% 상한)`
                            : `${isNatural ? "증여재산 과세표준" : "영리법인 과세표준"} ${formatKRW(giftBase)}`
                        }
                        bottom={
                          limitByDirect
                            ? `상속인·수유자가 받은 증여 과세표준 합계 ${formatKRW(rowsDirectTotal)}`
                            : isCorpLegatee
                            ? `⑪ 배부 분모 ${formatKRW(a?.computedTaxShareDenominator ?? 0)}`
                            : `과세표준 ${formatKRW(result.taxBase)}`
                        }
                      />
                    </>
                  }
                  value=""
                  indent
                  muted
                />
                )}
                {excess > 0 && (
                  <DetailRow
                    label="ⓑ 중 공제할 증여세액을 넘는 금액 — 유증도 받은 영리법인이라 납부의무자가 없어 결정세액에서 뺌 (확인 필요)"
                    value={formatKRW(excess)}
                    indent
                    muted
                  />
                )}
              </div>
            );
          })}
          {manual && (
            <div data-testid="calc-basis-manual-non-heir">
              <DetailRow
                label={`수증자를 고르지 않은 비상속인 증여 ${manual.count}건 ⓐ 증여세 산출세액`}
                value={formatKRW(manual.giftTax)}
              />
              {(manual.timeBarredTax ?? 0) > 0 && (
                <DetailRow
                  label={`ⓐ 중 증여세 부과제척기간 만료분 — 공제 제외 (${TAX_CREDIT.GIFT_TAX_CREDIT}① 단서)`}
                  value={`−${formatKRW(manual.timeBarredTax ?? 0)}`}
                  indent
                  muted
                />
              )}
              <DetailRow label="수증자를 고르지 않은 비상속인 증여 ⓑ 공제 한도" value={formatKRW(manual.creditLimit)} />
              <DetailRow
                label={
                  valueRatio ? (
                    <>
                      = 같은 이름끼리 묶어 산출세액 {formatKRW(valueRatio.computedTax)} ×{" "}
                      <Frac top="증여재산가액" bottom={`상속세 과세가액 ${formatKRW(valueRatio.taxableEstateValue)}`} />의 합
                    </>
                  ) : result.taxBase <= 0 ? (
                    `= 상속세 과세표준이 0원이라 한도 0 (증여재산 과세표준 합계 ${formatKRW(manual.giftTaxBase)})`
                  ) : (
                    <>
                      = 같은 이름끼리 묶어 산출세액 {formatKRW(result.computedTax)} ×{" "}
                      <Frac top="증여재산 과세표준" bottom={`과세표준 ${formatKRW(result.taxBase)}`} />의 합 (증여재산 과세표준 합계{" "}
                      {formatKRW(manual.giftTaxBase)})
                    </>
                  )
                }
                value=""
                indent
                muted
              />
              <DetailRow
                label="수증자를 고르지 않은 비상속인 증여 ⓒ 공제액 = 같은 이름끼리 묶어 ⓐ와 ⓑ 중 작은 금액의 합"
                value={formatKRW(manual.credit)}
              />
            </div>
          )}
          <SubTotalRow
            label={
              excludedByThreshold
                ? `ⓒ 공제할 증여세액 — 상속세 과세가액 5억원 이하라 공제하지 않음 (${TAX_CREDIT.GIFT_TAX_CREDIT}① 단서)`
                : `ⓒ 공제할 증여세액 = ${hasBarred ? "ⓐ − 제척기간 만료분과" : "ⓐ와"} ⓑ 중 작은 금액`
            }
            value={formatKRW(exemption)}
          />
          {valueRatio && !excludedByThreshold && (
            <div className="px-3 py-2 text-caption text-muted-foreground leading-relaxed">
              ⓘ 2001.1.1. 전 상속개시분이라 ⓑ 한도는 과세표준 비율이 아니라 재산가액 비율({TAX_CREDIT.GIFT_TAX_CREDIT_PRE2001} 전단)입니다.
              「상속재산」은 상속세 과세가액 상당액(사전증여 가산 포함)으로 보았습니다. 분모에 채무·비과세 재산을 어떻게 반영하는지
              당시 해석례를 찾지 못했습니다 — 분모 구성 확인 필요.
            </div>
          )}
          {bequestExemption > 0 && (
            <div className="px-3 py-2 text-caption text-muted-foreground leading-relaxed">
              ⓘ 영리법인 유증분 면제세액 {formatKRW(bequestExemption)}({corporateExemptionArticleLabel(result.appliedLawDate)})은 증여세액공제가 아니어서
              ⓒ에 넣지 않습니다 — 상속인별 집계표 ⑩d·위 ⑪ 산출세액 배부의 영리법인 행 참조. 주주 환원 명세는 별지 부표5 참조.
            </div>
          )}
        </DetailTable>
      </div>
    </div>
  );
}
