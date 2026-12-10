/**
 * IntangibleScheduleTable — 무체재산권 연도별 현재가치 표 (상증규 §19②: 각 연도의 수입금액 ÷ (1+10/100)ⁿ)
 *
 * 엔진 echo(`PropertyValuationResult.intangibleSchedule`)만 읽는다 — 재계산 금지.
 * 상속 결과뷰·증여 평가근거 카드 공용. 금액 칸은 font-mono·tabular-nums·우측정렬(amount-column-align).
 */

import type { IntangibleSchedule } from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";

const NUM_CELL = "text-right font-mono tabular-nums whitespace-nowrap";

export function IntangibleScheduleTable({ schedule }: { schedule: IntangibleSchedule }) {
  if (schedule.rows.length === 0) return null;
  return (
    <div className="mt-1 overflow-x-auto" data-testid="intangible-schedule-table">
      <table className="w-full text-caption text-gray-600 dark:text-gray-400">
        <caption className="sr-only">무체재산권 연도별 수입금액 현재가치</caption>
        <thead>
          <tr className="border-b border-gray-200 dark:border-gray-700 text-left">
            <th className="py-0.5 pr-2 font-medium">평가기준일부터 경과연수</th>
            <th className={`py-0.5 px-2 font-medium ${NUM_CELL}`}>각 연도 수입금액</th>
            <th className={`py-0.5 px-2 font-medium ${NUM_CELL}`}>할인계수 (1 + 10/100)의 경과연수 제곱</th>
            <th className={`py-0.5 pl-2 font-medium ${NUM_CELL}`}>현재가치(원 미만 절사)</th>
          </tr>
        </thead>
        <tbody>
          {schedule.rows.map((r) => (
            <tr key={r.n} data-testid={`intangible-schedule-row-${r.n}`}>
              <td className="py-0.5 pr-2">{r.n}년차</td>
              <td className={`py-0.5 px-2 ${NUM_CELL}`}>{formatKRW(r.income)}</td>
              <td className={`py-0.5 px-2 ${NUM_CELL}`}>{r.discountFactor}</td>
              <td className={`py-0.5 pl-2 ${NUM_CELL}`}>{formatKRW(r.presentValue)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-gray-200 dark:border-gray-700 font-medium">
            <td className="py-0.5 pr-2">합계</td>
            <td className={`py-0.5 px-2 ${NUM_CELL}`}>{formatKRW(schedule.incomeTotal)}</td>
            <td />
            <td className={`py-0.5 pl-2 ${NUM_CELL}`}>{formatKRW(schedule.presentValueTotal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
