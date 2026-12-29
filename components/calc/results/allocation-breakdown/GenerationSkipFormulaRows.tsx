"use client";

/**
 * GenerationSkipFormulaRows — ⑧ 세대생략 가산액 펼침 내부 §27 수유자별 할증 산식 (상속세 전용)
 *
 * 독립 카드(InheritanceGenerationSkipDetailCard) 폐지 → ComputedTaxDetailCard ⑧ 행 펼침에 통합.
 * DetailTable(divide-y) 컨텍스트 안에서 렌더되므로 행(Fragment)만 반환.
 * 증여세 GenerationSkipSurchargeBreakdownCard(§57)와 도메인이 다르므로 직접 재사용 금지.
 *
 * 분모 = 과세가액 − 상속인·수유자가 아닌 자가 받은 사전증여(`excludedGifts` — 영리법인·수증자 미선택 비상속인 행(사용자 결정 2026-12-16 D1)·
 *   상속인·수유자 아닌 카드(며느리·후순위 형제 등, 2026-12-17)를 고른 행).
 * 「확인 필요」 고지(분자에서 뺀 사전증여·추정상속재산 · 맡은 공과금·장례비·채무)는 엔진 warnings로 나와 「주의 사항」(화면·PDF)이 그린다.
 */
import { Fragment } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { InheritanceGenerationSkipDetail } from "@/lib/tax-engine/types/inheritance-gift.types";
import { DetailRow } from "../deduction-breakdown/shared";
import { Frac } from "../shared/FormulaParts";

// 관계 라벨 fallback — 내부 id 노출 금지 (feedback_no_internal_id_in_result)
const LEGATEE_LABEL = "수유자";

export function GenerationSkipFormulaRows({
  detail,
}: {
  detail: InheritanceGenerationSkipDetail;
}) {
  const multi = detail.rows.length > 1;
  const ratioDenominator = detail.cappedDenominator ?? detail.denominator;

  return (
    <div data-testid="generation-skip-formula-rows">
      {/* §27 공통 산식 설명 — prorationActive 분기 */}
      <div className="px-3 py-2 text-caption text-rose-700 dark:text-rose-300/80 bg-rose-50/60 dark:bg-rose-950/20 border-b border-border">
        <span className="font-semibold">§27 산식 </span>
        {detail.prorationActive ? (
          <>
            할증 = 산출세액 ×{" "}
            <Frac top={`유증·상속분(비과세·불산입 제외)${detail.rows.some((r) => r.presumedPart) ? " + 추정상속재산" : ""}${detail.rows.some((r) => r.burdenPart) ? " − 맡은 공과금·장례비·채무" : ""}`} bottom="과세가액 − 상속인·수유자가 아닌 자가 받은 사전증여" /> ×
            할증율(30% / 미성년+20억초과 40%)
          </>
        ) : (
          "할증 = 산출세액 × 할증율(30% / 미성년+20억초과 40%) — 전부 할증 경로"
        )}
      </div>

      {detail.prorationActive && (detail.excludedGifts ?? 0) > 0 && (
        <div data-testid="generation-skip-denominator-excluded" className="px-3 py-2 text-caption text-muted-foreground border-b border-border">
          분모 {formatKRW(detail.denominator)} = 과세가액 {formatKRW(detail.denominator + (detail.excludedGifts ?? 0))} − 상속인·수유자가
          아닌 자(영리법인·며느리 등 비상속인)가 받은 사전증여 {formatKRW(detail.excludedGifts ?? 0)}
        </div>
      )}

      {detail.cappedDenominator !== undefined && (
        <div data-testid="generation-skip-ratio-capped" className="px-3 py-2 text-caption text-muted-foreground border-b border-border">
          할증 대상 재산 합계 {formatKRW(detail.cappedDenominator)}원이 할증 기준 과세가액 {formatKRW(detail.denominator)}원보다 커서 비율의
          합을 1로 보고, 할증 대상 재산 합계로 나눕니다.
        </div>
      )}

      <div className="divide-y divide-border">
        {detail.rows.map((row, i) => {
          const name = row.heirName?.trim() || LEGATEE_LABEL;
          const prefix = multi ? `${i + 1}. ` : "";
          // §27 단서 대습상속 배제 행 — "0%" 오표시 방지, 전용 표시
          if (row.excludedBySubstitution) {
            return (
              <Fragment key={row.heirId}>
                <DetailRow
                  label={`${prefix}${name} — 대습상속(민법 §1001) §27 단서 배제`}
                  value={formatKRW(0)}
                />
                <DetailRow
                  label="= 세대생략 할증 미적용 (직계비속이나 대습상속)"
                  value=""
                  indent
                  muted
                />
              </Fragment>
            );
          }
          if (row.noInheritedProperty) {
            return (
              <DetailRow
                key={row.heirId}
                label={`${prefix}${name} — 상속받은 재산이 없어 할증 없음 (재산세과-149, 2010.3.10.)`}
                value={formatKRW(0)}
              />
            );
          }
          const ratePct = (row.rate * 100).toFixed(0);
          const parts = [
            row.exemptPart ? `비과세·불산입 재산 ${formatKRW(row.exemptPart)}원을 뺀 금액` : "",
            row.presumedPart ? `추정상속재산 ${formatKRW(row.presumedPart)}원을 넣은 금액` : "",
            row.burdenPart ? `맡은 공과금·장례비·채무 ${formatKRW(row.burdenPart)}원을 뺀 금액` : "",
            row.priorGiftPart
              ? `사전증여 ${formatKRW(row.priorGiftPart)}원은 넣지 않음${row.rate === 0.4 ? "(20억원 판정에는 포함)" : ""}`
              : "",
          ].filter(Boolean);
          const higher = row.rate === 0.4;
          const tag = higher
            ? `${ratePct}%, 미성년+20억 초과`
            : row.isMinor
              ? `${ratePct}%, 미성년`
              : `${ratePct}%`;
          return (
            <Fragment key={row.heirId}>
              <DetailRow
                label={`${prefix}${name} 유증분 할증 (${tag})`}
                value={formatKRW(row.surcharge)}
              />
              {detail.prorationActive ? (
                /* 안분 경로: numerator ÷ denominator 적용 */
                <DetailRow
                  label={
                    <>
                      = 산출세액 {formatKRW(detail.computedTax)} ×{" "}
                      <Frac top={formatKRW(row.numerator)} bottom={formatKRW(ratioDenominator)} /> × {ratePct}%
                    </>
                  }
                  value=""
                  indent
                  muted
                />
              ) : (
                /* 레거시 경로: 전액 할증(안분 미적용) — 분모 미표시로 역검증 불일치 방지 */
                <DetailRow
                  label={`= 산출세액 ${formatKRW(detail.computedTax)} × ${ratePct}% (전부 할증, 안분 미적용)`}
                  value=""
                  indent
                  muted
                />
              )}
              {parts.length > 0 && (
                <DetailRow label={`할증 대상 재산 ${formatKRW(row.numerator)}원 — ${parts.join(" · ")}`} value="" indent muted />
              )}
            </Fragment>
          );
        })}

        {/* 복수 수유자 합계 */}
        {multi && (
          <DetailRow label="합계 세대생략 할증세액" value={formatKRW(detail.total)} />
        )}
      </div>
    </div>
  );
}
