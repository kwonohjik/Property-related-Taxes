/**
 * 상속세·증여세 신고세액공제 산출근거 — 과소신고(신고분에만 적용, 상증령 §65의2).
 * 엔진 echo(creditDetail.filingCreditReported)만 그린다. 전부 신고한 경우의 산식은 TaxCreditBreakdownCard buildSection69Formula.
 */
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { ratePercent } from "@/lib/tax-engine/tax-utils";
import { FILING_CREDIT_RULING } from "@/lib/tax-engine/legal-codes";
import { INH } from "@/lib/tax-engine/legal-codes";
import type { TaxCreditResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FilingCreditReportedDetail } from "@/lib/tax-engine/types/inheritance-tax-credit.types";

const Amt = ({ val }: { val: number }) => <span className="font-mono tabular-nums">{formatKRW(val)}</span>;

export function FilingCreditReportedFormula({
  credit,
  detail,
  isInheritance = true,
  farmlandReduction = 0,
  corporateExemption = 0,
}: {
  credit: TaxCreditResult;
  detail: FilingCreditReportedDetail;
  isInheritance?: boolean;
  /** 증여세 — 조특법 §71 농지 감면세액 */
  farmlandReduction?: number;
  /** 상속세 — 결정세액에서 뺀 영리법인 공제·면제 전체 */
  corporateExemption?: number;
}) {
  const pct = ratePercent(credit.filingCreditRate ?? 0.03);
  const uncapped = detail.uncappedBase ?? detail.base;
  // 증여세 할증 — 앞 증여 할증을 빼기 전 금액에 비율을 곱했으므로 결정 할증이 든 합계 대신 그 금액을 보인다
  const wholeTax = detail.wholeComputedTax ?? credit.totalComputedTaxWithSurcharge ?? 0;
  const giftMinus: [string, number][] = [
    ["신고서에 합산한 앞 증여의 할증과세액", detail.priorSurchargeCredit ?? 0],
    ["신고서에 합산한 앞 증여의 기납부세액공제", detail.giftTaxCredit],
    ["외국납부세액공제", credit.foreignTaxCredit],
    ["초과배당 소득세 상당액", credit.excessDividendIncomeTaxCredit ?? 0],
    ["농지 감면세액", farmlandReduction],
  ];
  const inheritanceMinus: [string, number][] = [
    ["신고한 증여의 증여세액공제", detail.giftTaxCredit],
    ["영리법인 공제·면제", detail.corporateExemption],
    [`문화유산 등 징수유예(${INH.CULTURAL_HERITAGE_DEFERRAL})`, credit.filingCreditCulturalDeferral ?? 0],
    ["외국납부세액공제", credit.foreignTaxCredit],
    ["단기재상속세액공제", credit.shortTermReinheritCredit],
    ["신고한 증여의 조특 특례공제", detail.specialTreatmentCredit],
  ];
  const minus = isInheritance ? inheritanceMinus : giftMinus;
  const shown = minus.filter(([, v]) => v > 0);
  const belowZero = detail.reportedComputedTax < minus.reduce((sum, [, v]) => sum + v, 0);
  // 증여세액공제가 있는데 신고분에서 덜 뺐다 — 빠뜨린 증여가 있다
  const giftOmitted =
    (isInheritance && corporateExemption > detail.corporateExemption) ||
    credit.giftTaxCredit > detail.giftTaxCredit || credit.specialTreatmentCredit > detail.specialTreatmentCredit;

  return (
    <div data-testid="filing-credit-reported-formula" className="space-y-1">
      <div>신고세액공제 = 신고한 과세표준에 대한 세액 × {pct}%</div>
      <div className="flex flex-wrap items-baseline gap-x-1">
        = <Amt val={detail.base} /> × {pct}% ={" "}
        <span className="font-semibold">
          <Amt val={credit.filingCredit} />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-1 text-gray-600 dark:text-gray-400">
        신고한 과세표준에 대한 산출세액 = 결정된 산출세액(세대생략 할증 포함{detail.wholeComputedTax !== undefined && " — 앞 증여 할증을 빼기 전"}) ×{" "}
        <Frac top="신고한 과세표준" bottom="결정된 과세표준" />
      </div>
      <div className="flex flex-wrap items-center gap-x-1 text-gray-600 dark:text-gray-400">
        = <Amt val={wholeTax} /> ×{" "}
        <Frac
          top={detail.reportedTaxBase.toLocaleString("ko-KR")}
          bottom={detail.taxBase.toLocaleString("ko-KR")}
        />{" "}
        = <Amt val={detail.reportedComputedTax} />
      </div>
      {shown.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400">
          신고한 과세표준에 대한 세액 = <Amt val={detail.reportedComputedTax} />
          {shown.map(([label, v]) => (
            <span key={label}>
              {" "}
              − {label} <Amt val={v} />
            </span>
          ))}{" "}
          = <Amt val={uncapped} />
        </div>
      )}
      {belowZero && (
        <div className="text-micro text-gray-600 dark:text-gray-400">※ 뺄 금액이 더 커서 0원으로 봅니다.</div>
      )}
      {detail.uncappedBase !== undefined && (
        <div className="text-micro text-gray-600 dark:text-gray-400">
          ※ 결정된 세액 전체의 신고세액공제 기준 <Amt val={detail.base} />보다 커서 그 금액으로 줄였습니다(확인 필요).
        </div>
      )}
      {giftOmitted && (
        <div className="text-micro text-gray-600 dark:text-gray-400">
          {isInheritance ? (
            <>※ 신고 때 빠뜨린 사전증여의 증여세액공제는 여기서 빼지 않습니다({FILING_CREDIT_RULING.OMITTED_GIFT}).</>
          ) : (
            <>※ 신고서에 합산하지 않은 앞 증여의 기납부세액공제와 할증과세액은 여기서 빼지 않습니다(확인 필요).</>
          )}
        </div>
      )}
      <div className="text-micro text-gray-600 dark:text-gray-400">
        {isInheritance
          ? "※ 원 미만은 반올림하고, 상속인별 금액은 합계가 같도록 나머지가 큰 상속인부터 1원씩 배분합니다."
          : "※ 원 미만은 버립니다."}
      </div>
    </div>
  );
}
