"use client";

/**
 * InstallmentResultCard — 연부취득 신고 일정 카드
 *
 * 설계 문서: docs/02-design/features/acquisition-tax-installment.sync-points.md (동기화 지점 ⑦)
 * 법령 근거: 지방세법 §10 단서(연부 과세표준=연부금액)·시행령 §20⑤(취득시기)·§20①(신고 60일)
 *
 * 표시 내용:
 *  - 각 회차 지급일, 신고기한 (지급일 + 60일), D-day
 *  - 다주택 + 연부 주의 배너 (조건부)
 *  - 합산 간이 계산 안내
 */

import { differenceInDays, localTodayAsUtc, parseISO } from "@/lib/tax-engine/utc-date";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

// ============================================================
// 유틸
// ============================================================

function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

/** paymentDate + days 일 → YYYY-MM-DD */
function addDays(dateStr: string, days: number): string {
  try {
    const d = new Date(dateStr);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

// ============================================================
// D-day 뱃지
// ============================================================

function DdayBadge({ deadline }: { deadline: string }) {
  let dday: number;
  try {
    const today = localTodayAsUtc();
    dday = differenceInDays(parseISO(deadline), today);
  } catch {
    return <span className="text-xs text-muted-foreground">-</span>;
  }

  const isPast = dday < 0;
  const isUrgent5 = !isPast && dday <= 5;
  const isUrgent30 = !isPast && dday <= 30;

  let cls = "text-xs font-bold px-1.5 py-0.5 rounded ";
  if (isPast) {
    cls += "bg-destructive/10 dark:bg-destructive/20 text-destructive";
  } else if (isUrgent5) {
    cls += "bg-red-100 text-red-700 animate-pulse";
  } else if (isUrgent30) {
    cls += "bg-amber-100 text-amber-700";
  } else {
    cls += "bg-muted text-muted-foreground";
  }

  const label = isPast
    ? "경과"
    : dday === 0
    ? "D-day"
    : `D-${dday}`;

  return <span className={cls}>{label}</span>;
}

// ============================================================
// Props
// ============================================================

interface Props {
  installmentFilingSchedule: NonNullable<AcquisitionTaxResult["installmentFilingSchedule"]>;
  acquisitionTax: number;
  isSurcharged?: boolean;
  /** 폼에서 전달받은 회차 정보 (엔진 결과에 없을 경우 폼 데이터로 보충) */
  installmentRows?: Array<{
    label?: string;
    paymentDate: string;
    amount: string;
  }>;
}

// ============================================================
// 메인 카드
// ============================================================

export function InstallmentResultCard({
  installmentFilingSchedule,
  acquisitionTax,
  isSurcharged,
  installmentRows,
}: Props) {
  // 엔진 결과의 스케줄과 폼 rows를 병합하여 amount 정보 보강
  // 폼 행은 입력 순서이고 엔진 스케줄은 지급일 순이라 인덱스가 아니라 지급일로 짝짓는다(같은 날 여러 회차는 합계)
  const amountByDate = new Map<string, number>();
  for (const row of installmentRows ?? []) {
    const amount = parseInt(row.amount.replace(/,/g, ""), 10) || 0;
    amountByDate.set(row.paymentDate, (amountByDate.get(row.paymentDate) ?? 0) + amount);
  }
  const countByDate = new Map<string, number>();
  const scheduleWithAmount = installmentFilingSchedule.map((entry) => {
    // 같은 날 회차가 여럿이면 합계를 첫 행에만 싣는다(스케줄 행마다 반복 합산 방지)
    const seen = countByDate.get(entry.paymentDate) ?? 0;
    countByDate.set(entry.paymentDate, seen + 1);
    const amount = seen === 0 ? amountByDate.get(entry.paymentDate) ?? 0 : 0;
    return {
      ...entry,
      amount,
      deadline: entry.deadline || addDays(entry.paymentDate, 60),
    };
  });

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4 space-y-3 dark:bg-amber-950/40">
      {/* 헤더 */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">
          연
        </span>
        <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">연부취득 신고 일정</p>
        <LawArticleModal legalBasis={ACQUISITION.INSTALLMENT} label="§10 단서" />
        <LawArticleModal legalBasis={ACQUISITION.INSTALLMENT_TIMING} label="시행령 §20⑤" />
      </div>

      {/* 과세표준 결정 방식 안내 */}
      <div className="text-xs text-amber-700 space-y-1 dark:text-amber-300">
        <p>각 회차 지급액(연부금액)을 합산하여 과세표준 결정 ({ACQUISITION.INSTALLMENT})</p>
        <p>각 회차 지급일로부터 <strong>60일 이내</strong> 신고·납부 의무 ({ACQUISITION.INSTALLMENT_TIMING}·{ACQUISITION.FILING_DEADLINE})</p>
      </div>

      {/* 회차별 신고기한 표 */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-amber-200 text-amber-700 text-left dark:text-amber-300">
              <th className="py-1.5 pr-2 font-medium">회차</th>
              <th className="py-1.5 pr-2 font-medium">지급일</th>
              {installmentRows && installmentRows.some((r) => (parseInt(r.amount.replace(/,/g, ""), 10) || 0) > 0) && (
                <th className="py-1.5 pr-2 font-medium text-right">지급액</th>
              )}
              <th className="py-1.5 pr-2 font-medium">신고기한</th>
              <th className="py-1.5 font-medium">D-day</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-amber-100">
            {scheduleWithAmount.map((entry, idx) => {
              const showAmount = installmentRows && entry.amount > 0;
              return (
                <tr key={idx} className="text-foreground">
                  <td className="py-1.5 pr-2">
                    {entry.label ? (
                      <span>{entry.label}</span>
                    ) : (
                      <span className="text-muted-foreground">{idx + 1}회차</span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2 font-mono text-muted-foreground">{entry.paymentDate}</td>
                  {showAmount && (
                    <td className="py-1.5 pr-2 text-right">
                      {entry.amount > 0 ? formatKRW(entry.amount) : "-"}
                    </td>
                  )}
                  <td className="py-1.5 pr-2 font-mono text-muted-foreground">{entry.deadline}</td>
                  <td className="py-1.5">
                    <DdayBadge deadline={entry.deadline} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 취득세 합산 참고 */}
      <div className="flex justify-between items-center text-xs border-t border-amber-200 pt-2">
        <span className="text-amber-700 dark:text-amber-300">합산 취득세 본세 (간이 계산)</span>
        <span className="font-bold text-amber-800 dark:text-amber-200">{formatKRW(acquisitionTax)}</span>
      </div>

      {/* 다주택 + 연부 주의 배너 */}
      {isSurcharged && (
        <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-100 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 space-y-1">
          <p className="font-semibold">연부취득 + 다주택 주의사항</p>
          <p>
            이 결과는 전 회차 합산 간이 계산입니다. 주택 수·중과는 연부금 완납일(그 전에 등기했으면 등기일) 기준으로
            판정합니다(행정안전부 부동산세제과-1883).
          </p>
        </div>
      )}

      {/* 간이 계산 안내 */}
      <div className="text-xs text-muted-foreground border-t border-amber-100 pt-2">
        이 계산은 전 회차 합산 기준 간이 계산입니다. 각 회차마다 별도 신고·납부 의무가 있습니다.
      </div>
    </div>
  );
}
