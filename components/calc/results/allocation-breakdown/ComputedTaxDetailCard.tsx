"use client";

/**
 * ④ 상속세 산출세액 (⑦⑧⑨ + ⑪·*5) — ComputedTaxDetailCard (§26)
 * ⑦=과세표준×세율−누진공제 / ⑧ 값만(상세는 세대생략 카드) / ⑨ 소계 / 배부대상 / ⑪ 배부 / *5 부담비율
 * echo: computedTax·computedTaxAppliedRate·computedTaxProgressiveDeduction·generationSkipSurcharge·
 *       heirAllocationResult.distributableTax·computedTaxShareDenominator · perHeir.computedTaxShare/burdenRatio
 */

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { sortHeirs, labelOf } from "@/lib/calc/heir-allocation-summary";
import { corporateExemptionArticleLabel } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateTaxBaseInAllocation } from "@/lib/tax-engine/inheritance-allocation-corporate";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { DetailTable, DetailRow, SubTotalRow, ExpandButton } from "../deduction-breakdown/shared";
import { Frac } from "../shared/FormulaParts";
import { GenerationSkipFormulaRows } from "./GenerationSkipFormulaRows";

export function ComputedTaxDetailCard({
  result,
  heirs,
}: {
  result: InheritanceTaxResult;
  heirs: Heir[];
}) {
  const [open, setOpen] = useState(false);
  const a = result.heirAllocationResult;
  const perHeir = a?.perHeir ?? {};
  const denom = a?.computedTaxShareDenominator ?? 0;
  const distributable = a?.distributableTax ?? 0;
  const nonPayerNaturalGiftCredit = a?.nonPayerNaturalGiftCredit ?? 0;
  const subtotal = result.computedTax + result.generationSkipSurcharge;
  const rate = result.computedTaxAppliedRate;
  const deduction = result.computedTaxProgressiveDeduction;
  // 납세의무자 판정은 엔진 echo(isTaxPayer)로 한다 — relation 문자열로 가르면 비영리법인 수유자(납부의무자)가
  //   빠지고 상속인 외 자연인(며느리 등)이 0원 행으로 들어간다(RO2612 view-inheritance-07).
  //   영리법인 유증분은 ⑪(= §3의2① 면제세액)로 배부되므로 행을 둔다 — Σ⑪ = 배부대상 (view-inheritance-05).
  const rows = sortHeirs(heirs).filter(
    (h) =>
      perHeir[h.id]?.isTaxPayer !== false ||
      (perHeir[h.id]?.corporateBequestExemption ?? 0) > 0 ||
      (perHeir[h.id]?.corporateLegateeGiftTaxShare ?? 0) > 0,
  );
  // 배부대상 산출세액에서 뺀 영리법인 차감액은 «사전증여분 §28 공제»뿐이다 — 유증 면제는 배부 «뒤»에
  //   corporateExemption.amount에 합산된다(inheritance-tax.ts STEP 13.2).
  //   유증도 받은 영리법인의 사전증여는 배부에 남아 있어(상증령 §3①2호) 그 공제는 여기서 빼지 않는다.
  const corpPriorCredit =
    (result.corporateExemption?.priorGiftCreditAmount ?? 0) -
    Object.values(perHeir).reduce((s, p) => s + (p.corporateLegateeGiftCredit ?? 0), 0);

  return (
    <div data-testid="calc-basis-card-computed-tax">
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm">상속세 산출세액 <span className="text-muted-foreground">(⑦~⑨·⑪)</span></span>
        <span className="flex items-center gap-1">
          <span className="font-mono text-sm tabular-nums">{formatKRW(subtotal)}</span>
          <ExpandButton expanded={open} onClick={() => setOpen((v) => !v)} />
        </span>
      </div>
      <div className={open ? "block" : "hidden print:block"}>
        <DetailTable>
          <DetailRow label="⑦ 산출세액" value={formatKRW(result.computedTax)} />
          {rate != null && deduction != null ? (
            <DetailRow
              label={`= 과세표준 ${formatKRW(result.taxBase)} × ${(rate * 100).toFixed(0)}% − 누진공제 ${formatKRW(deduction)}`}
              value=""
              indent
              muted
            />
          ) : (
            <div className="px-3 py-1.5 text-muted-foreground flex items-center gap-1">
              = 과세표준 × 누진세율 <LawArticleModal legalBasis="상증법 §26" label="§26" />
            </div>
          )}
          <DetailRow label="⑧ 세대생략 가산액" value={formatKRW(result.generationSkipSurcharge)} />
          {result.generationSkipDetail && (
            <GenerationSkipFormulaRows detail={result.generationSkipDetail} />
          )}
          <SubTotalRow label="⑨ 산출세액 소계 (⑦ + ⑧)" value={formatKRW(subtotal)} />
          {/* distributableTax는 영리법인 면제 «외에» 상속인 외 자연인의 §28②본문 증여세액공제도
              뺀 값이다(inheritance-allocation.ts:452). 며느리·후순위 인척처럼 법정상속분이 없고
              사전증여만 받은 자가 있으면 두 항이 모두 0이 아니어서 종전 산식은 성립하지 않았다.
              값이 0인 항은 적지 않는다. */}
          <DetailRow
            label={
              "배부대상 산출세액 = ⑦" +
              (corpPriorCredit > 0 ? ` − 영리법인 사전증여 증여세액공제 ${formatKRW(corpPriorCredit)}` : "") +
              (nonPayerNaturalGiftCredit > 0
                ? ` − 상속인·수유자 외 자 증여세액공제 ${formatKRW(nonPayerNaturalGiftCredit)}`
                : "")
            }
            value={formatKRW(distributable)}
          />
          {rows.map((h) => {
            const p = perHeir[h.id];
            if (!p) return null;
            // 영리법인 유증분 ⑪ = 배부대상 × 간접배부(유증분) ÷ 분모 (inheritance-allocation-corporate.ts)
            const isBequestCorp = p.isTaxPayer === false;
            const legateeGiftTax = p.corporateLegateeGiftTaxShare ?? 0;
            return (
              <div key={h.id}>
                <DetailRow
                  label={`${labelOf(h.id, heirs)} ⑪ 산출세액 배부${isBequestCorp ? ` (영리법인 유증분${legateeGiftTax > 0 ? "·사전증여분" : ` — ${corporateExemptionArticleLabel(result.appliedLawDate)} 면제세액`})` : ""}`}
                  value={formatKRW(p.computedTaxShare)}
                />
                {p.unratedTaxShare !== undefined && a?.unratedTax && (
                  <DetailRow
                    label={
                      <>
                        = {p.computedTaxShare > p.unratedTaxShare ? `비율 배부 ${formatKRW(p.computedTaxShare - p.unratedTaxShare)} + ` : ""}
                        받은 재산 비율 배부 {formatKRW(p.unratedTaxShare)} (= 남는 산출세액 {formatKRW(a.unratedTax.total)} ×{" "}
                        <Frac top={formatKRW(p.unratedTaxWeight ?? 0)} bottom={formatKRW(a.unratedTax.weightTotal)} />
                        {" "}— 확인 필요)
                      </>
                    }
                    value=""
                    indent
                    muted
                  />
                )}
                {p.unratedTaxShare === undefined && (
                <DetailRow
                  label={
                    <>
                      = {formatKRW(distributable)} ×{" "}
                      <Frac
                        top={formatKRW(isBequestCorp ? corporateTaxBaseInAllocation(p) : p.taxBaseShare)}
                        bottom={formatKRW(denom)}
                      />
                      <> · *5 부담비율 {p.burdenRatio?.toFixed(4) ?? "—"}</>
                    </>
                  }
                  value=""
                  indent
                  muted
                />
                )}
                {legateeGiftTax > 0 && (
                  <DetailRow
                    label={`= 유증분 ${formatKRW(p.corporateBequestExemption ?? 0)}(${corporateExemptionArticleLabel(result.appliedLawDate)} 면제세액) + 사전증여분 ${formatKRW(legateeGiftTax)}`}
                    value=""
                    indent
                    muted
                  />
                )}
              </div>
            );
          })}
        </DetailTable>
      </div>
    </div>
  );
}
