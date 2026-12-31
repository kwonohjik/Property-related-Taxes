"use client";

/**
 * DeductionLimitDetailCard — ⑥ §24 종합한도 펼침
 * 소비: result.deductionDetail.deductionLimitDetail
 * - 항상 표시 (공제>0 시), wasCapped=true 시 한도초과 강조
 * - 기존 DeductionLimitNoticeCard 통합 (wasCapped=false 시도 산식 표시)
 */

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { DeductionLimitCeilingDetail } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import { specialAggregationCitation } from "@/lib/tax-engine/special-treatment-citation";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { DetailTable, DetailRow, SubTotalRow, ExpandButton, PrintExpandable } from "./shared";

interface Props {
  detail?: DeductionLimitCeilingDetail;
  rawTotalDeduction?: number;
  /** Row 트리거 없이 단독 섹션으로 사용 시 true */
  standalone?: boolean;
  /** 상속개시일 — 특례 증여 조항 항 번호 연혁(비면 현행) */
  deathDate?: string;
}

export function DeductionLimitDetailCard({ detail, rawTotalDeduction, standalone, deathDate }: Props) {
  const [open, setOpen] = useState(false);

  if (!detail) return null;

  const raw = rawTotalDeduction ?? detail.rawTotalDeduction;

  if (standalone) {
    // 단독 카드 모드 (헤더 행 없이 바로 표)
    return (
      <DeductionLimitContent detail={detail} raw={raw} deathDate={deathDate} />
    );
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm">§24 종합한도</span>
        <span className="flex items-center gap-1">
          <span className="font-mono tabular-nums text-sm">
            {formatKRW(detail.limitedDeduction)}
          </span>
          <ExpandButton expanded={open} onClick={() => setOpen((v) => !v)} />
        </span>
      </div>

      <PrintExpandable open={open}>
        <DeductionLimitContent detail={detail} raw={raw} deathDate={deathDate} />
      </PrintExpandable>
    </>
  );
}

function DeductionLimitContent({
  detail,
  raw,
  deathDate,
}: {
  detail: DeductionLimitCeilingDetail;
  raw: number | undefined;
  deathDate?: string;
}) {
  return (
    <DetailTable>
      {/* ㉯ 한도 산정 4행 */}
      <div className="px-3 py-1 text-caption font-semibold text-muted-foreground bg-muted/30">
        ㉯ §24 한도 산정
      </div>
      <DetailRow
        label="상속세 과세가액"
        value={formatKRW(detail.taxableEstateValue)}
      />
      {detail.legateeAmountNonHeir > 0 && (
        <DetailRow
          label="(−) 상속인 외 유증액 (§24 1호)"
          value={`− ${formatKRW(detail.legateeAmountNonHeir)}`}
          indent
          muted
          deduction
        />
      )}
      {/* 같은 `heirWaiverAmount`를 라벨만 바꿔 «두 번» 차감하는 것처럼 그리던 행 하나를 제거했다
          — 엔진은 이 값을 ceiling에서 한 번만 뺀다. 사용자에겐 산식과 한도가 안 맞아 보였다. (IG-077) */}
      {detail.heirWaiverAmount > 0 && (
        <DetailRow
          label="(−) 선순위 상속인의 상속포기로 후순위가 받은 재산 (§24 2호)"
          value={`− ${formatKRW(detail.heirWaiverAmount)}`}
          indent
          muted
          deduction
        />
      )}
      {detail.totalPriorGiftAmount > 0 && (
        <>
          <DetailRow
            label="사전증여 합산가액 (§24 3호)"
            value={formatKRW(detail.totalPriorGiftAmount)}
            indent
            muted
          />
          {detail.priorGiftDeductionTotal > 0 && (
            <DetailRow
              label={`(−) 증여재산공제 등(${GIFT.GIFT_DEDUCTION}·${GIFT.MARRIAGE_DEDUCTION}·${GIFT.DISASTER_DEDUCTION})`}
              value={`− ${formatKRW(detail.priorGiftDeductionTotal)}`}
              indent
              muted
              deduction
            />
          )}
          {detail.disasterLossDeduction > 0 && (
            <DetailRow
              label="(−) 재해손실공제"
              value={`− ${formatKRW(detail.disasterLossDeduction)}`}
              indent
              muted
              deduction
            />
          )}
          <DetailRow
            label={
              detail.priorGiftSkippedByProviso
                ? "사전증여 순 차감액 — 과세가액이 5억원 이하라 빼지 않습니다 (§24 단서)"
                : "사전증여 순 차감액"
            }
            value={`− ${formatKRW(detail.netPriorGiftDeducted)}`}
            indent
            muted
            deduction
          />
        </>
      )}
      {(detail.specialPriorGiftExcluded ?? 0) > 0 && (
        <DetailRow
          label={`창업자금·가업승계 특례 증여 — 과세가액에는 가산, §24 3호에서는 제외 (${specialAggregationCitation(deathDate)})`}
          value={formatKRW(detail.specialPriorGiftExcluded ?? 0)}
          indent
          muted
        />
      )}
      <SubTotalRow
        label="§24 한도"
        value={formatKRW(detail.ceiling)}
      />

      {/* ㉮ 한도 적용 */}
      <div className="px-3 py-1 text-caption font-semibold text-muted-foreground bg-muted/30">
        ㉮ 한도 적용
      </div>
      {raw !== undefined && (
        <DetailRow
          label="공제 신청 합계"
          value={formatKRW(raw)}
        />
      )}
      <DetailRow
        label="§24 한도"
        value={formatKRW(detail.ceiling)}
        muted
      />
      <SubTotalRow
        label={`공제합계와 §24 한도 중 작은 금액${detail.wasCapped ? " — 한도 초과 적용" : ""}`}
        value={formatKRW(detail.limitedDeduction)}
        tone={detail.wasCapped ? "amber" : "blue"}
      />

      {/* 한도 초과 강조 */}
      {detail.wasCapped && (
        <div className="px-3 py-2 text-caption text-amber-700 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/20">
          한도 초과 — 공제 제한: 신청액 {formatKRW(raw ?? 0)} 중{" "}
          {formatKRW((raw ?? 0) - detail.limitedDeduction)} 미적용
        </div>
      )}
    </DetailTable>
  );
}
