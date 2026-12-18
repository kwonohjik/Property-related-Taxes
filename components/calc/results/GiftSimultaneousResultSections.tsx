"use client";

/**
 * 동시증여 추가 건 결과 — 별지 제10호서식 건별 표 + 수증자 총 납부세액 합계 카드 (⑦-b 지점).
 *
 * `GiftTaxResultView.tsx` 800줄 정책 분리. 추가 건이 없으면(단건 모드) 아무것도 그리지 않는다.
 *
 * 합계 카드는 제목대로 **총 납부세액**을 더한다 — 건별로 가산세가 있으면 결정세액 + 가산세
 * (`resolveHeadlineTax` 정본, 핵심 결과 카드와 같은 축). 종전에는 결정세액만 더해 핵심 카드의
 * 「총 납부세액」과 다른 축이었다(RO2612 view-gift-04). 합계 카드도 별지 표와 같은
 * `simultaneous-filing-10` 섹션에 넣어 선택 출력에 걸리게 했다(print-wiring-04).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { besshiNoteLines } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import { GiftPenaltyStreamsCard } from "@/components/calc/results/GiftPenaltyStreamsCard";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { GIFT_DONOR_LABELS } from "@/components/calc/prior-gift/meta";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { GiftTaxFilingFormTable } from "@/components/calc/results/GiftTaxFilingFormTable";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { GiftDeductionTransitionNote } from "@/components/calc/results/GiftDeductionTransitionNote";
import { resolveHeadlineTax } from "@/lib/calc/result-headline-tax";

interface Props {
  /** 건 0(주 건)의 결과 — 합계 카드의 건 0 납부세액 */
  result: GiftTaxResult;
  simultaneousResults?: GiftTaxResult[];
  /** 추가 건별 증여자 관계 레이블 — 결과 헤더 표시용 */
  simultaneousResultLabels?: string[];
  /** 건 0의 donor — 합계 카드 레이블용 */
  mainDonor?: GiftDonorRelation;
  selectedPrintIds: ReadonlySet<string>;
}

/** 건별 총 납부세액 — 결과 헤드라인 정본(가산세가 있으면 결정세액 + 가산세, RO2612 A1)과 같은 축 */
function payable(r: GiftTaxResult): number {
  const h = resolveHeadlineTax("gift", r as unknown as Record<string, unknown>);
  return h?.kind === "amount" ? h.amount : r.finalTax;
}

/** 행 라벨 — 가산세가 붙은 건은 「결정세액 + 가산세」로 적는다 */
function rowLabel(r: GiftTaxResult, prefix: string): string {
  return r.totalPayableWithPenalty != null ? `${prefix} 총 납부세액 (결정세액 + 가산세)` : `${prefix} 결정세액`;
}

