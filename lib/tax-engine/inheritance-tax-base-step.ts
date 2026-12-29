/**
 * STEP 7 — 과세표준 (상증법 §25). 본 계산과 가업상속공제 200% 판정(공제를 받지 않았을 경우)이 함께 쓴다.
 *   §25①2호 감정평가수수료 공제(시행령 §20의3) → §25② 과세최저한. 절사 규정 없음, 원 단위.
 */
import { calcAppraisalFeeDeduction } from "./deductions/appraisal-fee-deduction";
import { securedClaimAppraisalFeeNotice } from "./deductions/appraisal-fee-deduction";
import { computeSecuredClaim } from "./valuation/resolve-estate-item-value";
import { resolveValuationMethod } from "./property-valuation";
import { taxBaseMinimumAt } from "./tax-base-minimum";
import type { InheritanceTaxInput } from "./types/inheritance-gift.types";

export function computeInheritanceTaxBase(
  input: InheritanceTaxInput,
  taxableEstateValue: number,
  totalDeduction: number,
) {
  const appraisalFee = calcAppraisalFeeDeduction(input.appraisalFee, {
    hasAppraisalValuation: input.estateItems.some((i) => (i.valuationMethod ?? resolveValuationMethod(i)) === "appraisal"),
    taxType: "inheritance",
    baseDate: input.deathDate,
  });
  // 감정가액보다 담보채권액이 커 §66 평가액이 된 자산이 있는데 1호 수수료를 뺐으면 알린다(계산은 그대로)
  const securedOverAppraisal = input.estateItems.find(
    (i) =>
      (i.valuationMethod ?? resolveValuationMethod(i)) === "appraisal" &&
      computeSecuredClaim(i) > (i.appraisedValue ?? 0),
  );
  const realEstateFee = appraisalFee.breakdown.find((b) => b.lawRef.includes("1호"))?.amount ?? 0;
  if (securedOverAppraisal && realEstateFee > 0) {
    appraisalFee.warnings.push(securedClaimAppraisalFeeNotice(securedOverAppraisal.name, realEstateFee));
  }
  const rawTaxBase = Math.max(0, taxableEstateValue - totalDeduction - appraisalFee.total);
  // §25② 과세최저한 — 상속개시일 2004.1.1.부터 50만원·그 전 20만원(법률 제7010호 부칙 §2). 증여 §55②와 같은 헬퍼.
  const taxBaseMinimum = taxBaseMinimumAt(input.deathDate);
  return { appraisalFee, rawTaxBase, taxBaseMinimum, taxBase: rawTaxBase < taxBaseMinimum ? 0 : rawTaxBase };
}
