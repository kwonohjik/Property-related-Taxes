"use client";

/**
 * PriorYearBreakdown — 「⑤ 세부담 상한 초과세액」 나. 직전연도 총세액상당액 전체 분해 (자동모드 전용).
 *
 * HousingPayableTaxCalcCard.tsx에서 분리(800줄 정책 — 776줄 → 기능 추가 여유 확보). 동작 변경 없는 이동.
 * 단일 진실: 전 값 previousYearEquivalent echo 직접 사용(UI 재계산 금지).
 */

import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import { getHousingStandardRateBracket } from "@/lib/tax-engine/property-tax";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import { DeductionRatio, hasDeductionRatio } from "@/components/calc/results/comprehensive-result/HousingDeduction2027";
import { isAmountCapped } from "@/components/calc/results/comprehensive-result/OneHouseCredit2027";
import { won, eok, pct, StepLine, Bullet } from "./payable-calc-helpers";

// ⑤-나 직전연도 상당액 전체 분해 (자동모드 전용)
export function PriorYearBreakdown({
  pye,
}: {
  pye: NonNullable<ComprehensiveTaxResult["previousYearEquivalent"]>;
}) {
  const dt = pye.detail;
  const pFmr = dt.propertyFairMarketRatio ?? 0;
  const pPtBase = dt.propertyTaxBaseAmount ?? 0;
  const pBracket = getHousingStandardRateBracket(pPtBase);
  // 직전연도 재산세상당액(①) 주택별 산출 내역 — 주택별 감면율·세율구간 상이 표시(echo)
  const priorBreakdown = dt.propertyTaxBreakdown ?? [];
  const priorMultiHouse = priorBreakdown.length > 1;
  // ②ⓐⓑ 라벨용 — 감면후 공시 합(과표·총표준세율재산세 기준). 미입력 시 원공시 fallback(감면 없음)
  const priorEffAv = dt.effectiveAssessedValue ?? dt.assessedValue;
  // ⓒ 세액공제는 1세대1주택 세액공제 적용(공제율 > 0) 시에만 — 3주택 등은 ② = ⓐ − ⓑ
  const priorHasCredit = dt.oneHouseDeductionRate > 0;
  // 직전연도 2027 이후 — 납세의무 기준·거주별 공제·세액공제 금액 한도 echo (그 전에는 없음)
  const d27 = dt.housingDeduction2027;
  const below = d27?.exceedsThreshold === false;
  const credit = dt.oneHouseDeduction;
  const capped = credit !== undefined && isAmountCapped(credit);

  return (
    <>
      {/* 나의 ① 직전연도 재산세상당액 */}
      <StepLine
        badge="①"
        badgeShape="circle"
        label="직전연도 재산세상당액"
        amount={pye.propertyTaxEquiv}
        indent={2}
        testId="payable-step5-na-1"
      />
      {priorBreakdown.length > 0 ? (
        <>
          {priorBreakdown.map((h, i) => {
            // 엔진 echo(appliedRate·progressiveDeduction) 우선 — 특례세율 구간은 화면이 재계산하지 않는다.
            //   echo 없는 이력 저장분은 종전대로 표준세율 구간을 조회한다.
            const special = h.oneHouseSpecialApplied === true;
            const b =
              h.appliedRate != null && h.progressiveDeduction != null
                ? { rate: h.appliedRate, deduction: h.progressiveDeduction }
                : getHousingStandardRateBracket(h.taxBase);
            const hasFactor = h.reductionRate > 0 || h.ownershipRatio < 1;
            return (
              <Bullet indent={3} key={i}>
                {priorMultiHouse ? `주택 ${i + 1} : ` : ""}
                {eok(h.assessedValue)} × {pct(pFmr)} = {eok(h.taxBase)}, {special ? "특례세율 " : ""}
                {pct(b.rate)} − {won(b.deduction)} = {won(h.standardTax)}
                {special && ` (1세대 1주택 특례세율 재산세액 — ${PROPERTY.ONE_HOUSE_SPECIAL})`}
                {hasFactor && (
                  <>
                    {h.reductionRate > 0 && ` × (1 − ${pct(h.reductionRate)})`}
                    {h.ownershipRatio < 1 && ` × ${pct(h.ownershipRatio)}(지분)`}
                    {" = "}
                    {won(h.reducedTax)}
                  </>
                )}
              </Bullet>
            );
          })}
          {priorMultiHouse && (
            <Bullet indent={3}>합계 : {won(pye.propertyTaxEquiv)}</Bullet>
          )}
        </>
      ) : (
        <>
          <Bullet indent={3}>
            재산세 과세표준 : {eok(dt.assessedValue)} × {pct(pFmr)}(재산세 공정시장가액비율) = {eok(pPtBase)}
          </Bullet>
          <Bullet indent={3}>
            표준세율 재산세액 : {eok(pPtBase)} × {pct(pBracket.rate)} − {won(pBracket.deduction)} ={" "}
            {won(pye.propertyTaxEquiv)}
          </Bullet>
        </>
      )}

      {/* 나의 ② 직전연도 종합부동산세상당액 */}
      <StepLine
        badge="②"
        badgeShape="circle"
        label="직전연도 종합부동산세상당액"
        formula={priorHasCredit ? "(ⓐ − ⓑ − ⓒ)" : "(ⓐ − ⓑ)"}
        amount={pye.comprehensiveTaxEquiv}
        indent={2}
        testId="payable-step5-na-2"
      />
      <Bullet indent={3}>
        {won(pye.comprehensiveTaxEquiv)}(= {won(dt.calculatedTax)} − {won(dt.creditAmount)}
        {priorHasCredit ? <> − {won(dt.oneHouseDeductionAmount)}</> : null})
      </Bullet>

      {/* ⓐ 재산세공제전 종합부동산세액 */}
      <StepLine
        badge="ⓐ"
        badgeShape="circle"
        label="재산세공제전 종합부동산세액"
        amount={dt.calculatedTax}
        indent={3}
      />
      {below && (
        <Bullet indent={4} testId="payable-prior-below-threshold">
          공시가격 합산액 {won(d27.thresholdValue)}이 납세의무 기준 {won(d27.threshold ?? 0)} 이하 — 직전연도 종합부동산세
          납세의무 없음(§7①)
        </Bullet>
      )}
      {!below && hasDeductionRatio(d27) && (
        <Bullet indent={4}>
          기본공제 : <DeductionRatio detail={d27} /> = {won(dt.basicDeduction)}
        </Bullet>
      )}
      {!below && <Bullet indent={4}>
        종합부동산세 과세표준 : ({eok(priorEffAv)} − {eok(dt.basicDeduction)}) ×{" "}
        {pct(dt.fairMarketRatio)}(공정시장가액비율) = {eok(dt.taxBase)}
      </Bullet>}
      <Bullet indent={4}>
        종합부동산세액 : {eok(dt.taxBase)} × {pct(dt.appliedRate)}
        {(dt.progressiveDeduction ?? 0) > 0
          ? ` − ${won(dt.progressiveDeduction ?? 0)}(누진공제액)`
          : ""}{" "}
        = {won(dt.calculatedTax)}
      </Bullet>

      {/* ⓑ 공제할 재산세액 */}
      <StepLine
        badge="ⓑ"
        badgeShape="circle"
        label="공제할 재산세액"
        amount={dt.creditAmount}
        indent={3}
      />
      <Bullet indent={4}>직전연도 재산세상당액 : {won(pye.propertyTaxEquiv)}</Bullet>
      <Bullet indent={4}>
        종합부동산세 과세표준에 대한 표준세율재산세액 : {eok(dt.taxBase)} × {pct(pFmr)} ×{" "}
        {pct(pBracket.rate)} = {won(dt.stdTaxNumerator)}
      </Bullet>
      <Bullet indent={4}>
        총표준세율재산세액 : {eok(priorEffAv)} × {pct(pFmr)} × {pct(pBracket.rate)} −{" "}
        {won(pBracket.deduction)} = {won(dt.stdTaxDenominator)}
      </Bullet>
      <Bullet indent={4}>
        공제할 재산세액 : {won(pye.propertyTaxEquiv)} × ({won(dt.stdTaxNumerator)} /{" "}
        {won(dt.stdTaxDenominator)}) = {won(dt.creditAmount)}
      </Bullet>

      {/* ⓒ 세액공제액 — 1세대1주택 세액공제 적용(공제율 > 0) 시에만. 3주택 등은 ② = ⓐ − ⓑ */}
      {priorHasCredit && (
        <>
          <StepLine
            badge="ⓒ"
            badgeShape="circle"
            label="세액공제액"
            formula={`[(ⓐ − ⓑ) × ${pct(dt.oneHouseDeductionRate)}${capped ? ` · 한도 ${won(credit?.amountCap ?? 0)}` : ""}]`}
            amount={dt.oneHouseDeductionAmount}
            indent={3}
          />
          <Bullet indent={4}>
            {won(credit?.amountBeforeCap ?? dt.oneHouseDeductionAmount)}[= ({won(dt.calculatedTax)} − {won(dt.creditAmount)}) ×{" "}
            {pct(dt.oneHouseDeductionRate)}]
          </Bullet>
          {capped && (
            <Bullet indent={4} testId="payable-prior-credit-cap">
              공제액 한도 (§9⑤ 단서) : {won(credit?.amountBeforeCap ?? 0)} → {won(dt.oneHouseDeductionAmount)}
            </Bullet>
          )}
        </>
      )}
    </>
  );
}
