/**
 * Table B — 과세가액 가산 추정상속재산 요약 (이미지 33~34 재현).
 *
 * 데이터: presumedItems (input) + result.presumedInheritanceDetail.items (engine echo) join.
 * 소명대상·확인 금액·미소명·기준금액·산입액은 엔진 echo만 쓴다(화면 재계산 금지).
 */
"use client";

import { Fragment } from "react";
import type {
  PresumedInheritanceItem,
  PresumedInheritanceItemResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { PassbookFormula } from "@/components/calc/inheritance/passbook/PassbookFormula";
import { PRINT_LANDSCAPE_SHEET } from "@/lib/print/landscape-sheet";
import { PRESUMED_ROW_PERIOD_LABEL } from "@/components/calc/inheritance/presumed/presumed-row-meta";
import { presumedReasonLines } from "@/lib/tax-engine/presumed-inheritance";
import { PRESUMED_CATEGORY_LABEL } from "./source-summary-constants";

interface Props {
  presumedItems: PresumedInheritanceItem[];
  resultItems?: PresumedInheritanceItemResult[];
}

const TH = "border border-slate-200 dark:border-slate-700 px-2 py-1.5";
const TH_NUM = `${TH} text-right font-mono tabular-nums whitespace-nowrap`;
const NUM = "border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap";

const won = (n: number) => n.toLocaleString("ko-KR");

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
  const rows = presumedItems.map((item) => ({ item, r: resultMap.get(item.id) }));
  const sum = (pick: (row: (typeof rows)[number]) => number | undefined) =>
    rows.reduce((acc, row) => acc + (pick(row) ?? 0), 0);

  // 2002.12.31. 이전 상속개시 — 엔진 echo(baseDeductionApplied=false)로만 판정(화면 재계산 금지)
  const preDeductionEra = (resultItems ?? []).some((r) => r.baseDeductionApplied === false);

  return (
    // 금액 열 7개라 폭이 약 870px(10억 원대 실측) — A4 세로(660px)에서 잘려 가로 쪽에 인쇄한다
    <div className={`space-y-2 ${PRINT_LANDSCAPE_SHEET}`} data-testid="presumed-inheritance-summary">
      <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700 print:overflow-visible">
        <div className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-4 py-2">
          <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            (2) 과세가액에 가산하는 추정상속재산 요약
          </h4>
        </div>
        <table
          className="w-full text-xs"
          data-testid="presumed-inheritance-table"
        >
          <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <tr>
              <th className={`${TH} text-center`} rowSpan={2}>재산종류별</th>
              <th className={`${TH} text-center`} colSpan={2}>처분·인출·부담 금액</th>
              <th className={TH_NUM} rowSpan={2}>소명대상 금액</th>
              <th className={TH_NUM} rowSpan={2}>사용처 확인금액</th>
              <th className={TH_NUM} rowSpan={2}>소명비율(%)</th>
              <th className={TH_NUM} rowSpan={2}>미소명 금액</th>
              <th className={TH_NUM} rowSpan={2}>기준금액</th>
              <th className={TH_NUM} rowSpan={2}>과세가액 산입액</th>
            </tr>
            <tr>
              <th className={TH_NUM}>1년 이내</th>
              <th className={TH_NUM}>1년 초과~2년 이내</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, r }) => {
              const reasons = r ? presumedReasonLines(r) : [];
              // 추정 대상이 아니면 확인 금액·비율·미소명·기준금액을 따지지 않는다
              const judged = r?.thresholdTriggered === true;
              return (
                <Fragment key={item.id}>
                  {r?.rows?.map((row) => {
                    const counted = row.period === "within_1y" || row.period === "within_2y";
                    return (
                      <tr key={row.id} className="text-muted-foreground" data-testid={`presumed-result-item-${item.category}`}>
                        <td className={`${TH} pl-4`}>
                          {row.name || "(이름 없음)"} · {row.receivedDate}
                          {!counted && ` · ${PRESUMED_ROW_PERIOD_LABEL[row.period]} ${won(row.amount)}`}
                        </td>
                        <td className={NUM}>{row.period === "within_1y" ? won(row.amount) : "-"}</td>
                        <td className={NUM}>{row.period === "within_2y" ? won(row.amount) : "-"}</td>
                        <td className={NUM}></td>
                        <td className={NUM}>{counted ? won(row.verifiedUseAmount) : "-"}</td>
                        <td className={TH} colSpan={4}></td>
                      </tr>
                    );
                  })}
                  {r?.rows && item.amountWithin1Y + item.amountWithin2Y > 0 && (
                    <tr className="text-muted-foreground" data-testid={`presumed-result-lump-${item.category}`}>
                      <td className={`${TH} pl-4`}>합계 금액 칸에 입력한 금액</td>
                      <td className={NUM}>{won(item.amountWithin1Y)}</td>
                      <td className={NUM}>{won(item.amountWithin2Y)}</td>
                      <td className={NUM}></td>
                      <td className={NUM}>{won(item.verifiedUseAmount)}</td>
                      <td className={TH} colSpan={4}></td>
                    </tr>
                  )}
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40" data-testid={`presumed-result-row-${item.category}`}>
                    <td className={`${TH} text-center`}>{PRESUMED_CATEGORY_LABEL[item.category]}</td>
                    <td className={NUM}>{won(r?.amountWithin1Y ?? item.amountWithin1Y)}</td>
                    <td className={NUM}>{won(r?.amountWithin2Y ?? item.amountWithin2Y)}</td>
                    <td className={NUM}>{won(r?.scrutinyAmount ?? 0)}</td>
                    <td className={NUM}>{judged ? won(r.verifiedApplied) : "-"}</td>
                    <td className={NUM}>{judged ? calcRatio(r.verifiedApplied, r.scrutinyAmount) : "-"}</td>
                    <td className={NUM}>{judged ? won(r.unverifiedAmount) : "-"}</td>
                    <td className={NUM}>{judged ? won(r.baseDeduction) : "-"}</td>
                    <td className={NUM}>{won(r?.addedAmount ?? 0)}</td>
                  </tr>
                  {reasons.length > 0 && (
                    <tr data-testid={`presumed-result-reason-${item.category}`}>
                      <td colSpan={9} className="border border-slate-200 dark:border-slate-700 px-2 py-1 text-muted-foreground">
                        {reasons.map((t) => <p key={t}>{t}</p>)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            <tr className="bg-amber-50 font-semibold dark:bg-amber-950/40" data-testid="presumed-result-total">
              <td className={`${TH} text-center`}>합계</td>
              <td className={NUM}>{won(sum(({ item, r }) => r?.amountWithin1Y ?? item.amountWithin1Y))}</td>
              <td className={NUM}>{won(sum(({ item, r }) => r?.amountWithin2Y ?? item.amountWithin2Y))}</td>
              <td className={NUM}>{won(sum(({ r }) => r?.scrutinyAmount))}</td>
              <td className={NUM}>{won(sum(({ r }) => r?.verifiedApplied))}</td>
              <td className="border border-slate-200 dark:border-slate-700"></td>
              <td className={NUM}>{won(sum(({ r }) => r?.unverifiedAmount))}</td>
              <td className={NUM}>{won(sum(({ r }) => r?.baseDeduction))}</td>
              <td className={NUM}>{won(sum(({ r }) => r?.addedAmount))}</td>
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
        <p>
          소명대상 금액 = 2년 이내 합계가 5억원 이상이면 2년 이내 합계, 1년 이내 금액만 2억원 이상이면 1년 이내 금액
        </p>
        <p>㉠ 미소명액 = 소명대상 금액 − 그 기간의 사용처 확인금액</p>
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
