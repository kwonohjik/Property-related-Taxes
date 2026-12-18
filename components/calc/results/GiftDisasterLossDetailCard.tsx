"use client";

/**
 * GiftDisasterLossDetailCard — 증여세 §54 재해손실공제 재산별 내역 (결과)
 *
 * 엔진 echo(`disasterLossDetail` — 재산별, `disasterLossDeduction` 일반분 ㉛, `specialStreamDisasterLoss` 특례분 ㉓)를 그대로 그린다.
 * 재난 발생일이 증여일~신고기한 밖이면 공제 0 + 사유, 손실가액이 그 재산 평가액에서 인수 채무를 뺀 금액을 넘으면
 * 잘린 금액을 보인다. 스트림 합계가 재산별 합보다 작으면(과세가액에서 증여재산공제를 뺀 잔액 상한) 그 사실을 적는다.
 * 엔진 경고(재난일 없음·기한 밖·보전 가능액 확인 필요 등)는 결과 「주의 사항」 카드에 따로 나간다.
 */

import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { GIFT_DISASTER_TYPE_LABELS } from "@/lib/calc/gift-disaster-loss-form";
import { GIFT } from "@/lib/tax-engine/legal-codes";

const AMT = "text-right font-mono tabular-nums whitespace-nowrap";

type Detail = NonNullable<GiftTaxResult["disasterLossDetail"]>[number];

function streamLabel(d: Detail): string {
  return d.stream === "special" ? "특례분 (별지 제10호의2서식 ㉓)" : "일반분 (별지 제10호서식 ㉛)";
}

function noteOf(d: Detail): string | null {
  if (!d.isWithinFilingDeadline) {
    return d.disasterDate ? "재난 발생일이 증여일~신고기한 밖이라 공제하지 않음" : "재난 발생일이 없어 공제하지 않음";
  }
  if (d.cappedLossValue < d.lossValue) {
    return `재산 평가액에서 인수 채무를 뺀 금액(${formatKRW(d.cappedLossValue)}원)으로 제한`;
  }
  return null;
}

export function hasGiftDisasterLossDetail(result: GiftTaxResult): boolean {
  return (result.disasterLossDetail?.length ?? 0) > 0;
}

export function GiftDisasterLossDetailCard({ result }: { result: GiftTaxResult }) {
  const rows = result.disasterLossDetail ?? [];
  if (rows.length === 0) return null;

  const ordinaryApplied = result.disasterLossDeduction ?? 0;
  const specialApplied = result.specialStreamDisasterLoss ?? 0;
  const ordinarySum = rows.filter((r) => r.stream !== "special").reduce((s, r) => s + r.netDeduction, 0);
  const specialSum = rows.filter((r) => r.stream === "special").reduce((s, r) => s + r.netDeduction, 0);
  const capped = ordinaryApplied < ordinarySum || specialApplied < specialSum;

  return (
    <div data-testid="gift-disaster-loss-detail-card">
      <ToneCard tone="rose" title={`재해손실공제 (${GIFT.DISASTER_DEDUCTION}) — 재산별 내역`} bodyClassName="space-y-2">
        <p className="text-caption text-muted-foreground">
          공제액 = 재해손실재산가액 − 보전 가능 금액. 증여세 과세가액·증여재산공제는 바꾸지 않고 과세표준에서 증여재산공제 뒤·감정평가수수료 앞에 뺍니다 ({GIFT.TAX_BASE}①4호).
        </p>
        <div className="space-y-2">
          {rows.map((d) => {
            const note = noteOf(d);
            return (
              <div
                key={`${d.id}-${d.stream ?? "ordinary"}`}
                data-testid={`gift-disaster-loss-detail-${d.id}`}
                className="rounded-md border border-rose-200/70 bg-background/60 px-3 py-2 text-xs space-y-1 dark:border-rose-800/60"
              >
                <p className="font-semibold text-foreground">
                  {d.name?.trim() || d.id}
                  <span className="ml-2 font-normal text-muted-foreground">{streamLabel(d)}</span>
                </p>
                <p className="text-muted-foreground">
                  {d.disasterType ? GIFT_DISASTER_TYPE_LABELS[d.disasterType] : "재난 종류 미선택"}
                  {d.disasterDate ? ` · 재난 발생일 ${d.disasterDate}` : ""}
                </p>
                <div className="flex items-center justify-between gap-3">
                  <span>재해손실재산가액</span>
                  <span className={AMT}>{formatKRW(d.lossValue)}</span>
                </div>
                {d.cappedLossValue !== d.lossValue && (
                  <div className="flex items-center justify-between gap-3">
                    <span>제한 후 재해손실재산가액</span>
                    <span className={AMT}>{formatKRW(d.cappedLossValue)}</span>
                  </div>
                )}
                {d.compensatedValue > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <span>보전 가능 금액</span>
                    <span className={AMT}>- {formatKRW(d.compensatedValue)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 font-semibold">
                  <span>공제액</span>
                  <span className={AMT}>{formatKRW(d.netDeduction)}</span>
                </div>
                {note && <p className="text-amber-700 dark:text-amber-300">{note}</p>}
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-rose-200/70 pt-2 text-xs font-semibold dark:border-rose-800/60">
          <span>과세표준에서 뺀 재해손실공제 합계{specialApplied > 0 && ordinaryApplied > 0 ? " (일반분 ㉛ + 특례분 ㉓)" : ""}</span>
          <span data-testid="gift-disaster-loss-detail-total" className={AMT}>{formatKRW(ordinaryApplied + specialApplied)}</span>
        </div>
        {capped && (
          <p className="text-caption text-amber-700 dark:text-amber-300">
            재산별 공제액의 합이 그 신고서의 남은 금액(일반분은 과세가액 − 증여재산공제, 특례분은 한도 안 과세가액 − 특례 공제)을 넘어, 그 잔액까지만 공제했습니다.
          </p>
        )}
      </ToneCard>
    </div>
  );
}
