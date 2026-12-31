"use client";

/**
 * SpouseDeductionDetailCard — ③ 배우자공제 펼침 (§19)
 * 소비: result.deductionDetail.spouseDeductionDetail
 * - legalShareTable 있으면 7행 표
 * - 실제상속액: actualAmountTable(협의분할) · defaultActualAmountTable(나눈 것이 없을 때) · 둘 다 없고
 *   typedActualAmount만 있으면 직접 입력한 금액 한 줄
 * - Max[Min] 산식
 */

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { SpouseDeductionDetail } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import { DetailTable, DetailRow, SubTotalRow, ExpandButton, PrintExpandable } from "./shared";

interface Props {
  detail?: SpouseDeductionDetail;
  triggerLabel: string;
  triggerValue: string;
}

export function SpouseDeductionDetailCard({ detail, triggerLabel, triggerValue }: Props) {
  const [open, setOpen] = useState(false);
  const undivided = detail?.actualAmountTable?.undivided;
  const split = detail?.actualAmountTable;
  const overDeducted =
    split !== undefined &&
    split.spouseEstateValue - split.spouseDebtDeducted - split.spouseExemptDeducted + (undivided?.spouseShare ?? 0) < 0;
  const typedOnly =
    detail?.typedActualAmount !== undefined && !detail.actualAmountTable && !detail.defaultActualAmountTable;
  // 산식 문장에는 30억 한도를 적용하기 전 값을 쓴다 — *Capped를 쓰면 위 표와 다른 금액이 된다
  const legalShare = detail?.legalShareTable?.legalShare ?? detail?.legalShareCapped ?? 0;
  const actualAmount =
    detail?.actualAmountTable?.actualAmount ??
    detail?.defaultActualAmountTable?.actualAmount ??
    detail?.typedActualAmount ??
    detail?.actualAmountCapped ??
    0;
  // 법정상속분 표가 없으면 한도 적용 전 값이 detail에 없어, 한도에 걸린 값임을 적는다
  const cappedNote =
    detail && !detail.legalShareTable && detail.legalShareCapped === detail.capAmount ? " (30억 한도 적용)" : "";

  return (
    <>
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm">{triggerLabel}</span>
        <span className="flex items-center gap-1">
          <span className="font-mono text-sm">{triggerValue}</span>
          {detail && detail.deduction > 0 && (
            <ExpandButton expanded={open} onClick={() => setOpen((v) => !v)} />
          )}
        </span>
      </div>

      {detail && (
        <PrintExpandable open={open}>
        <DetailTable>
          {/* ㉮ 법정상속분 산정 (7행 — legalShareTable 있을 때만) */}
          {detail.legalShareTable && (
            <>
              <div className="px-3 py-1 text-caption font-semibold text-muted-foreground bg-muted/30">
                ㉮ 법정상속분 산정 (§19 ①1호)
              </div>
              <DetailRow
                label="총상속재산가액"
                value={formatKRW(detail.legalShareTable.grossPlusPresumed)}
              />
              <DetailRow
                label="(+) 사전증여 합산가액"
                value={`+ ${formatKRW(detail.legalShareTable.heirPriorGiftAdded)}`}
                indent
                muted
              />
              <DetailRow
                label="(−) 상속인 외 유증·증여액"
                value={`− ${formatKRW(detail.legalShareTable.legateeNonHeirDeducted)}`}
                indent
                muted
                deduction
              />
              <DetailRow
                label="(−) 채무·공과금"
                value={`− ${formatKRW(detail.legalShareTable.debtDeducted)}`}
                indent
                muted
                deduction
              />
              <DetailRow
                label="(−) 비과세·공익출연"
                value={`− ${formatKRW(detail.legalShareTable.exemptDeducted)}`}
                indent
                muted
                deduction
              />
              <SubTotalRow
                label="분자 (상속재산가액 기준)"
                value={formatKRW(detail.legalShareTable.numerator)}
              />
              <DetailRow
                label={`배우자 법정지분 (× ${(detail.legalShareTable.spouseRatio * 100).toFixed(4)}%)`}
                value={formatKRW(detail.legalShareTable.spouseLegalShareRaw)}
              />
              {detail.legalShareTable.spouseGiftTaxBaseDeducted > 0 && (
                <DetailRow
                  label="(−) 배우자 사전증여 과세표준"
                  value={`− ${formatKRW(detail.legalShareTable.spouseGiftTaxBaseDeducted)}`}
                  indent
                  muted
                  deduction
                />
              )}
              <SubTotalRow
                label="배우자 법정상속분"
                value={formatKRW(detail.legalShareTable.legalShare)}
                tone="blue"
              />
            </>
          )}

          {/* legalShareTable 없는 단순 케이스 */}
          {!detail.legalShareTable && (
            <DetailRow
              label={`배우자 법정상속분 (단순 케이스)${cappedNote}`}
              value={formatKRW(detail.legalShareCapped)}
            />
          )}

          {/* ㉯ 실제상속액 (actualAmountTable 있을 때만) */}
          {detail.actualAmountTable && (
            <>
              <div className="px-3 py-1 text-caption font-semibold text-muted-foreground bg-muted/30">
                ㉯ 실제상속액 (집행기준 19-17-1)
              </div>
              <DetailRow
                label="배우자 귀속 상속재산가액"
                value={formatKRW(detail.actualAmountTable.spouseEstateValue)}
              />
              {detail.actualAmountTable.spouseDebtDeducted > 0 && (
                <DetailRow
                  label="(−) 배우자 승계 채무"
                  value={`− ${formatKRW(detail.actualAmountTable.spouseDebtDeducted)}`}
                  indent
                  muted
                  deduction
                />
              )}
              {detail.actualAmountTable.spouseExemptDeducted > 0 && (
                <DetailRow
                  label="(−) 배우자 비과세·불산입 재산"
                  value={`− ${formatKRW(detail.actualAmountTable.spouseExemptDeducted)}`}
                  indent
                  muted
                  deduction
                />
              )}
              {undivided && (
                <>
                  <DetailRow
                    label={`${undivided.spouseShare < 0 ? "(−)" : "(+)"} 나누지 않은 몫 × 법정상속분 ${(undivided.spouseRatio * 100).toFixed(4)}%`}
                    value={`${undivided.spouseShare < 0 ? "−" : "+"} ${formatKRW(Math.abs(undivided.spouseShare))}`}
                    indent
                    muted
                    deduction={undivided.spouseShare < 0}
                  />
                  <p className="px-3 py-1 text-caption text-muted-foreground">
                    나누지 않은 몫 = 재산 {formatKRW(undivided.estateValue)}
                    {undivided.legateeDeducted > 0 && ` − 상속인 외 유증 ${formatKRW(undivided.legateeDeducted)}`}
                    {undivided.debt > 0 && ` − 채무·공과금 ${formatKRW(undivided.debt)}`}
                    {undivided.exempt > 0 && ` − 비과세·불산입 ${formatKRW(undivided.exempt)}`}
                    {" "}(받은 사람을 고르지 않은 것)
                  </p>
                </>
              )}
              <SubTotalRow
                label={overDeducted ? "배우자 실제상속액 (빼는 금액이 더 많아 0원)" : "배우자 실제상속액"}
                value={formatKRW(detail.actualAmountTable.actualAmount)}
                tone="blue"
              />
            </>
          )}

          {/* ㉯ 실제상속액 기본값 — 실제 상속액 칸을 비웠을 때 */}
          {detail.defaultActualAmountTable && (
            <div data-testid="spouse-default-actual-amount" className="divide-y divide-border">
              <div className="px-3 py-1 text-caption font-semibold text-muted-foreground bg-muted/30">
                ㉯ 실제상속액 (집행기준 19-17-1) — 미입력, 법정상속분대로 나눈 금액
              </div>
              <DetailRow
                label="상속재산가액 (추정상속재산·사전증여 제외)"
                value={formatKRW(detail.defaultActualAmountTable.estateValue)}
              />
              {detail.defaultActualAmountTable.legateeNonHeirDeducted > 0 && (
                <DetailRow
                  label="(−) 상속인 외 유증"
                  value={`− ${formatKRW(detail.defaultActualAmountTable.legateeNonHeirDeducted)}`}
                  indent
                  muted
                  deduction
                />
              )}
              {detail.defaultActualAmountTable.debtDeducted > 0 && (
                <DetailRow
                  label="(−) 채무·공과금"
                  value={`− ${formatKRW(detail.defaultActualAmountTable.debtDeducted)}`}
                  indent
                  muted
                  deduction
                />
              )}
              {detail.defaultActualAmountTable.exemptDeducted > 0 && (
                <DetailRow
                  label="(−) 비과세·공익출연"
                  value={`− ${formatKRW(detail.defaultActualAmountTable.exemptDeducted)}`}
                  indent
                  muted
                  deduction
                />
              )}
              <SubTotalRow
                label={`배우자 실제상속액 (× 법정상속분 ${(detail.defaultActualAmountTable.spouseRatio * 100).toFixed(4)}%)`}
                value={formatKRW(detail.defaultActualAmountTable.actualAmount)}
                tone="blue"
              />
            </div>
          )}

          {/* ㉯ 실제상속액 — 직접 입력한 금액이 자동 산출값과 다를 때 */}
          {typedOnly && (
            <DetailRow
              label="배우자 실제상속액 (직접 입력)"
              value={formatKRW(detail.typedActualAmount ?? 0)}
            />
          )}

          {/* 30억 한도 */}
          <DetailRow
            label="30억 최고한도 (§19 ①2호)"
            value={formatKRW(detail.capAmount)}
          />

          {/* 「가장 작은 금액 → 5억 최소보장」 산식 */}
          <div className="px-3 py-2 text-caption text-muted-foreground bg-muted/10">
            {detail.actualAmountTable || detail.defaultActualAmountTable || typedOnly
              ? `법정상속분 ${formatKRW(legalShare)}${cappedNote} · 실제상속액 ${formatKRW(actualAmount)} · 30억원 중 가장 작은 금액과 5억원 중 큰 금액`
              : `법정상속분 ${formatKRW(legalShare)}${cappedNote}과 30억원 중 작은 금액, 그것과 5억원 중 큰 금액`}
            {detail.floorApplied && (
              <span className="text-amber-700 dark:text-amber-300 ml-1">→ 5억 최소보장 적용 (§19④)</span>
            )}
          </div>

          <SubTotalRow
            label="배우자공제 적용액"
            value={formatKRW(detail.deduction)}
            tone="blue"
          />
        </DetailTable>
        </PrintExpandable>
      )}
    </>
  );
}
