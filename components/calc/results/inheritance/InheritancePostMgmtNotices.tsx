"use client";

/**
 * InheritancePostMgmtNotices — 배우자상속재산분할기한 안내(§19②)와 사후관리 안내 3종(영농 §18의3④ ·
 * 공익법인 출연 §48②1호 · 가업 §18의2⑤)·추징 시뮬레이터 진입 링크. 화면 전용(print:hidden).
 * InheritanceTaxResultView에서 분리(800줄 정책).
 */

import { recaptureInterestApplies } from "@/lib/tax-engine/data/recapture-interest-era";
import { NO_RECAPTURE_INTEREST_NOTE } from "@/lib/tax-engine/data/recapture-interest-era";
import { farmingPostMgmtDecree } from "@/lib/tax-engine/data/farming-decree-article";
import { SPOUSE_MIN } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import { INH } from "@/lib/tax-engine/legal-codes";
import { spouseDivisionNotice } from "@/lib/calc/inheritance-gift-filing-deadline";
import { extendedFilingDeadline } from "@/lib/calc/filing-deadline";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { originalReturnQuery } from "@/lib/calc/postmgmt-original-return";
import { familyBusinessUnitsQuery } from "@/lib/calc/family-business-postmgmt-units";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";

/** 추징 율·이자 시행령 번호 — 상속개시일 시행본 */
function farmingRecaptureDecreeLabel(deathDate: string | undefined): string {
  const { rate, interest } = farmingPostMgmtDecree(deathDate);
  if (rate === "§16⑦") return "§16⑦⑧";
  return interest ? `${rate}·${interest.replace("상증령 ", "")}` : rate;
}

