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
 * 분자에 사전증여분이 있으면 「확인 필요」를 단다 — §27 본문 괄호(사전증여 포함)대로 계산하지만 국세청 서면4팀-1447(2008.6.17.)은
 * 분자에서 사전증여를 뺀다고 회신했다(사용자 결정 2026-12-16: 문언 유지 + 표기).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";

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
  // 대습상속 배제 행(§27 단서 — 할증 0)은 해석이 갈려도 결과가 같아 표기하지 않는다
  const hasPriorGiftInNumerator =
    detail.prorationActive && detail.rows.some((r) => !r.excludedBySubstitution && (r.priorGiftPart ?? 0) > 0);

  return (
    <div data-testid="generation-skip-formula-rows">
      {/* §27 공통 산식 설명 — prorationActive 분기 */}
      <div className="px-3 py-2 text-caption text-rose-700 dark:text-rose-300/80 bg-rose-50/60 dark:bg-rose-950/20 border-b border-border">
        <span className="font-semibold">§27 산식 </span>
        {detail.prorationActive ? (
          <>
            할증 = 산출세액 ×{" "}
            <Frac top="유증·상속분 + §13 내 사전증여" bottom="과세가액 − 상속인·수유자가 아닌 자가 받은 사전증여" /> ×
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

      {hasPriorGiftInNumerator && (
        <div data-testid="generation-skip-prior-gift-note" className="px-3 py-2 border-b border-border">
          <ToneCard tone="amber">
            <p className="text-xs">
              분자에 그 사람이 받은 사전증여를 넣었습니다 — 상증법 §27 본문 괄호(「상속재산에 가산한 증여재산 중 상속인이나 수유자가 받은
              증여재산을 포함한다」)에 따른 계산입니다. 국세청 서면4팀-1447(2008.6.17.)은 분자에서 사전증여를 빼는 것으로 회신해 결과가
              다릅니다 — 확인 필요.
            </p>
          </ToneCard>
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
          const ratePct = (row.rate * 100).toFixed(0);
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
                      <Frac top={formatKRW(row.numerator)} bottom={formatKRW(detail.denominator)} /> × {ratePct}%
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
