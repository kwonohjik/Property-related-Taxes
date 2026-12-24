/**
 * 연부취득 공용 술어 — 행 정렬·2년 이상 판정 (엔진·화면이 같은 함수를 쓴다)
 *
 * 지방세법 §6 제20호: 연부란 「2년 이상에 걸쳐 일정액씩 분할하여 지급하는 것」.
 * 시행령 §20⑤: 각 연부금 지급일이 취득일 — 화면에서 행을 어떤 순서로 넣어도 날짜순이 기준이다.
 */

import { addYears, isBefore, parseISO } from "./utc-date";
import { ACQUISITION_CONST } from "./legal-codes";

/** 지급일 오름차순 사본 (같은 날은 입력 순서 유지) */
export function sortInstallmentsByDate<T extends { paymentDate: string }>(rows: readonly T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => a.row.paymentDate.localeCompare(b.row.paymentDate) || a.index - b.index)
    .map((x) => x.row);
}

/**
 * 연부 요건(2년 이상 분할 지급) 충족 여부.
 * 기준일 = 연부 매매계약일(없으면 가장 이른 지급일) → 가장 늦은 지급일. UTC 달력 기준 「2년 뒤 같은 날」 이상이면 충족.
 */
export function isInstallmentTwoYearsOrMore(
  rows: ReadonlyArray<{ paymentDate: string }>,
  contractDate?: string
): boolean {
  if (rows.length === 0) return false;
  const sorted = sortInstallmentsByDate(rows);
  const ref = contractDate?.trim() || sorted[0].paymentDate;
  const last = sorted[sorted.length - 1].paymentDate;
  const threshold = addYears(parseISO(ref), ACQUISITION_CONST.INSTALLMENT_MIN_PERIOD_YEARS);
  return !isBefore(parseISO(last), threshold);
}