export function InheritancePostMgmtNotices({
  result,
  deathDate,
  filingDeadline,
}: {
  result: InheritanceTaxResult;
  deathDate?: string;
  /** 상속세 신고기한 "YYYY-MM-DD" (§67 — 비거주자·외국 주소 상속인 9개월 반영값) */
  filingDeadline?: string;
}) {
  // §19② 배우자상속재산분할기한 — 5억원(§19④ 최소 공제)은 분할과 무관하므로 그 초과분이 있을 때만 안내
  const spouseDeduction = result.deductionDetail.spouseDeduction;
  const spouseDivision = spouseDeduction > SPOUSE_MIN ? spouseDivisionNotice(filingDeadline) : undefined;
  // 가업·영농 추징 계산기에 넘기는 당초 신고 내용 — 산입 후 §24 한도를 다시 계산하려면 과세표준 한 값으로는 부족하다
  const originalReturnParams = originalReturnQuery(result);
  // 기업별 공제분을 싣지 않은 저장 결과 — 가업이 둘 이상이었으면 다시 계산해야 위반 기업을 고를 수 있다
  const lacksBusinessSplit =
    !result.familyBusinessPostMgmtMeta?.businesses &&
    (result.deductionDetail.familyBusinessDetail?.multipleBusinessDetail?.lineItems.filter((l) => l.operatingYears >= 10)
      .length ?? 0) >= 2;
  return (
    <>
      {spouseDivision && (
        <ToneCard
          tone="amber"
          title={`배우자상속공제 분할기한 안내 (${INH.SPOUSE_DIVISION_DEADLINE})`}
          className="print:hidden"
        >
          <div data-testid="spouse-division-deadline-notice" className="text-sm space-y-1">
            <p>
              배우자상속재산분할기한{" "}
              <b className="font-mono tabular-nums">{spouseDivision.deadline}</b>
              (신고기한 말일 <span className="font-mono tabular-nums">{filingDeadline}</span> 다음날부터 9개월
              {spouseDivision.calendarDeadline &&
                ` · ${spouseDivision.calendarDeadline}이 토요일·공휴일이라 다음 날`}
              )까지
              배우자 몫으로 분할한 재산만 배우자가 실제 상속받은 금액으로 인정됩니다. 등기·등록·명의개서가
              필요한 재산은 그것까지 마쳐야 하고, 분할 사실은 같은 기한까지 관할세무서장에게 신고해야 합니다.
              {spouseDivision.holidayNote && ` ${spouseDivision.holidayNote}`}
            </p>
            {spouseDivision.laterDeadline && (
              <p data-testid="spouse-division-basis-notice">
                확인 필요 — 신고기한은 말일이 휴일이라 {spouseDivision.extendedFiling}까지입니다. 그날 다음날부터
                9개월을 세면 {spouseDivision.laterDeadline}입니다. 어느 날부터 세는지 직접 정한 해석은 확인하지
                못했습니다. {spouseDivision.deadline}까지 분할하고 신고하세요.
              </p>
            )}
            <p>
              기한까지 분할하지 않으면 배우자상속공제는 5억원만 적용됩니다(§19④). 소송·심판청구 등 부득이한
              사유로 분할하지 못할 때는 그 사유를 기한까지 신고하고, 기한(소송·심판청구는 그 종료일) 다음날부터
              6개월 안에 분할해 신고하면 기한까지 분할한 것으로 봅니다(§19③).
            </p>
          </div>
        </ToneCard>
      )}

      {/* 영농상속공제 사후관리 안내 */}
      {result.deductionDetail.farmingDeduction > 0 && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 dark:border-blue-800 p-3 space-y-2 print:hidden">
          <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">
            영농상속공제 사후관리 안내 ({shortArticle(inheritanceDeductionArticles(deathDate).farmingPostMgmt)} + {farmingRecaptureDecreeLabel(deathDate)})
          </p>
          <p className="text-caption text-blue-700 dark:text-blue-300">
            상속개시일부터 5년 이내에 영농 종사를 중단하면 공제받은 금액 전부를, 영농상속재산을 처분하면
            처분한 재산가액의 비율만큼을 과세가액에 산입해 상속세를 다시 계산하고 이자상당액이 가산됩니다.{deathDate && !recaptureInterestApplies(deathDate) && ` ${NO_RECAPTURE_INTEREST_NOTE}`} 2023.1.1. 이후 상속개시분은 2023.1.1. 이후의 조세포탈·회계부정 행위(상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내)로 형이 확정되어도 추징됩니다.
          </p>
          <a
            href={`/calc/inheritance-postmgmt?originalDeduction=${result.deductionDetail.farmingDeduction}${originalReturnParams}${deathDate ? `&deathDate=${deathDate}&filingDeadline=${filingDeadline ? extendedFilingDeadline(filingDeadline) : ""}` : ""}`}
            className="inline-block text-xs font-medium text-blue-700 dark:text-blue-300 underline hover:text-blue-900 dark:hover:text-blue-100"
          >
            → 사후관리 추징 시뮬레이터 진입
          </a>
        </div>
      )}

      {/* 공익법인 출연재산 사후관리 안내 (§48②1호 + 상증령 §40①1호) —
          출연이 실제로 인정된 경우에만 노출한다. 납세의무자가 **공익법인등 본인**이라
          상속인의 결정세액과는 무관하지만, 3년 사후관리 위반 시 공익법인이 증여세를 부담한다. */}
      {(() => {
        const pi = result.exemptionDetail?.itemResults.find(
          (r) => r.ruleId === "inh_public_interest" && r.exemptAmount > 0,
        );
        if (!pi) return null;
        return (
          <div className="rounded-md border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 dark:border-blue-800 p-3 space-y-2 print:hidden">
            <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">
              공익법인 출연재산 사후관리 안내 (§48②1호)
            </p>
            <p className="text-caption text-blue-700 dark:text-blue-300">
              출연받은 날부터 3년 이내에 직접 공익목적사업 등에 사용하지 않거나 용도 외에 사용하면,
              그 가액을 <b>공익법인등이 증여받은 것으로 보아 즉시 증여세</b>가 부과됩니다.
              부득이한 사유를 보고하고 사유가 없어진 날부터 1년 이내에 사용하면 제외됩니다(같은 호 단서).
            </p>
            <a
              href={`/calc/public-interest-postmgmt?donatedValue=${pi.exemptAmount}`}
              className="inline-block text-xs font-medium text-blue-700 dark:text-blue-300 underline hover:text-blue-900 dark:hover:text-blue-100"
            >
              → 사후관리 추징 시뮬레이터 진입
            </a>
          </div>
        );
      })()}

      {/* 가업상속공제 사후관리 안내 (§18의2⑤ + §15⑮⑯) */}
      {result.familyBusinessPostMgmtMeta && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 dark:border-blue-800 p-3 space-y-2 print:hidden">
          <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">
            가업상속공제 사후관리 안내 (§18의2⑤ + §15⑮⑯)
          </p>
          <p className="text-caption text-blue-700 dark:text-blue-300">
            상속개시일부터 5년 이내에 정당한 사유 없이 가업용 자산의 40% 이상 처분·가업 미종사·지분 감소·고용
            미달(정규직 수와 총급여 모두 직전 2년 평균의 90% 미달)에 해당하면 공제받은 금액(자산 처분은 처분 비율을
            곱한 금액)을 상속개시 당시 과세가액에 산입해 상속세를 다시 계산하고 이자상당액이 가산됩니다. 사유가 생긴
            날이 속하는 달의 말일부터 6개월 이내에 신고·납부합니다.
            {!recaptureInterestApplies(result.familyBusinessPostMgmtMeta.deathDate) && ` ${NO_RECAPTURE_INTEREST_NOTE}`}
            {result.familyBusinessPostMgmtMeta.deathDate >= "2020-01-01" &&
              " 가업의 경영과 관련한 2020.1.1. 이후의 조세포탈·회계부정 행위(상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내)로 상속인의 형이 확정되어도 추징됩니다."}
          </p>
          {lacksBusinessSplit && (
            <p className="text-caption text-blue-700 dark:text-blue-300" data-testid="fb-postmgmt-recalc-for-business">
              저장된 결과에는 가업별 공제액이 없습니다. 다시 계산하면 사후관리 계산기에서 위반한 가업을 고를 수 있습니다.
            </p>
          )}
          <a
            href={`/calc/family-business-postmgmt?originalDeduction=${result.familyBusinessPostMgmtMeta.appliedDeduction}${originalReturnParams}&deathDate=${result.familyBusinessPostMgmtMeta.deathDate}&filingDeadline=${result.familyBusinessPostMgmtMeta.filingDeadline}${result.familyBusinessPostMgmtMeta.ofzExemptionActive ? "&ofz=1" : ""}${result.familyBusinessPostMgmtMeta.usedDirectInput ? "&direct=1" : ""}${familyBusinessUnitsQuery(result.familyBusinessPostMgmtMeta.businesses)}`}
            className="inline-block text-xs font-medium text-blue-700 dark:text-blue-300 underline hover:text-blue-900 dark:hover:text-blue-100"
          >
            → 가업 사후관리 추징 시뮬레이터 진입
          </a>
        </div>
      )}
    </>
  );
}
