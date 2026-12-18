"use client";

/**
 * CohabitDeductionDetailCard — ⑤ 동거주택공제 펼침 (§23의2)
 * 소비: result.deductionDetail.cohabitDeductionDetail
 *
 * Phase 2 (2026-06-07): cohabitYears echo 표시 + meetsRequirement=false 경고
 * Phase 3 (2026-06-07): ancillaryLandLimitReduction 표시 (>0 차감 / =0 한도 이내)
 * Phase 4 (2026-06-07): reasonBreakdown 내역 표 + 경고 배지 3종 + usedLegacyFallback 안내
 */

import { useState } from "react";
import { Fragment } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { CohabitDeductionDetail } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { CohabitHeirJudgment } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { CohabitYearsResult } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { CohabitReasonType } from "@/lib/tax-engine/types/inheritance-gift.types";
import { cohabitHeirDisplayName } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { DetailTable, DetailRow, SubTotalRow, ExpandButton, PrintExpandable } from "./shared";

// ============================================================
// 사유 유형 한국어 라벨 (결과 카드 전용 — CohabitReasonList와 동일 정의)
// ============================================================

const REASON_LABEL: Record<CohabitReasonType, string> = {
  conscription: "징집·소집",
  schooling: "취학 (고교·국내대학)",
  work: "근무상 형편",
  medical: "질병 요양 1년 이상",
  reconstruction_lease: "재건축 전세 (산입)",
  overseas_grad: "국외 대학원 (불인정)",
};

const EFFECT_LABEL: Record<"excluded" | "included" | "not_recognized", string> = {
  excluded: "제외(−)",
  included: "산입(+)",
  not_recognized: "불인정",
};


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
  return `동거 ${j.cohabitYears?.effectiveYears ?? 0}년(10년 미달)`;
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
  const someOverseas = judgments
    ? judgments.some((j) => j.cohabitYears?.hasOverseasGradWarning)
    : cy?.hasOverseasGradWarning === true;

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
          {/* hasOverseasGradWarning 배지 */}
          {!isExcluded && someOverseas && (
            <span
              className="text-micro font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded px-1.5 py-0.5"
              data-testid="cohabit-overseas-warning-badge"
            >
              국외대학원 불인정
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

      {detail && !isExcluded && (
        <PrintExpandable open={open}>
        <DetailTable>
          {/* 상속인별 요건 판정(새 결과) · 옛 결과는 단일 동거연수 */}
          {judgments ? <HeirJudgmentRows detail={detail} /> : cy && <CohabitYearsRows cy={cy} />}

          <DetailRow
            label="상속주택가액 (평가액)"
            value={formatKRW(detail.housingValue)}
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
        label="동거 시작일 기준 산입 연수"
        value={`${cy.rawYears}년`}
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
            label="§23의2② 부득이한 사유 내역"
            value=""
            muted
          />
          {cy.reasonBreakdown.map((rb, i) => {
            const daysLabel =
              rb.clampedDays > 0
                ? `${rb.clampedDays}일`
                : "동거기간 외";
            return (
              <DetailRow
                key={i}
                label={`  ${REASON_LABEL[rb.type]} (${rb.inputStartDate} ~ ${rb.inputEndDate})`}
                value={`${EFFECT_LABEL[rb.effect]} ${daysLabel}`}
                indent
                muted
              />
            );
          })}
        </>
      )}

      {cy.reasonExcludedYears > 0 && (
        <DetailRow
          label={
            cy.usedLegacyFallback
              ? "(−) 부득이 사유 제외 (수동 입력값)"
              : "(−) §23의2② 부득이 사유 제외 합계"
          }
          value={`− ${cy.reasonExcludedYears}년`}
          indent
          muted
          deduction
        />
      )}

      <SubTotalRow
        label="유효 동거연수"
        value={`${cy.effectiveYears}년`}
        tone={cy.meetsRequirement ? "blue" : "amber"}
      />

      {/* 경고 3종 */}
      {!cy.meetsRequirement && (
        <DetailRow
          label="⚠ 10년 미달 — 요건 충족 여부 확인 필요"
          value=""
          muted
        />
      )}
      {cy.hasOverseasGradWarning && (
        <DetailRow
          label="⚠ 국외 대학원은 부득이한 사유 미해당 (재조세-434) — 계속성 단절 주의"
          value=""
          muted
        />
      )}
      {cy.hasMedicalUnder1YWarning && (
        <DetailRow
          label="⚠ 1년 미만 질병 요양은 인정 제외 (시행규칙 §9의2①3호)"
          value=""
          muted
        />
      )}
      {cy.hasReconstructionLeaseNote && (
        <DetailRow
          label="재건축 전세 기간 동거기간 산입 (국세청 재산-248)"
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
