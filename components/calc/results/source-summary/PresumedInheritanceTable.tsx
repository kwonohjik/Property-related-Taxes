/**
 * Table B — 과세가액 가산 추정상속재산 요약 (이미지 33~34 재현).
 *
 * 데이터: presumedItems (input) + result.presumedInheritanceDetail.items (engine echo) join.
 * 엔진 변경 0 — 모든 필드 echo 완비.
 */
"use client";

import type {
  PresumedInheritanceItem,
  PresumedInheritanceItemResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { PassbookFormula } from "@/components/calc/inheritance/passbook/PassbookFormula";
import { PRESUMED_CATEGORY_LABEL } from "./source-summary-constants";

interface Props {
  presumedItems: PresumedInheritanceItem[];
  resultItems?: PresumedInheritanceItemResult[];
}

function calcRatio(verified: number, scrutiny: number): string {
  if (scrutiny === 0) return "-";
  const r = (verified / scrutiny) * 100;
  return `${r.toFixed(1)}%`;
}

export function PresumedInheritanceTable({
  presumedItems,
  resultItems,
}: Props) {
  if (!presumedItems || presumedItems.length === 0) return null;

  const resultMap = new Map<string, PresumedInheritanceItemResult>(
    (resultItems ?? []).map((r) => [r.id, r] as const),
  );

  // §15 소명대상은 «임계 분기»를 탄다 — 엔진은 `triggered2Y ? total : amountWithin1Y`이고
  // 임계가 발동하지 않으면 0이다. 1년+2년을 무조건 더하면 과세관청이 소명을 요구하지 않는
  // 금액까지 「소명대상」으로 표시된다. resultItems에 `scrutinyAmount`가 이미 echo돼 있다.
  const scrutinyOf = (it: (typeof presumedItems)[number]): number =>
    resultMap.get(it.id)?.scrutinyAmount ?? it.amountWithin1Y + it.amountWithin2Y;
  const totalScrutiny = presumedItems.reduce((acc, it) => acc + scrutinyOf(it), 0);
  const totalVerified = presumedItems.reduce(
    (acc, it) => acc + it.verifiedUseAmount,
    0,
  );
  const totalBase = presumedItems.reduce(
    (acc, it) => acc + (resultMap.get(it.id)?.baseDeduction ?? 0),
    0,
  );
  // 2002.12.31. 이전 상속개시 — 엔진 echo(baseDeductionApplied=false)로만 판정(화면 재계산 금지)
  const preDeductionEra = (resultItems ?? []).some((r) => r.baseDeductionApplied === false);
  const totalAdded = presumedItems.reduce(
    (acc, it) => acc + (resultMap.get(it.id)?.addedAmount ?? 0),
    0,
  );

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-md border border-slate-200">
        <div className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-4 py-2">
          <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            (2) 과세가액에 가산하는 추정상속재산 요약
          </h4>
        </div>
        <table
          className="w-full text-xs"
          data-testid="presumed-inheritance-table"
        >
          <thead className="bg-slate-100 text-slate-700">
            <tr>
              <th className="border border-slate-200 px-2 py-1.5 text-center" rowSpan={2}>
                재산종류별
              </th>
              <th className="border border-slate-200 px-2 py-1.5 text-center" rowSpan={2}>
                세부내용
              </th>
              <th className="border border-slate-200 px-2 py-1.5 text-center" colSpan={3}>
                소명대상 금액
              </th>
              <th className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap" rowSpan={2}>
                사용처 확인금액
              </th>
              <th className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap" rowSpan={2}>
                소명비율(%)
              </th>
              <th className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap" rowSpan={2}>
                기준금액
              </th>
              <th className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap" rowSpan={2}>
                과세가액 산입액
              </th>
            </tr>
            <tr>
              <th className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">1년 이내</th>
              <th className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">2년 이내</th>
              <th className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">소계</th>
            </tr>
          </thead>
          <tbody>
            {presumedItems.map((item) => {
              const r = resultMap.get(item.id);
              const scrutiny = scrutinyOf(item);
              return (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="border border-slate-200 px-2 py-1.5 text-center">
                    {PRESUMED_CATEGORY_LABEL[item.category]}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5">
                    {/* PresumedInheritanceItem에 name 없음 — category 라벨 fallback */}
                    {PRESUMED_CATEGORY_LABEL[item.category]}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {item.amountWithin1Y.toLocaleString("ko-KR")}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {item.amountWithin2Y.toLocaleString("ko-KR")}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {scrutiny.toLocaleString("ko-KR")}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {item.verifiedUseAmount.toLocaleString("ko-KR")}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {calcRatio(item.verifiedUseAmount, scrutiny)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {(r?.baseDeduction ?? 0).toLocaleString("ko-KR")}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {(r?.addedAmount ?? 0).toLocaleString("ko-KR")}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-amber-50 font-semibold dark:bg-amber-950/40">
              <td
                colSpan={2}
                className="border border-slate-200 px-2 py-1.5 text-center"
              >
                합계
              </td>
              <td className="border border-slate-200" colSpan={2}></td>
              <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                {totalScrutiny.toLocaleString("ko-KR")}
              </td>
              <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                {totalVerified.toLocaleString("ko-KR")}
              </td>
              <td className="border border-slate-200"></td>
              <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                {totalBase.toLocaleString("ko-KR")}
              </td>
              <td className="border border-slate-200 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                {totalAdded.toLocaleString("ko-KR")}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {presumedItems.map(
        (it) =>
          it.passbook && (
            <div key={it.id} className="rounded-md border border-border px-4 py-3" data-testid="presumed-passbook-formula">
              <PassbookFormula breakdown={it.passbook} />
              <p className="mt-1 px-2 text-xs text-muted-foreground">
                ①~③은 피상속인의 각 통장을 합한 금액입니다. 먼저 인출한 돈이 다시 입금된 금액만 출금액에서 뺍니다(상증령 §11①2호).
              </p>
            </div>
          ),
      )}

      <div className="rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 px-4 py-3 text-xs text-blue-900 dark:text-blue-200">
        <p className="mb-1 font-medium">산식 (상증법 §15)</p>
        <p>㉠ 미소명액 = 처분액 − 사용처확인액</p>
        {preDeductionEra ? (
          <p>
            ㉡ 추정상속재산 = 미소명액이 기준금액(처분액의 20%와 2억원 중 적은 금액) 이상이면 미소명액 전액, 미달이면 0
            — 2002.12.31. 이전 상속개시는 기준금액을 빼지 않음(상증령 대통령령 제17828호 부칙 §2)
          </p>
        ) : (
          <p>㉡ 추정상속재산 = 미소명액 − (처분액의 20%와 2억원 중 적은 금액), 음수면 0</p>
        )}
      </div>

      <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
        <p className="font-medium">상속추정의 배제 (상증법 집행기준 15-11-6)</p>
        <p className="mt-1">
          용도불분명한 금액 &lt; 「처분재산가액·인출금액·채무부담액의 20%와 2억원 중 적은 금액」 → 상속추정 배제
        </p>
      </div>
    </div>
  );
}
