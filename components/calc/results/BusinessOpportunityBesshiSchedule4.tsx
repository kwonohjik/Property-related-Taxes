"use client";

/**
 * 별지 제10호의4서식 부표 4 — 「수증자 및 과세가액 계산명세서(B-1)(수혜법인의 부문별 영업이익 명세서)」 〈신설 2017. 3. 10.〉.
 * 사업연도별 한 장. 손익 명세(`BusinessOpportunityFormYear.statement`)를 입력한 사업연도만 그린다.
 * 국세청 2026 신고안내 사례 1 기재례처럼 합계 행(1.~5.)만 채우고 세부 항목 1)~15)와 ③·⑥ 비율은 빈칸으로 둔다.
 * 매출액 비율 안분(나)이면 부문은 1. 부문별 총매출액만 적는다(같은 기재례).
 */

import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import { boStatementPreAdjust } from "@/lib/tax-engine/gift-deemed/business-opportunity-calc";

type Detail = NonNullable<DeemedGiftResult["businessOpportunityDetail"]>;
type Form = NonNullable<Detail["form"]>;

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black space-y-2";

const won = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("ko-KR"));

export function BoBesshiSchedule4({ detail, form }: { detail: Detail; form: Form }) {
  const division = detail.profitMode === "division";
  const sheets = form.years.map((y, i) => ({ y, n: i + 1 })).filter(({ y }) => y.statement);
  if (sheets.length === 0) return null;
  return (
    <>
      {sheets.map(({ y, n }) => {
        const s = y.statement!;
        const total = [s.totalSales, s.totalCostOfSales, s.totalSales - s.totalCostOfSales, s.totalSga, boStatementPreAdjust("sales_ratio", s)];
        const div = division
          ? [s.divisionSales, s.divisionCostOfSales, s.divisionSales - (s.divisionCostOfSales ?? 0), s.divisionSga, boStatementPreAdjust("division", s)]
          : [s.divisionSales, undefined, undefined, undefined, undefined];
        const labels = [
          ["1. 총 매출액", "1. 부문별 총매출액"],
          ["2. 총매출원가", "2. 부문별 매출원가"],
          ["3. 매출총이익", "3. 부문별 매출총이익"],
          ["4. 판매관리비", "4. 부문별 판매관리비"],
          ["5. 총영업이익", "5. 부문별 영업이익"],
        ];
        return (
          <div key={n} className={BOX} data-testid={`bo104d-${n}`}>
            <div className="flex justify-between text-micro">
              <span>■ 상속세 및 증여세법 시행규칙 [별지 제10호의4서식 부표 4] 〈신설 2017. 3. 10.〉</span>
              <span>(앞쪽)</span>
            </div>
            <h3 className="text-center text-base font-bold">
              수증자 및 과세가액 계산명세서(B-1) [{n}년차: {y.fiscalYearEndDate.slice(0, 4)}년]
            </h3>
            <p className="text-center text-xs">(수혜법인의 부문별 영업이익 명세서)</p>
            <table className="w-full border-collapse" aria-label={`부문별 영업이익 명세서 ${n}년차`}>
              <thead>
                <tr>
                  {["① 구분", "② 금액", "③ 비율", "④ 부문별 구분", "⑤ 금액", "⑥ 비율"].map((h) => (
                    <th key={h} className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {labels.map(([l, r], k) => (
                  <tr key={l}>
                    <td className={CELL}>{l}</td>
                    <td className={NUM} data-testid={`bo104d-${n}-${k + 1}-total`}>{won(total[k])}</td>
                    <td className={NUM}>&nbsp;</td>
                    <td className={CELL}>{r}</td>
                    <td className={NUM} data-testid={`bo104d-${n}-${k + 1}-div`}>{won(div[k])}</td>
                    <td className={NUM}>&nbsp;</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-micro">
              세부 항목(매출·매출원가·판매관리비의 1)~15))과 ③·⑥ 비율은 입력받지 않아 비워 두었습니다 — 법인세 신고 때 제출한 손익계산서로 적으세요.
              {!division && " 매출액 비율로 안분하는 경우(부표3 나)는 부문 매출액만 적습니다."}
            </p>
            <p className="text-right text-micro">210mm×297mm[백상지(80g/㎡) 또는 중질지(80g/㎡)]</p>
          </div>
        );
      })}
    </>
  );
}
