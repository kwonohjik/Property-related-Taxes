"use client";

/**
 * CohabitDeductionDetailCard — ⑤ 동거주택공제 펼침 (§23의2)
 * 소비: result.deductionDetail.cohabitDeductionDetail
 *
 * Phase 2 (2026-06-07): cohabitYears echo 표시 + meetsRequirement=false 경고
 * Phase 3 (2026-06-07): ancillaryLandLimitReduction 표시 (>0 차감 / =0 한도 이내)
 * Phase 4 (2026-06-07): reasonBreakdown 내역 표 + usedLegacyFallback 안내
 */

import { useState } from "react";
import { Fragment } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { CohabitDeductionDetail } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { CohabitHeirJudgment } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { CohabitYearsResult } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { CohabitReasonBreakdown } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import { COHABIT_EFFECT_LABEL } from "@/lib/calc/cohabit-reason-labels";
import { COHABIT_REASON_NAME } from "@/lib/calc/cohabit-reason-labels";
import { formatCohabitPeriod } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { cohabitHeirDisplayName } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { DetailTable, DetailRow, SubTotalRow, ExpandButton, PrintExpandable } from "./shared";

// ============================================================
// Props
// ============================================================

interface Props {
  detail?: CohabitDeductionDetail;
  triggerLabel: string;
  triggerValue: string;
}

// ============================================================
// 메인 컴포넌트
// ============================================================

// ============================================================
// isExcluded 배지 라벨
// ============================================================

const EXCLUSION_REASON_LABEL: Record<
  NonNullable<CohabitDeductionDetail["exclusionReason"]>,
  string
> = {
  one_plus_one_right: "1+1 입주권 미적용",
  sale_right: "분양권 미적용",
  under_ten_years: "동거 10년 미충족 미적용",
  share_missing: "지분 미입력 미적용",
  no_qualified_share: "요건 충족 지분 없음",
};

/** 상속인별 요건 판정 결과 문구 */
function judgmentLabel(j: CohabitHeirJudgment): string {
  if (j.qualified) return "요건 충족";
  if (j.failReason === "relation") return "관계 비대상";
  if (j.failReason === "not_cohabitant") return "동거 미선언";
  return `동거 ${formatCohabitPeriod(j.cohabitYears?.effectiveYears ?? 0, j.cohabitYears?.effectiveMonths)}(10년 미달)`;
}

/** 사유 1건의 날수와 처리 — 「세는 기간 밖」은 동거 전·미성년 기간·동거가 끊기기 전에만 겹치는 경우다 */
function reasonValue(rb: CohabitReasonBreakdown, savedBeforeDayCount: boolean): string {
  if (rb.clampedStartDate >= rb.clampedEndDate) return "세는 기간 밖";
  // 옛 저장 결과 — 그때는 인정되지 않는 사유와 1년 미만 요양을 빼지도 끊지도 않았다. 저장된 숫자와 맞게 적는다
  if (savedBeforeDayCount && rb.clampedDays === 0 && rb.effect !== "included") return "저장 당시 빼지 않음 (다시 계산 필요)";
  return rb.clampedDays > 0 ? `${COHABIT_EFFECT_LABEL[rb.effect]} ${rb.clampedDays.toLocaleString("ko-KR")}일` : COHABIT_EFFECT_LABEL[rb.effect];
}

/** 상속인별 판정 행 — 이름(·분배액)과 판정 결과, 동거연수 내역 */
function HeirJudgmentRows({ detail }: { detail: CohabitDeductionDetail }) {
  const withShare = detail.allocationTotal !== undefined;
  return (
    <>
      {(detail.heirJudgments ?? []).map((j, i) => (
        <Fragment key={`${j.heirId}-${i}`}>
          <DetailRow
            label={`${cohabitHeirDisplayName(j)}${withShare ? ` — 분배액 ${formatKRW(j.allocationAmount)}` : ""}`}
            value={judgmentLabel(j)}
          />
          {j.cohabitYears && <CohabitYearsRows cy={j.cohabitYears} />}
        </Fragment>
      ))}
    </>
  );
}

