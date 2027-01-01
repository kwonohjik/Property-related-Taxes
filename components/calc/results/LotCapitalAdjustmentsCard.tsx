/**
 * LotCapitalAdjustmentsCard — 분할/다건 모드 매수 건별 자본조정 환산 표 (A-2)
 *
 * result.lotCapitalAdjustmentsDetail 소비 — (매수 건 × 발생) 1행. 수량이 바뀐 행만 표시.
 * 무상증자(자본준비금)·형식감자는 발생일에 남아 있던 주식의 단가를 환산한다. 의제배당 유형은 skip.
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

type Detail = NonNullable<StockTransferResult["lotCapitalAdjustmentsDetail"]>[number];

const TYPE_LABEL: Record<Detail["appliedTypes"][number], string> = {
  bonus_capital_reserve: "무상증자(자본준비금)",
  reduction_proportional: "형식감자",
  bonus_retained_earnings: "무상증자(이익잉여금·의제배당)",
  reduction_capital_return: "자본환급감자(의제배당)",
};

export function LotCapitalAdjustmentsCard({
  detail,
}: {
  detail: NonNullable<StockTransferResult["lotCapitalAdjustmentsDetail"]>;
}) {
  // 매수 건 번호는 입력 순서다 — 발생이 없는 매수 건도 1행이 오므로 처음 나온 순서가 곧 번호다
  const lotKeys = detail.map((d, i) => d.lotId ?? `row-${i}`);
  const lotOrder = [...new Set(lotKeys)];
  const changed = detail
    .map((d, i) => ({ ...d, lotNo: lotOrder.indexOf(lotKeys[i]) + 1 }))
    .filter((d) => d.beforeShares !== d.afterShares);
  if (changed.length === 0) return null;

  // 이월과세 lot이 섞여 있으면 승계 단가 열을 추가한다 —
  // 그 lot의 양도차익은 수증 평가액이 아니라 증여자 단가로 계산된다(소득세법 §97의2①1호).
  const hasDonor = changed.some((d) => d.adjustedDonorPerShareCost !== undefined);

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-4 space-y-3 dark:bg-violet-950/40">
      <h3 className="text-sm font-semibold text-violet-800 dark:text-violet-200">
        자본조정 매수 건별 환산 (분할·다건 모드)
      </h3>
      <p className="text-xs text-violet-700 dark:text-violet-400">
        발생일에 남아 있던 수량만 환산 — 총취득원가 불변, 1주당 단가 환산이 양도차익에 반영(소득세법 시행령 §27② · 무상감자는 집행기준 97-163-10).
        {hasDonor && (
          <>
            {" "}이월과세(소득세법 §97의2①1호) lot은 승계한 증여자 취득원가가 같은 비율로 환산되며,
            양도차익은 증여자 환산 단가로 계산됩니다.
          </>
        )}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-violet-700 border-b border-violet-200 dark:text-violet-300">
              <th className="text-left py-1 pr-2">매수 건</th>
              <th className="text-left py-1 px-2">발생일</th>
              <th className="text-right py-1 px-2">발생일 잔여</th>
              <th className="text-right py-1 px-2">조정 후</th>
              <th className="text-right py-1 px-2">환산 단가</th>
              {hasDonor && (
                <th className="text-right py-1 px-2">증여자 환산 단가</th>
              )}
              <th className="text-left py-1 pl-2">적용</th>
            </tr>
          </thead>
          <tbody>
            {changed.map((d) => (
              <tr key={`${d.lotNo}-${d.eventDate}`} className="border-b border-violet-100 last:border-0">
                <td className="py-1 pr-2 text-violet-900 whitespace-nowrap dark:text-violet-200">
                  매수 #{d.lotNo}
                  {d.acquisitionDate && ` · ${d.acquisitionDate}`}
                </td>
                <td className="py-1 px-2 whitespace-nowrap">{d.eventDate}</td>
                <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {d.beforeShares.toLocaleString("ko-KR")}
                </td>
                <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {d.afterShares.toLocaleString("ko-KR")}
                </td>
                <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {d.adjustedPerShareCost.toLocaleString("ko-KR")}
                </td>
                {hasDonor && (
                  <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                    {d.adjustedDonorPerShareCost !== undefined
                      ? d.adjustedDonorPerShareCost.toLocaleString("ko-KR")
                      : "—"}
                  </td>
                )}
                <td className="py-1 pl-2 text-xs text-violet-700 dark:text-violet-300">
                  {d.appliedTypes.map((t) => TYPE_LABEL[t]).join(", ") || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
