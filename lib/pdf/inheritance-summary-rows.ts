/**
 * 상속세 PDF 「계산 내역」 행 목록 — 결과 화면 「상속세 과세 요약」 카드
 * (`components/calc/results/InheritanceTaxResultView.tsx`)와 같은 행·같은 순서·같은 게이트.
 *
 * 종전 PDF는 상속재산가액 → 비과세 → 과세가액으로 건너뛰어 추정상속재산·장례비·채무·사전증여 행이
 * 없었다 — 행을 더해도 과세가액이 나오지 않았다(#3841 카드 수정의 PDF 짝).
 * 카드 행을 고치면 이 목록도 같이 고친다.
 */
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";
import { inheritanceForm9TotalPayable } from "@/lib/calc/filing-form-9-data";
import { inheritanceTaxBaseMinimumNote } from "@/lib/calc/filing-form-9-data";
import { LEGATEE_GIFT_EXCESS_LABEL } from "@/lib/calc/heir-allocation-summary";
import { corporateExemptionArticleLabel } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateShareholderPayersPhrase } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { netTaxAfterCulturalDeferral } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface InheritanceSummaryRow {
  label: string;
  amount: number;
  /** 표시 부호 — "+" 가산 · "-" 차감 · 없으면 금액 그대로 */
  sign?: "+" | "-";
  /** 카드 SummaryRow `sub`(들여쓴 보조 행) */
  sub?: boolean;
  /** 카드 SummaryRow `highlight`(소계·결과 행) */
  highlight?: boolean;
}

export function buildInheritanceSummaryRows(result: InheritanceTaxResult): InheritanceSummaryRow[] {
  const rows: InheritanceSummaryRow[] = [];
  const push = (row: InheritanceSummaryRow) => rows.push(row);

  push({ label: "상속재산 평가액", amount: result.grossEstateValue });
  const presumed = result.presumedInheritanceDetail?.total ?? 0;
  if (presumed > 0) push({ label: "추정상속재산 합산", amount: presumed, sign: "+", sub: true });
  if (result.exemptAmount > 0) {
    const ni = result.exemptionDetail?.notIncludedTotal ?? 0;
    const nt = result.exemptionDetail?.nonTaxableTotal ?? 0;
    if (ni > 0) {
      if (nt > 0) push({ label: "비과세 차감", amount: nt, sign: "-", sub: true });
      push({ label: "과세가액 불산입 차감", amount: ni, sign: "-", sub: true });
    } else {
      push({ label: "비과세 차감", amount: result.exemptAmount, sign: "-", sub: true });
    }
  }
  if (result.deductedBeforeAggregation > 0) {
    push({ label: "장례비·채무 차감", amount: result.deductedBeforeAggregation, sign: "-", sub: true });
  }
  const debtExcess = result.debtExcessDisregarded ?? 0;
  if (debtExcess > 0) {
    push({ label: "장례비·채무 중 상속재산가액을 넘는 금액 (없는 것으로 봄)", amount: debtExcess, sign: "+", sub: true });
  }
  if (result.priorGiftAggregated > 0) {
    push({ label: "사전증여재산 합산", amount: result.priorGiftAggregated, sign: "+", sub: true });
  }
  push({ label: "상속세 과세가액", amount: result.taxableEstateValue, highlight: true });
  push({ label: "상속공제 합계", amount: result.totalDeduction, sign: "-", sub: true });
  const appraisalFee = result.appraisalFeeDeduction ?? 0;
  if (appraisalFee > 0) push({ label: "감정평가수수료 공제", amount: appraisalFee, sign: "-", sub: true });
  const minimumNote = inheritanceTaxBaseMinimumNote(result);
  push({ label: minimumNote ? `과세표준 (${minimumNote})` : "과세표준", amount: result.taxBase, highlight: true });
  push({ label: "산출세액 (누진세율)", amount: result.computedTax });
  if (result.generationSkipSurcharge > 0) {
    push({ label: "세대생략 할증 (30% / 40%)", amount: result.generationSkipSurcharge, sign: "+" });
  }
  const corpPriorCredit = result.corporateExemption?.priorGiftCreditAmount ?? 0;
  const legateeGiftExcess = result.corporateExemption?.legateeGiftExcess ?? 0;
  const corpBequestExempt = (result.corporateExemption?.amount ?? 0) - corpPriorCredit - legateeGiftExcess;
  if (corpPriorCredit > 0) {
    push({ label: "영리법인 사전증여 증여세액공제 (§28)", amount: corpPriorCredit, sign: "-" });
  }
  if (corpBequestExempt > 0) {
    push({
      label: `영리법인 면제 (${corporateExemptionArticleLabel(result.appliedLawDate)})`,
      amount: corpBequestExempt,
      sign: "-",
    });
  }
  if (legateeGiftExcess > 0) push({ label: LEGATEE_GIFT_EXCESS_LABEL, amount: legateeGiftExcess, sign: "-" });
  if (result.totalTaxCredit > 0) push({ label: "세액공제", amount: result.totalTaxCredit, sign: "-" });
  push({ label: "결정세액", amount: result.finalTax, highlight: true });
  const exemptedPayable = bequestCorporateExemptedPayable(result);
  if (exemptedPayable > 0) {
    push({
      label: `면제분 납부세액 — 영리법인 주주인 ${corporateShareholderPayersPhrase(result.appliedLawDate)} 별도 납부 (별지9호 ㊱)`,
      amount: exemptedPayable,
      sub: true,
    });
  }
  const deferred = result.culturalHeritageDeferredTax ?? 0;
  if (deferred > 0) {
    push({ label: "문화유산 등 징수유예 (§74)", amount: deferred, sign: "-", sub: true });
    push({
      label: "납부할세액 (징수유예 차감)",
      amount: netTaxAfterCulturalDeferral(result.finalTax, result.culturalHeritageDeferredTax),
      highlight: true,
    });
  }
  const underreport = result.underreportPenalty ?? 0;
  const latePayment = result.latePaymentPenalty ?? 0;
  if (underreport > 0) {
    const detail = result.filingPenaltyDetail;
    const era = detail?.eraBasis;
    if (detail && era) {
      push({ label: `가산세 기준 금액 = ${era.formula}`, amount: detail.penaltyBase, sub: true });
    }
    push({
      label: `신고불성실가산세 (${era?.ruleRef ?? "국세기본법 §47의2·§47의3"})`,
      amount: underreport,
      sign: "+",
      sub: true,
    });
  }
  if (latePayment > 0) {
    push({ label: "납부지연가산세 (국세기본법 §47의4)", amount: latePayment, sign: "+", sub: true });
  }
  // ㊱ 면제분 납부세액만 있어도(가산세 0) ㊶ ≠ 결정세액이라 행을 그린다 — 화면 과세 요약과 같은 게이트(RO2612 S4-misc)
  if (exemptedPayable > 0 || underreport > 0 || latePayment > 0) {
    // 화면 과세 요약·별지9호 ㊶과 같은 값·같은 라벨 (RO2612 view-inheritance-01)
    push({
      label:
        "총 납부세액 (결정세액" +
        (deferred > 0 ? " − 징수유예" : "") +
        (exemptedPayable > 0 ? " + 면제분 납부세액" : "") +
        (underreport > 0 || latePayment > 0 ? " + 가산세" : "") +
        (deferred > 0 || exemptedPayable > 0 ? " · 별지9호 ㊶" : "") +
        ")",
      amount: inheritanceForm9TotalPayable(result),
      highlight: true,
    });
  }
  return rows;
}
