/**
 * 가업 사후관리 추징 결과 — `app/calc/family-business-postmgmt/page.tsx`에서 분리.
 * 유형·면제 문구는 선택지를 가진 page가 함수로 넘긴다.
 */
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { familyBusinessReportArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { useState } from "react";

import { expandToggleClass, expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { familyRecaptureZeroAmountNotice } from "@/lib/calc/postmgmt-original-return";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import {
  RecaptureRecalculationNotices,
  RecaptureRecalculationRows,
  ZeroLimitNotice,
} from "@/components/calc/inheritance/postmgmt/OriginalReturnFields";
import {
  buildAmendmentReturnData,
  familyBusinessAmendmentDeadline,
} from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { familyBusinessUnitLabel } from "@/lib/tax-engine/credits/family-business-postmgmt-input";
import type { FamilyBusinessViolationType } from "@/lib/tax-engine/credits/family-business-postmanagement";
import type {
  FamilyBusinessPostMgmtResult,
  JustifiableReasonCode,
} from "@/lib/tax-engine/types/inheritance-family-business-postmgmt.types";

export function FamilyBusinessResultSection({
  result,
  violationTypeLabel,
  exemptionText,
  deathDate,
  hasExcludedPeriods,
}: {
  /** 「5년에서 뺄 기간」을 넣었는가 — 넣었으면 다시 넣으라는 안내를 내지 않는다 */
  hasExcludedPeriods?: boolean;
  /** 상속개시일 — 신고·양도세 공제 항 번호를 가른다 */
  deathDate?: string;
  result: FamilyBusinessPostMgmtResult;
  violationTypeLabel: (type: FamilyBusinessViolationType) => string;
  exemptionText: (code: JustifiableReasonCode | undefined, periodEnd?: string) => string;
}) {
  const [amendOpen, setAmendOpen] = useState(false);
  /**
   * 🔴 IG-013: 기한은 **사건마다** 진행된다(§18의2⑨ — 「해당하는 날이 속하는 달의 말일부터 6개월」).
   * 종전엔 `violations[0].date`를 썼는데 `violations`는 입력 순서일 뿐 날짜순이 아니어서,
   * 나중에 입력한 더 이른 사건의 기한이 화면에서 사라졌다. 면제된 사건은 §5항 부과 자체가
   * 없으므로 ⑨의 신고·납부 의무도 없다 ⇒ **추징 대상(비면제) 위반만** 기한 산정에 넣는다.
   */
  const recaptureDates = result.perViolationDetail
    .filter((d) => !d.exempted && d.event.date)
    .map((d) => d.event.date)
    .sort();
  const earliestRecaptureDate = recaptureDates[0];
  const reportArticle = familyBusinessReportArticle(deathDate, earliestRecaptureDate);
  const cgtArticle = inheritanceDeductionArticles(deathDate).familyCgtCredit;
  const isCurrentLaw = cgtArticle.startsWith("상증법");
  const reportLabel = reportArticle ? shortArticle(reportArticle) : "당시 조문 없음·확인 필요";
  const distinctRecaptureDates = Array.from(new Set(recaptureDates));
  /** ②에 「고용 미달」 위반이 추징 대상으로 들어와 있는가 (③ 판정과의 모순 검출용). */
  const hasEmploymentDropRecapture = result.perViolationDetail.some(
    (d) => !d.exempted && d.event.type === "employment_drop",
  );
  const amendment = earliestRecaptureDate ? buildAmendmentReturnData(result, earliestRecaptureDate) : null;
  /** 가업이 둘 이상이면 기업별 누계 */
  const disposals: Array<NonNullable<FamilyBusinessPostMgmtResult["disposalSummary"]> & { key?: number }> =
    result.disposalByBusiness ?? (result.disposalSummary ? [result.disposalSummary] : []);
  /** ⑧2호 추징이 섞이면 근거 조문이 ⑧·영 §15⑳까지다 */
  const hasFraudRecapture = result.perViolationDetail.some((d) => !d.exempted && d.event.type === "fraud_conviction");

  return (
    <section className="rounded-xl border-2 border-primary bg-primary/5 p-5 space-y-4" data-testid="fb-postmgmt-result">
      <h2 className="text-sm font-semibold">사후관리 추징 결과</h2>
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">순 추징세액 (양도세 환원 공제 후)</p>
        <p className="text-3xl font-bold tracking-tight" data-testid="fb-postmgmt-net">{formatKRW(result.netRecapture)}</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm pt-1">
          <div>
            <p className="text-xs text-muted-foreground">추징세액 합계{result.noDeductionBenefit ? "" : " (재계산 증가분)"}</p>
            <p className="font-semibold font-mono tabular-nums">{formatKRW(result.totalRecapture)}</p>
            {!result.noDeductionBenefit && (
              <p className="text-micro text-muted-foreground">과세가액 산입액 {formatKRW(result.totalAddback)} 재계산 (§18의2⑤{hasFraudRecapture && "·⑧"})</p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">이자상당액 (§15⑯){hasFraudRecapture && " · §15⑳"}</p>
            <p className="font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400">+ {formatKRW(result.totalInterest)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">양도세 환원 ({isCurrentLaw ? "§⑩" : shortArticle(cgtArticle)})</p>
            <p className="font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">− {formatKRW(result.cgtCreditApplied)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">납부세액 (추징+이자)</p>
            <p className="font-semibold font-mono tabular-nums">{formatKRW(result.netRecapture + result.totalInterest)}</p>
          </div>
        </div>
      </div>

      {result.noDeductionBenefit && <ZeroLimitNotice />}
      {result.totalRecapture === 0 && result.perViolationDetail.some((d) => !d.exempted) && (
        <ToneCard tone="amber">
          <p className="text-xs" data-testid="fb-postmgmt-zero-amount-filing">{familyRecaptureZeroAmountNotice(deathDate, earliestRecaptureDate)}</p>
        </ToneCard>
      )}

      {!result.managementPeriod &&
        !hasExcludedPeriods &&
        result.perViolationDetail.some((d) => d.exemptionReason === "outside_five_year_period") && (
          <p className="text-xs text-muted-foreground" data-testid="fb-postmgmt-excluded-period-hint">
            정당한 사유로 가업에 종사하지 못한 기간이 있었다면 「5년에서 뺄 기간」에 넣어 다시 계산하세요.
          </p>
        )}

      {result.confirmationNeeded && (
        <div data-testid="fb-postmgmt-confirm-needed">
          <ToneCard tone="amber">
            <ul className="space-y-1 text-xs">
              {result.confirmationNeeded.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </ToneCard>
        </div>
      )}

      {disposals.length > 0 && (
        <div className="border-t border-border pt-3 space-y-1 text-xs" data-testid="fb-postmgmt-disposal-summary">
          {disposals.map((disposal) => (
            <p key={disposal.key ?? 0}>
              {disposal.key !== undefined && `${familyBusinessUnitLabel(disposal.key)} `}
              처분 누계 {(safeMultiplyThenDivide(disposal.counted, 10_000, disposal.total) / 100).toFixed(2)}% ={" "}
              <Frac top={`${formatKRW(disposal.counted)}원`} bottom={`${formatKRW(disposal.total)}원`} />
              {disposal.priorAssessed > 0 && ` (종전 부과분 ${formatKRW(disposal.priorAssessed)}원 포함)`}
            </p>
          ))}
        </div>
      )}

      {(result.recalculation || result.priorAssessedAddback !== undefined) && (
        <div className="border-t border-border pt-3 space-y-2">
          {result.priorAssessedAddback !== undefined && (
            <p className="flex justify-between gap-2 text-caption">
              <span className="text-muted-foreground">종전 부과분 산입액</span>
              <span className="font-mono tabular-nums">{formatKRW(result.priorAssessedAddback)}</span>
            </p>
          )}
          {result.recalculation && (
            <>
              <RecaptureRecalculationRows recalculation={result.recalculation} />
              <RecaptureRecalculationNotices recalculation={result.recalculation} />
            </>
          )}
        </div>
      )}

      {/* 위반별 표 */}
      <div className="border-t border-border pt-3">
        <p className="text-xs font-semibold mb-2">위반별 상세</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-caption [&_th+th]:pl-2 [&_td+td]:pl-2">
            <thead>
              <tr className="text-muted-foreground text-left">
                <th className="py-1">위반일</th>
                <th>유형</th>
                <th className="whitespace-nowrap text-right">추징</th>
                <th className="whitespace-nowrap text-right">이자</th>
                <th>신고·납부 기한 ({isCurrentLaw ? "§⑨" : reportLabel})</th>
                <th>면제</th>
              </tr>
            </thead>
            <tbody>
              {result.perViolationDetail.map((d, i) => (
                <tr key={i} className="border-t border-border/50">
                  <td className="whitespace-nowrap py-1">{d.event.date}</td>
                  <td>
                    {violationTypeLabel(d.event.type)}
                    {d.event.businessKey !== undefined && <span className="block">{familyBusinessUnitLabel(d.event.businessKey)}</span>}
                  </td>
                  <td className="text-right font-mono tabular-nums">{formatKRW(d.recapture)}</td>
                  <td className="text-right font-mono tabular-nums">{formatKRW(d.interest)}</td>
                  <td className="font-mono tabular-nums" data-testid={`fb-postmgmt-deadline-${i}`}>
                    {d.exempted || result.noDeductionBenefit || !d.event.date ? "—" : familyBusinessAmendmentDeadline(d.event.date)}
                  </td>
                  <td className="break-keep">
                    {d.exempted
                      ? exemptionText(d.exemptionReason, result.managementPeriod?.end)
                      : result.noDeductionBenefit
                        ? "추징 없음 (공제받은 금액 없음)"
                        : d.note
                          ? ""
                          : "—"}
                    {d.note && <span className="block">{d.note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 정규직 4호 AND 판정 */}
      {result.employmentResult && (
        <div className="border-t border-border pt-3 text-xs space-y-1">
          <p className="font-semibold">정규직·총급여 §⑤4호 판정 (각 목 모두 미달 = 위반)</p>
          <p>정규직 5년 평균 {result.employmentResult.fiveYearAvg} / 기준 {Number(result.employmentResult.threshold.toFixed(4))} → {result.employmentResult.employmentDrop ? "미달" : "유지"}</p>
          <p>총급여 → {result.employmentResult.salaryDrop ? "미달" : "유지"}</p>
          <p className={result.employmentResult.bothViolated ? "font-bold text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"}>
            4호 위반: {result.employmentResult.bothViolated ? "예 (가 AND 나)" : "아니오"}
          </p>
          {/* 🔴 IG-012: ③ 판정과 ② 선택이 어긋날 수 있다. 엔진의 위반 루프는 employmentResult를
              보지 않으므로, ②에서 「고용 미달」을 고르면 판정이 「아니오」여도 공제액 전액이
              추징된다. 한 화면이 반대되는 두 결론을 내지 않도록 그 사실을 명시한다. */}
          {!result.employmentResult.bothViolated && hasEmploymentDropRecapture && !result.noDeductionBenefit && (
            <p className="rounded-md border border-amber-300 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-800 p-2 text-amber-800 dark:text-amber-300" data-testid="fb-postmgmt-employment-conflict">
              ⚠️ ③ 판정은 <strong>4호 위반 아님</strong>인데 ②에 「고용 미달」 위반 사건이 입력되어 있습니다.
              추징세액은 ②의 입력만으로 산정되므로(③ 판정은 계산에 반영되지 않습니다), 위 추징액은
              4호 위반을 전제로 한 금액입니다. 둘 중 어느 쪽이 사실인지 확인하세요.
            </p>
          )}
        </div>
      )}

      {/* 수정신고 + 6개월 배너 */}
      {amendment && result.totalRecapture > 0 && (
        <div className="border-t border-border pt-3 space-y-2">
          <div
            className="rounded-md border border-amber-300 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300"
            data-testid="fb-postmgmt-deadline-banner"
          >
            ⏰ <strong>신고·납부 기한 ({reportLabel})</strong>: {amendment.amendmentDeadline}까지 (사유발생 월말 + 6개월)
            {distinctRecaptureDates.length > 1 && (
              <span className="mt-1 block font-normal" data-testid="fb-postmgmt-multi-deadline">
                추징 대상 위반이 {distinctRecaptureDates.length}건이고 발생일이 서로 달라, 기한도 사건마다 따로 진행됩니다.
                위 날짜는 그중 <strong>가장 이른</strong> 기한이며 건별 기한은 「위반별 상세」 표에 있습니다.
              </span>
            )}
          </div>
          <div>
            <button
              type="button"
              aria-expanded={amendOpen}
              onClick={() => setAmendOpen((v) => !v)}
              className="flex items-center gap-2 text-xs font-semibold"
            >
              <span>상속세 수정신고 데이터 (별지 제9호서식)</span>
              <span className={expandToggleClass("slate")} aria-hidden>{expandToggleLabel(amendOpen)}</span>
            </button>
            <ul className={`${amendOpen ? "" : "hidden print:block "}mt-2 space-y-1 text-caption`}>
              <li className="flex justify-between"><span className="text-muted-foreground">추가 결정세액</span><span className="font-mono tabular-nums">{formatKRW(amendment.additionalDeterminedTax)}</span></li>
              <li className="flex justify-between">{/* 🔴 G-41: 「가산세」가 아니다 — 상증법 §18의2⑤ 후단은 「이자상당액을 그 부과하는
                  상속세에 **가산**한다」이고, 별지9호(2026.3.20. 개정)에서도 ㉖(이자상당액)과 ㊴(신고불성실가산세)는
                  다른 칸이다. 국세기본법 §47의3① 괄호도 이자상당가산액을 가산세 base 에서 제외한다. */}
              <span className="text-muted-foreground">이자상당액 (별지9호 ㉖)</span><span className="font-mono tabular-nums">{formatKRW(amendment.interestPenalty)}</span></li>
              <li className="flex justify-between"><span className="text-muted-foreground">양도세 환원 공제(기납부)</span><span className="font-mono tabular-nums">{formatKRW(amendment.cgtCreditReceived)}</span></li>
              <li className="flex justify-between font-semibold"><span>최종 납부세액</span><span className="font-mono tabular-nums">{formatKRW(amendment.netPayable)}</span></li>
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