export function CohabitDeductionDetailCard({ detail, triggerLabel, triggerValue }: Props) {
  const [open, setOpen] = useState(false);

  // 옛 저장 결과는 단일 cohabitYears, 새 결과는 상속인별 heirJudgments
  const cy = detail?.cohabitYears;
  const judgments = detail?.heirJudgments;
  const isExcluded = detail?.isExcluded === true;
  const exclusionReason = detail?.exclusionReason;
  const someUnderTen = judgments?.some((j) => j.failReason === "under_ten_years") ?? false;
  const someRestarted = judgments?.some((j) => j.cohabitYears?.restartDate !== undefined) ?? false;

  return (
    <>
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm">{triggerLabel}</span>
        <span className="flex items-center gap-1">
          {/* isExcluded 미적용 배지 (1+1 입주권 / 분양권) */}
          {isExcluded && exclusionReason && (
            <span
              className="text-micro font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-700 rounded px-1.5 py-0.5"
              data-testid="cohabit-excluded-badge"
            >
              {EXCLUSION_REASON_LABEL[exclusionReason]}
            </span>
          )}
          {/* meetsRequirement=false 경고 배지 */}
          {!isExcluded && !judgments && cy && !cy.meetsRequirement && (
            <span
              className="text-micro font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-700 rounded px-1.5 py-0.5"
              data-testid="cohabit-years-warning-badge"
            >
              동거 {cy.effectiveYears}년 (10년 미달)
            </span>
          )}
          {!isExcluded && someUnderTen && (
            <span
              className="text-micro font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-700 rounded px-1.5 py-0.5"
              data-testid="cohabit-years-warning-badge"
            >
              일부 상속인 동거 10년 미달
            </span>
          )}
          {!isExcluded && someRestarted && (
            <span
              className="text-micro font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded px-1.5 py-0.5"
              data-testid="cohabit-restart-badge"
            >
              동거 단절 뒤 다시 셈
            </span>
          )}
          <span className="font-mono text-sm">{triggerValue}</span>
          {detail && <ExpandButton expanded={open} onClick={() => setOpen((v) => !v)} />}
        </span>
      </div>

      {/* 미적용 상세 — isExcluded=true 시 산식 대신 사유 행만 표시 */}
      {detail && isExcluded && (
        <PrintExpandable open={open}>
        <DetailTable>
          <DetailRow
            label={
              exclusionReason === "under_ten_years"
                ? "피상속인과의 동거기간이 10년 미만(미성년 기간 제외)이어서 §23의2 동거주택 상속공제 대상이 아닙니다."
                : exclusionReason === "share_missing"
                  ? "동거주택의 상속인별 지분(협의분할)이 없어 계산하지 않았습니다."
                  : exclusionReason === "no_qualified_share"
                    ? "공제요건을 충족하는 상속인의 지분이 없어 공제액이 0입니다."
                    : `선택 자산 종류(${exclusionReason ? EXCLUSION_REASON_LABEL[exclusionReason] : "미적용"})는 §23의2 동거주택 상속공제 대상이 아닙니다.`
            }
            value="공제 0"
            muted
          />
          {judgments && <HeirJudgmentRows detail={detail} />}
        </DetailTable>
        </PrintExpandable>
      )}

      {/* 직접 입력 — 평가액·공제율을 모른다. 입력한 공제액과 한도만 적는다(N-54) */}
      {detail && !isExcluded && detail.isDirectInput && (
        <PrintExpandable open={open}>
          <DetailTable>
            {judgments && <HeirJudgmentRows detail={detail} />}
            <DetailRow label="직접 입력한 공제액" value={formatKRW(detail.rawDeduction)} />
            <DetailRow label={`${(detail.cap / 100_000_000).toFixed(0)}억 최고한도`} value={formatKRW(detail.cap)} muted />
            <SubTotalRow
              label={`직접 입력한 공제액과 ${(detail.cap / 100_000_000).toFixed(0)}억원 중 작은 금액`}
              value={formatKRW(detail.cappedDeduction)}
              tone="blue"
            />
          </DetailTable>
        </PrintExpandable>
      )}

      {detail && !isExcluded && !detail.isDirectInput && (
        <PrintExpandable open={open}>
        <DetailTable>
          {/* 상속인별 요건 판정(새 결과) · 옛 결과는 단일 동거연수 */}
          {judgments ? <HeirJudgmentRows detail={detail} /> : cy && <CohabitYearsRows cy={cy} />}

          <DetailRow
            label="상속주택가액 (평가액)"
            value={formatKRW(detail.housingValue + (detail.ancillaryLandLimitReduction ?? 0))}
          />
          {/* Phase 3: G4 부수토지 면적한도 — 초과 차감 또는 한도 이내(차감 없음) */}
          {detail.ancillaryLandLimitReduction !== undefined &&
            detail.ancillaryLandLimitReduction > 0 && (
              <DetailRow
                label="(−) 주택부수토지 면적한도 초과 차감 (소득세 시행령 §154⑦)"
                value={`− ${formatKRW(detail.ancillaryLandLimitReduction)}`}
                indent
                muted
                deduction
              />
            )}
          {detail.ancillaryLandLimitReduction === 0 && (
            <DetailRow
              label="주택부수토지 면적 한도 이내 (소득세 시행령 §154⑦)"
              value="차감 없음"
              indent
              muted
            />
          )}
          {detail.securedDebt > 0 && (
            <DetailRow
              label="(−) 담보된 피상속인 채무 (§23의2 ①)"
              value={`− ${formatKRW(detail.securedDebt)}`}
              indent
              muted
              deduction
            />
          )}
          {(detail.leaseDepositDeducted ?? 0) > 0 && (
            <DetailRow
              label="(−) 임대보증금·전세금 (담보된 채무로 보아 입력한 금액)"
              value={`− ${formatKRW(detail.leaseDepositDeducted!)}`}
              indent
              muted
              deduction
            />
          )}
          <SubTotalRow
            label="공제 기준액"
            value={formatKRW(detail.base)}
          />
          {detail.qualifiedBase !== undefined && (
            <>
              <DetailRow
                label={`× 요건 충족 분배액 ${formatKRW(detail.qualifiedAllocationTotal ?? 0)}을 동거주택 분배액 합계 ${formatKRW(detail.allocationTotal ?? 0)}로 나눈 비율`}
                value=""
                indent
                muted
              />
              <SubTotalRow
                label="공제요건을 충족하는 상속인의 지분 상당액"
                value={formatKRW(detail.qualifiedBase)}
              />
            </>
          )}
          <DetailRow
            label={`공제율 ${(detail.rate * 100).toFixed(0)}%`}
            value={formatKRW(detail.rawDeduction)}
          />
          <DetailRow
            label={`${(detail.cap / 100_000_000).toFixed(0)}억 최고한도`}
            value={formatKRW(detail.cap)}
            muted
          />
          <SubTotalRow
            label={`(${detail.qualifiedBase !== undefined ? "지분 상당액" : "공제 기준액"} × ${(detail.rate * 100).toFixed(0)}%)와 ${(detail.cap / 100_000_000).toFixed(0)}억원 중 작은 금액`}
            value={formatKRW(detail.cappedDeduction)}
            tone="blue"
          />
        </DetailTable>
        </PrintExpandable>
      )}
    </>
  );
}