export function GiftSimultaneousResultSections({
  result,
  simultaneousResults,
  simultaneousResultLabels,
  mainDonor,
  selectedPrintIds,
}: Props) {
  if (!simultaneousResults || simultaneousResults.length === 0) return null;
  const all = [result, ...simultaneousResults];
  const anyPenalty = all.some((r) => r.totalPayableWithPenalty != null);
  return (
    <PrintSection id="simultaneous-filing-10" selectedIds={selectedPrintIds}>
      {/* 동시증여 추가 건 별지 제10호서식 (⑦-b 지점) */}
      <div className="space-y-4">
        {simultaneousResults.map((sr, i) => (
          <div key={i} className="space-y-2">
            {/* 건 헤더 */}
            <div className="flex items-center gap-2 px-1" data-testid={`sim-result-header-${i}`}>
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
                건 {i + 1}
              </span>
              {simultaneousResultLabels?.[i] && (
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  {simultaneousResultLabels[i]}
                </span>
              )}
            </div>
            <GiftDeductionTransitionNote result={sr} />
            <GiftTaxFilingFormTable rows={sr.besshi10Rows} testIdPrefix={`besshi10-${i + 1}-`} />
            {/* 신고서 양식 밖 — 이 건의 서식 설명·주의 사항(2026-12-18 — 신고서 양식은 항목명·금액만). 결과 「주의 사항」 카드는 건 0만 싣는다 */}
            <FilingAnnotationList lines={[...besshiNoteLines(sr.besshi10Rows), ...(sr.warnings ?? [])]} testId={`gift-filing-annotations-${i + 1}`} />
            {/* 이 건에 일반분 + 합산배제·명의신탁·특례분이 함께 있으면 가산세 서식별 몫 */}
            {sr.penaltyStreams && <GiftPenaltyStreamsCard shares={sr.penaltyStreams} giftDate={sr.appliedLawDate} />}
            {/* 병존이면 이 건의 별지10호 (52)가 「—」다 — 분납액(합계 기준 + 명의신탁 몫)을 여기서 보인다.
                화면 분납 카드는 건 0 하나라 추가 건 분납액은 이 행이 유일한 표시다 */}
            {sr.penaltyStreams && (sr.cashDeferred ?? 0) > 0 && (
              <ToneCard tone="sky" title="분납 (상증법 §70②) — 이 건" bodyClassName="space-y-1">
                <p className="text-xs text-sky-800 dark:text-sky-200">
                  분납액은 결정세액 합계(가산세 제외) 기준입니다
                  {sr.penaltyStreams.some((x) => x.key === "nominee_trust") &&
                    " — 명의신탁 의제분(실제소유자 납부)은 그 몫 결정세액 기준으로 따로 계산해 더했습니다"}
                  .
                </p>
                <div className="flex items-center justify-between text-xs">
                  <span>분납 합계</span>
                  <span className="font-mono tabular-nums" data-testid={`sim-result-cash-deferred-${i}`}>
                    {formatKRW(sr.cashDeferred ?? 0)}
                  </span>
                </div>
              </ToneCard>
            )}
          </div>
        ))}
      </div>

      {/* 동시증여 수증자 총 납부세액 합계 카드 (⑦-b 지점) — 같은 선택 출력 섹션에 속한다(RO2612 print-wiring-04) */}
      <div
        data-testid="gift-simultaneous-total-card"
        className="mt-4 rounded-xl border-2 border-sky-300 bg-sky-50/60 p-4 space-y-2 dark:border-sky-700 dark:bg-sky-900/20"
      >
        <h3 className="text-sm font-bold text-sky-900 dark:text-sky-100">
          수증자 총 납부세액 합계 (상증법 §4의2①)
        </h3>
        <table className="w-full text-xs">
          <tbody>
            <tr>
              <td className="py-0.5 text-sky-700 dark:text-sky-300">
                {rowLabel(result, "건 0")} {mainDonor ? `(${GIFT_DONOR_LABELS[mainDonor] ?? mainDonor})` : ""}
              </td>
              <td className="py-0.5 text-right font-mono tabular-nums">{formatKRW(payable(result))}</td>
            </tr>
            {simultaneousResults.map((sr, i) => (
              <tr key={i}>
                <td className="py-0.5 text-sky-700 dark:text-sky-300">
                  {rowLabel(sr, `건 ${i + 1}`)}{" "}
                  {simultaneousResultLabels?.[i] ? `(${simultaneousResultLabels[i]})` : ""}
                </td>
                <td className="py-0.5 text-right font-mono tabular-nums">{formatKRW(payable(sr))}</td>
              </tr>
            ))}
            <tr className="border-t border-sky-300 dark:border-sky-700 font-bold">
              <td className="pt-2 text-sky-900 dark:text-sky-100">합계</td>
              <td className="pt-2 text-right font-mono tabular-nums text-sky-900 dark:text-sky-100">
                {formatKRW(all.reduce((s, r) => s + payable(r), 0))}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="text-micro text-sky-700 dark:text-sky-400">
          {anyPenalty
            ? "수증자 총 납부세액 합계 = 건별 총 납부세액(가산세가 있는 건은 결정세액 + 가산세)의 합"
            : "수증자 총 납부세액 합계 = 건 0 결정세액 + 건 1 결정세액 + … + 건 N 결정세액"}
        </p>
      </div>
    </PrintSection>
  );
}
