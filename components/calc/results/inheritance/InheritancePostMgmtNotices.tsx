"use client";

/**
 * InheritancePostMgmtNotices — 배우자상속재산분할기한 안내(§19②)와 사후관리 안내 3종(영농 §18의3④ ·
 * 공익법인 출연 §48②1호 · 가업 §18의2⑤)·추징 시뮬레이터 진입 링크. 화면 전용(print:hidden).
 * InheritanceTaxResultView에서 분리(800줄 정책).
 */

import { calcInheritanceFilingDeadline } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { SPOUSE_MIN } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import { INH } from "@/lib/tax-engine/legal-codes";
import { getSpouseDivisionDeadline } from "@/lib/calc/inheritance-gift-filing-deadline";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function InheritancePostMgmtNotices({
  result,
  deathDate,
  filingDeadline,
}: {
  result: InheritanceTaxResult;
  deathDate?: string;
  /** 상속세 신고기한 "YYYY-MM-DD" (§67 — 비거주자 9개월 반영값) */
  filingDeadline?: string;
}) {
  // §19② 배우자상속재산분할기한 — 5억원(§19④ 최소 공제)은 분할과 무관하므로 그 초과분이 있을 때만 안내
  const spouseDeduction = result.deductionDetail.spouseDeduction;
  const spouseDivisionDeadline =
    spouseDeduction > SPOUSE_MIN ? getSpouseDivisionDeadline(filingDeadline) : undefined;
  return (
    <>
      {spouseDivisionDeadline && (
        <ToneCard
          tone="amber"
          title={`배우자상속공제 분할기한 안내 (${INH.SPOUSE_DIVISION_DEADLINE})`}
          className="print:hidden"
        >
          <div data-testid="spouse-division-deadline-notice" className="text-sm space-y-1">
            <p>
              배우자상속재산분할기한{" "}
              <b className="font-mono tabular-nums">{spouseDivisionDeadline}</b>
              (신고기한 <span className="font-mono tabular-nums">{filingDeadline}</span> 다음날부터 9개월)까지
              배우자 몫으로 분할한 재산만 배우자가 실제 상속받은 금액으로 인정됩니다. 등기·등록·명의개서가
              필요한 재산은 그것까지 마쳐야 하고, 분할 사실은 같은 기한까지 관할세무서장에게 신고해야 합니다.
            </p>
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
            영농상속공제 사후관리 안내 (§18의3④ + §16⑦⑧)
          </p>
          <p className="text-caption text-blue-700 dark:text-blue-300">
            상속개시일부터 5년 이내 영농상속재산을 처분하거나 영농 종사를 중단하면
            공제받은 금액 100%가 추징되고 이자상당액이 가산됩니다. 조세포탈·회계부정 형 확정 시 5년 무관 추징.
          </p>
          {/* baseTaxable = §25② 과세최저한 적용 전 과세표준(산입액을 더할 base) — 최저한은 calcFarmingPostMgmt가 전·후 세액에 적용한다 */}
          <a
            href={`/calc/inheritance-postmgmt?originalDeduction=${result.deductionDetail.farmingDeduction}&baseTaxable=${result.belowTaxBaseMinimum?.rawTaxBase ?? result.taxBase}${deathDate ? `&deathDate=${deathDate}&filingDeadline=${calcInheritanceFilingDeadline(deathDate)}` : ""}`}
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
            상속개시일부터 5년 이내 가업용 자산 40% 이상 처분·가업 미종사·지분 감소·고용 미달(정규직&총급여 각 목 모두 90% 미달) 시
            공제받은 금액이 추징되고 이자상당액이 가산됩니다. 위반일 말일부터 6개월 이내 신고·납부 의무.
          </p>
          <a
            href={`/calc/family-business-postmgmt?originalDeduction=${result.familyBusinessPostMgmtMeta.appliedDeduction}&baseTaxable=${result.familyBusinessPostMgmtMeta.baseTaxableAmount}&deathDate=${result.familyBusinessPostMgmtMeta.deathDate}&filingDeadline=${result.familyBusinessPostMgmtMeta.filingDeadline}${result.familyBusinessPostMgmtMeta.ofzExemptionActive ? "&ofz=1" : ""}${result.familyBusinessPostMgmtMeta.usedDirectInput ? "&direct=1" : ""}`}
            className="inline-block text-xs font-medium text-blue-700 dark:text-blue-300 underline hover:text-blue-900 dark:hover:text-blue-100"
          >
            → 가업 사후관리 추징 시뮬레이터 진입
          </a>
        </div>
      )}
    </>
  );
}