/** §23의2①1호 동거연수 내역 행 (미성년·부득이 사유 제외 → 유효 동거연수·경고) */
function CohabitYearsRows({ cy }: { cy: CohabitYearsResult }) {
  return (
    <>
      <DetailRow
        label={cy.restartDate ? `동거가 끊긴 뒤 다시 함께 산 기간 (${cy.restartDate}부터)` : "동거 시작일부터 상속개시일까지"}
        value={formatCohabitPeriod(cy.rawYears, cy.rawMonths)}
      />
      {cy.minorYearsDeducted > 0 && (
        <DetailRow
          label="(−) 미성년자 기간 제외 (§23의2①1호, 2016~)"
          value={`− ${cy.minorYearsDeducted}년`}
          indent
          muted
          deduction
        />
      )}

      {/* Phase 4: reasonBreakdown 내역 표 */}
      {cy.reasonBreakdown.length > 0 && (
        <>
          <DetailRow
            label="함께 살지 못한 기간 (§23의2②)"
            value=""
            muted
          />
          {cy.reasonBreakdown.map((rb, i) => (
            <DetailRow
              key={i}
              label={`  ${COHABIT_REASON_NAME[rb.type]} (${rb.inputStartDate} ~ ${rb.inputEndDate})`}
              value={reasonValue(rb, cy.reasonExcludedDays === undefined)}
              indent
              muted
            />
          ))}
        </>
      )}

      {(cy.reasonExcludedDays ?? 0) > 0 && (
        <DetailRow
          label="(−) §23의2② 부득이 사유 제외 합계 (겹치는 기간은 한 번)"
          value={`− ${cy.reasonExcludedDays!.toLocaleString("ko-KR")}일`}
          indent
          muted
          deduction
        />
      )}
      {cy.reasonExcludedYears > 0 && (
        <DetailRow
          label={cy.usedLegacyFallback ? "(−) 부득이 사유 제외 (수동 입력값)" : "(−) §23의2② 부득이 사유 제외 합계"}
          value={`− ${cy.reasonExcludedYears}년`}
          indent
          muted
          deduction
        />
      )}

      <SubTotalRow
        label="유효 동거기간"
        value={formatCohabitPeriod(cy.effectiveYears, cy.effectiveMonths)}
        tone={cy.meetsRequirement ? "blue" : "amber"}
      />

      {!cy.meetsRequirement && (
        <DetailRow
          label="⚠ 10년 미달 — 요건 충족 여부 확인 필요"
          value=""
          muted
        />
      )}
      {cy.hasReconstructionLeaseNote && (
        <DetailRow
          label="재건축 기간 전세를 동거기간에 산입 (재산세과-248, 2012.7.4. — 확인 필요)"
          value=""
          muted
        />
      )}
      {cy.usedLegacyFallback && (
        <DetailRow
          label="(참고) 구 수동 입력값 사용 — 사유별 입력으로 갱신 권장"
          value=""
          muted
        />
      )}
    </>
  );
}
