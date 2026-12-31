"use client";

/**
 * RedevelopmentDetailCard — 재개발/재건축 양도 상세 결과 카드 (사례 44)
 *
 * 시행령 §166②1호 안분 결과 3분할 + 합계 표시.
 * - 인가전 분 (§166①1호 인가전양도차익)
 * - 인가후 기존건물분 (§166②1호 안분 — 권리가액 / 분양가)
 * - 청산금 분 (§166②1호 안분 — 청산금 / 분양가, 또는 §166①2호 수령)
 *
 * §164⑦ 단서 발동 여부 배지 (환산 케이스).
 * FilingFormTable 3열 출력과 1:1 매칭.
 *
 * 정책 준수:
 *  - "원" 단위 표기 금지 → 콤마만
 *  - 변수 약어 금지 → 한국어 풀어쓰기
 *  - floor() 표기 금지 → 묵시
 */

import type { RedevelopmentResult } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { SuccessorEstimateFormula } from "./RedevSuccessorEstimateFormula";
import { SuccessorRateLine } from "./RedevSuccessorRate";
import { SuccessorShortTermNote } from "./RedevSuccessorRate";
import type { SuccessorRateEcho } from "./RedevSuccessorRate";
import type { LthdExclusionReason } from "@/lib/tax-engine/legal-codes/transfer";
import { isLthdExclusionClause4Era } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { lthdExclusionLabel } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { TRANSFER_AMENDMENT_2027 } from "@/lib/tax-engine/legal-codes/transfer-amendment-2027";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-house";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { Frac, FLine } from "@/components/calc/results/shared/FormulaParts";
import { formatHighValueThresholdLabel } from "@/lib/tax-engine/one-house/threshold";
import { Rental973Rows, Row, branchRateText, fmt, fmtPct } from "./RedevDetailRow";
import { RedevSec164_8ProvisoDetail } from "./RedevSec164_8ProvisoDetail";
import { RedevRightReceiveBlocks } from "./RedevRightReceiveBlocks";

interface Props {
  detail: RedevelopmentResult;
  /**
   * 양도 대상 subject — "right" 시 입주권 양도 분기 (사례 36).
   * RedevelopmentResult에 echo 필드 없으므로 호출 사이트에서 직접 전달.
   * 미전달 시 "apt" fallback (기존 사례 44~48 회귀 무관).
   */
  subject?: "apt" | "right";
  /**
   * 청산금 방향 — subject="right" 시만 의미. 미전달 시 "pay" fallback.
   * - "pay":     §95② 본문 괄호 안내 카드
   * - "receive": §166①2호 가목·나목 안내 카드 + 가·나목 라벨 분기(보유기간·양도차익 행)
   */
  settlementDirection?: "pay" | "receive";
  /**
   * §95② 장기보유특별공제 **배제 사유** — 엔진 `TransferTaxResult.lthdExclusionReason` 그대로.
   *
   * 배제되면 아래 세 분기의 `lthdRate`가 전부 0이 되는데, 그 상태로는 화면이
   * 「양도차익 × **0%**」로만 보여 **왜 0인지 알 수 없다**. 사유를 함께 받아 배너로 알린다.
   * 라벨은 `LTHD_EXCLUSION_LABEL` 단일 소스(일반 경로 상세명세서와 같은 문구).
   */
  lthdExclusionReason?: LthdExclusionReason;
  /** SR1225-63 — 배제 문구의 연혁(2028.1.1. 이후 §95④) */
  transferDate?: string;
  /** 승계조합원 카드의 적용 세율 — 결과가 실제로 쓴 세율 · 호(SR1225-39) */
  successorRate?: SuccessorRateEcho;
}

/** 개월 수 → 「N년 M개월」 (단위 없는 숫자가 연수인지 월수인지 모호해지는 것을 막는다) */
const fmtMonths = (m: number) => `${Math.floor(m / 12)}년 ${m % 12}개월`;

export function RedevelopmentDetailCard({ detail, subject = "apt", settlementDirection = "pay", lthdExclusionReason, successorRate, transferDate }: Props) {
  const { preApproval, postApprovalExistingHouse, settlement, total, salePriceTotal, valuationMeta, estimatedLumpDeduction, highValueAllocation, lthdResidenceAttribution, successorMemberApplied, successorMemberDetail, oneRightExemptionApplied, oneRightHighValueApplied, aptOneHouseExemptionApplied } = detail;

  // subject="right": 입주권 양도 분기 (사례 36)
  const isRightSubject = subject === "right";
  // 완공APT 청산금 **수령** — 시행령 §166②2호(제1항제2호 가목·나목) 구조. 납부(§166②1호) 문구·행 이름을 쓰지 않는다 (G3-10).
  const isAptReceive = !isRightSubject && !successorMemberApplied && settlementDirection === "receive";
  // 매매 승계 추계(감정가액·매매사례가액·환산) — 산식 행을 방식별 이름·개산공제로 그린다(계획서 redev-successor-apt-estimate Q-1 a)
  const successorEstimate = !!successorMemberDetail?.acquisitionMethod && successorMemberDetail.acquisitionMethod !== "actual";
  // 사례 46 단독 신고 — §166②2호 수령 구조가 아니라 청산금 수령분 하나다(집행기준 100-166-10).
  const isReceiveOnly = isAptReceive && detail.receiveOnlyMode === true;
  // 이월과세 증여세 상당액(「소득세법」 §97의2①3호) — 엔진이 인가 전 분 필요경비에 택일 밖의 독립 항으로 싣는다(청산금 수령은 나목 안분 후 값).
  const preApprovalGiftTax = preApproval.carryoverGiftTaxExpense ?? 0;
  // 완공 APT 동시신고(납부·수령) — 열마다 엔진이 뺀 필요경비를 그린다(없으면 화면 산식이 양도차익과 어긋났다 · 2026-11-12 실측).
  const isAptSplit = !isRightSubject && !successorMemberApplied;
  // 입주권 납부(§166①1호) 2열 — 같은 규약으로 ①·② 열 필요경비를 그린다(R-c08-01 · 수령은 `RedevRightReceiveBlocks`).
  const isRightPaySplit = isRightSubject && !successorMemberApplied;
  // 인가전 분 필요경비에서 증여세 상당액(아래 독립 행)을 뺀 몫 — 개산공제 또는 실비(택일), 수령이면 안분 후 값이다.
  const preApprovalBaseExpense = Math.max(0, (preApproval.expenses ?? 0) - preApprovalGiftTax);

  /**
   * 개산공제(§163⑥) 표시 보조 — **base와 율을 지어내지 않는다** (2026-09-07 대장 재대조 #19·#32).
   *
   * · base는 엔진이 실제로 쓴 값(`valuationMeta.lumpDeductionBase` = 지분 기준시가)을 그대로 쓴다.
   *   100% 기준시가를 적으면 공유지분·미등기에서 산식이 자기 값을 만들지 못한다.
   * · 율은 자산 종류·미등기 여부로 갈리는데(§163⑥ 4호·단서) 카드에는 그 플래그가 없다.
   *   그래서 **실제 두 값에서 역산**해 표기한다 — 하드코딩한 「3%」가 미등기에서 거짓이 되는 것을 막는다.
   * · 「라목값」도 하드코딩이었다. 토지 출자 분기의 base는 가목(개별공시지가)이다.
   */
  const lumpBase = valuationMeta?.lumpDeductionBase;
  const estimatedDeductionRateLabel = (() => {
    if (!lumpBase || !estimatedLumpDeduction) return "개산공제율";
    const pct = (estimatedLumpDeduction / lumpBase) * 100;
    return `${Number(pct.toFixed(2))}%`;
  })();
  const lumpDeductionBaseLabel = (() => {
    const kind = detail.landContribDetail
      ? "취득당시 가목값(개별공시지가)"
      : detail.housingContribDetail
        ? "취득당시 주택공시가격"
        : "취득당시 기준시가";
    return lumpBase ? `${kind} ${lumpBase.toLocaleString("ko-KR")}` : kind;
  })();

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/30 p-4 space-y-3 dark:bg-violet-950/40">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {successorMemberApplied ? (
            <>
              <span className="rounded-full bg-rose-200 px-2 py-0.5 text-micro font-bold text-rose-800">승계조합원</span>
              <h3 className="text-sm font-semibold text-rose-900 dark:text-rose-200">재개발 신축APT 양도 (단순 차감 · 준공일 기산)</h3>
            </>
          ) : isRightSubject ? (
            <>
              <span className="rounded-full bg-violet-200 px-2 py-0.5 text-micro font-bold text-violet-800">시행령 §166①</span>
              <h3 className="text-sm font-semibold text-violet-900 dark:text-violet-200">조합원입주권 양도 (§95② 본문 괄호 + §166①)</h3>
              {oneRightExemptionApplied && !oneRightHighValueApplied && (
                <span className="rounded-full bg-violet-300 px-2 py-0.5 text-micro font-bold text-violet-900">1세대1입주권 비과세</span>
              )}
              {oneRightHighValueApplied && (
                <span className="rounded-full bg-amber-200 px-2 py-0.5 text-micro font-bold text-amber-800">
                  {highValueAllocation ? formatHighValueThresholdLabel(highValueAllocation.nontaxableThreshold) : "고가 기준금액"} 초과 안분
                </span>
              )}
            </>
          ) : (
            <>
              <span className="rounded-full bg-violet-200 px-2 py-0.5 text-micro font-bold text-violet-800">{isReceiveOnly ? REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE : isAptReceive ? "시행령 §166②2호" : "시행령 §166②1호"}</span>
              <h3 className="text-sm font-semibold text-violet-900 dark:text-violet-200">{isReceiveOnly ? "청산금 수령분 단독 신고 양도차익" : "재개발/재건축 양도차익 3분할"}</h3>
            </>
          )}
        </div>
        {/* 단독 신고는 분양가를 계산에 쓰지 않는다(집행기준 100-166-10 — 청산금 ÷ 평가액) */}
        {!successorMemberApplied && !isRightSubject && !isReceiveOnly && salePriceTotal != null && (
          <div className="text-xs text-violet-700 dark:text-violet-300">
            분양가 <span className="font-mono tabular-nums font-semibold">{fmt(salePriceTotal)}</span>
          </div>
        )}
      </div>

      {/* 근거 조문 배지행 (분기별) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {successorMemberApplied ? (
          <LawArticleModal legalBasis="소득세법 시행령 §162 ① 4호" label="시행령 §162①4호" />
        ) : isRightSubject ? (
          <>
            <LawArticleModal legalBasis="소득세법 시행령 §166 ①" label="시행령 §166①" />
            <LawArticleModal legalBasis="소득세법 §95 ②" label="§95② 본문 괄호" />
            <LawArticleModal legalBasis="소득세법 §94 ① 2호" label="§94①2호" />
            <LawArticleModal legalBasis="소득세법 §89 ① 4호" label="§89①4호 가목" />
          </>
        ) : (
          <>
            {isReceiveOnly ? (
              <LawArticleModal legalBasis={REDEVELOPMENT.EVALUATION} label="시행령 §166④1호" />
            ) : isAptReceive ? (
              <LawArticleModal legalBasis="소득세법 시행령 §166 ② 2호" label="시행령 §166②2호" />
            ) : (
              <LawArticleModal legalBasis="소득세법 시행령 §166 ② 1호" label="시행령 §166②1호" />
            )}
            <LawArticleModal legalBasis="소득세법 시행령 §163 ⑥" label="시행령 §163⑥" />
            <LawArticleModal legalBasis="소득세법 §95 ③" label="§95③" />
            <LawArticleModal legalBasis="소득세법 시행령 §160" label="시행령 §160" />
          </>
        )}
      </div>

      {/* §95② 장기보유특별공제 배제 — 세 분기가 모두 0이 된 **이유**를 알린다 */}
      {lthdExclusionReason && (
        <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 p-3 text-caption text-amber-900 dark:text-amber-200 space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-micro font-bold text-amber-800">{isLthdExclusionClause4Era(transferDate) ? TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION : "§95② 본문 괄호"}</span>
            <span className="font-semibold">장기보유특별공제 배제</span>
          </div>
          <p>{lthdExclusionLabel(lthdExclusionReason, transferDate)}</p>
          <p className="text-amber-800 dark:text-amber-200">
            아래 세 분기(인가전 분 · 인가후 기존건물분 · 청산금 분)의 공제율이 모두 0%로 표시되는 것은
            이 배제 때문입니다. 보유기간이 짧아서가 아닙니다.
          </p>
        </div>
      )}

      {/* 사례 36 — 1세대1입주권 비과세 배지 + 안내 */}
      {isRightSubject && oneRightExemptionApplied && !oneRightHighValueApplied && (
        <div className="rounded-md bg-violet-100/70 border border-violet-300 p-3 text-caption text-violet-900 space-y-1 dark:text-violet-200 dark:bg-violet-900/40">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-violet-300 px-2 py-0.5 text-micro font-bold text-violet-900">§89①4호 가목</span>
            <span className="font-semibold">1세대1입주권 비과세 적용 — 산출세액 0</span>
          </div>
          <p>
            양도일 현재 1세대1입주권(다른 주택 0채 + 입주권 1개) + 인가일 기준 §89①3호 가목 보유요건 충족.
            3분기 양도차익 전체 비과세 차감 → 과세 양도소득금액 0.
          </p>
          <p className="text-micro text-violet-700 dark:text-violet-300">
            ※ 본 결과는 사용자 자기선언(§⑥ 토글 ON) 기준입니다. 세무서 최종 판단과 다를 수 있습니다.
          </p>
        </div>
      )}

      {/* 사례 36 — 고가 기준금액 초과 안분 배지 (oneRightHighValueApplied) — 기준금액은 엔진이 양도일로 쓴 값(E-3) */}
      {isRightSubject && oneRightHighValueApplied && highValueAllocation && (
        <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-caption text-amber-900 dark:text-amber-200 space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-micro font-bold text-amber-800">§89①4호 각 목 외의 부분 단서 + §95③</span>
            <span className="font-semibold">1세대1입주권 {formatHighValueThresholdLabel(highValueAllocation.nontaxableThreshold)} 초과 안분 적용</span>
          </div>
          <p className="text-amber-800 dark:text-amber-200">
            양도가액이 {formatHighValueThresholdLabel(highValueAllocation.nontaxableThreshold)}을 초과하여 초과 비율 분에 대해서만 과세됩니다. 양도차익 합계에 과세대상 비율을 곱한 금액(원 미만 절사)을 분기별 양도차익 크기대로 나눈 값이 분기별 과세 양도차익입니다.
          </p>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mt-1">
            <Row label={`비과세 기준 (${formatHighValueThresholdLabel(highValueAllocation.nontaxableThreshold)})`} value={highValueAllocation.nontaxableThreshold} />
            <Row label="과세대상 비율 (%)" value={Math.round(highValueAllocation.taxableRatio * 10000) / 100} />
            <Row label="과세대상 양도차익 합 (안분 후)" value={highValueAllocation.taxableGain} highlight />
          </div>
          <p className="text-micro text-amber-700 mt-1 dark:text-amber-300">
            <FLine>
              산식: 양도차익 합계 × <Frac top={`양도가액 − ${formatHighValueThresholdLabel(highValueAllocation.nontaxableThreshold)}`} bottom="양도가액" /> (분기별 양도차익 크기대로 나눔)
            </FLine>
            <FLine>근거: §89①4호 각 목 외의 부분 단서 + §95③ + 시행령 §160 준용.</FLine>
          </p>
        </div>
      )}

      {/* subject="right" 시 §166 의제구조 안내 대신 §166① 구조 안내 */}
      {isRightSubject && !successorMemberApplied && (
        <div className="rounded-md bg-violet-100/60 border border-violet-200 p-2 text-caption text-violet-900 leading-relaxed dark:text-violet-200 dark:bg-violet-900/40">
          <span className="font-semibold">§166① 입주권 양도 구조</span> — 인가전 양도차익에만 장기보유특별공제 적용 (§95② 본문 괄호).
          {settlementDirection === "receive"
            ? "인가후 분(§166①2호 가목)은 장기보유특별공제 대상 외 (§95② 본문 괄호)."
            : "인가후·청산금 분은 장기보유특별공제 대상 외 (§94①2호 + §166①1호 산식 구조)."}
          인가후 기존건물분(=0) 행은 표시 생략.
        </div>
      )}

      {/* subject="right" + settlementDirection="pay" — §95② 본문 괄호 안내 카드 */}
      {isRightSubject && !successorMemberApplied && settlementDirection === "pay" && (
        <div className="rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 p-3 text-caption text-rose-900 dark:text-rose-200 space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-rose-200 px-2 py-0.5 text-micro font-bold text-rose-800">소득세법 §95② 본문 괄호</span>
            <span className="font-semibold">인가후 양도차익 — 장기보유특별공제 적용 제외</span>
          </div>
          <p className="leading-relaxed">
            관리처분계획 인가 후 양도차익(인가후 분 + 청산금 납부분)은 소득세법 §95② 본문 괄호에 따라
            장기보유특별공제 대상에서 제외됩니다. 인가전 양도차익(권리가액 − 취득가액 − 인가전 필요경비)만
            장기보유특별공제 적용 대상입니다.
          </p>
          <p className="text-micro text-rose-700 dark:text-rose-300">
            근거: §95② 본문 괄호 (조합원입주권은 관리처분 인가 전 토지분·건물분의 양도차익으로 한정) + 시행령 §166①1호 (인가전·인가후 산식 분리) + 시행령 §166⑤1호 (인가전분 보유기간 = 취득일~인가일).
            인가후 분·청산금 납부분은 장기보유특별공제 기산 대상 자산에 해당하지 않아 공제율 0%.
          </p>
        </div>
      )}

      {/* subject="right" + settlementDirection="receive" — §166①2호 가목·나목 안내 카드 (R-5) */}
      {isRightSubject && !successorMemberApplied && settlementDirection === "receive" && (
        <div className="rounded-md bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 p-3 text-caption text-violet-900 dark:text-violet-200 space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-violet-200 px-2 py-0.5 text-micro font-bold text-violet-800">시행령 §166①2호</span>
            <span className="font-semibold">입주권 양도 + 청산금 수령 — 가목·나목 분기</span>
          </div>
          <p className="leading-relaxed">
            <strong>가목 (인가후 분):</strong> 양도가액 − (평가액 − 지급받은 청산금) − 필요경비.
            장기보유특별공제 대상 외 — §95② 본문 괄호(인가 전 토지분·건물분의 양도차익으로 한정).
          </p>
          <p className="leading-relaxed">
            <strong>나목 (인가전 분 — 축소):</strong> 인가전양도차익 × (권리가액 − 청산금) / 권리가액.
            장기보유특별공제: §166⑤1호 (취득일~인가일 기산, 원조합원 한정).
          </p>
          <p className="text-micro text-violet-700 dark:text-violet-300">
            인가후 분(가목) 장기보유특별공제 0 적용 사유: {REDEVELOPMENT.LTHD_RIGHT_GAIN_LIMIT} — 조합원입주권은 공제 대상 양도차익을 관리처분계획 인가 전 토지분·건물분의 양도차익으로 한정합니다.
          </p>
        </div>
      )}

      {/* 사례 48 — 승계조합원 단순 차감 산식 (§166 안분 우회) */}
      {successorMemberApplied && successorMemberDetail && (
        <div className="rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-900 dark:text-rose-200 space-y-2 leading-relaxed">
          <div className="space-y-0.5">
            <div className="font-semibold">보유기간 기산일 = 준공일 (사용검사필증 교부일)</div>
            <div>
              · 준공일: <span className="font-mono tabular-nums font-semibold">{new Date(successorMemberDetail.completionDate as unknown as string | Date).toISOString().slice(0, 10)}</span>
            </div>
            <div>
              · 보유일수(개략): <span className="font-mono font-semibold">{successorMemberDetail.holdingDaysFromCompletion}일</span>
            </div>
            <SuccessorRateLine rate={successorRate} />
          </div>
          <div className="space-y-0.5 pt-1 border-t border-rose-200">
            <div className="font-semibold">단순 차감 산식 (§166 안분 우회)</div>
            {successorEstimate ? (
              <SuccessorEstimateFormula detail={successorMemberDetail} branch={postApprovalExistingHouse} />
            ) : (
            <div>
              양도차익 = 양도가액 <span className="font-mono tabular-nums">{fmt(postApprovalExistingHouse.apportionedTransfer)}</span>{" "}
              − 취득가액 <span className="font-mono tabular-nums">{fmt(postApprovalExistingHouse.apportionedAcquisition)}</span>{" "}
              − 인가후 필요경비 <span className="font-mono tabular-nums">{fmt(postApprovalExistingHouse.expenses ?? 0)}</span>{" "}
              = <span className="font-mono tabular-nums font-bold">{fmt(postApprovalExistingHouse.gain)}</span>
            </div>
            )}
          </div>
          <div className="pt-1 text-caption text-rose-700 dark:text-rose-300">
            ※ 근거: 사전-2019-법령해석재산-0649 (2020.02.11.) + 소득세법 시행령 §162①4호 (자가건설 의제 — 사용승인서 교부일)
            <SuccessorShortTermNote rate={successorRate} />
          </div>
        </div>
      )}

      {/* 환산취득가 메타 (§164⑦ 단서 배지) — 승계조합원 분기는 환산 미적용이라 자동 숨김 */}
      {valuationMeta && valuationMeta.method !== "actual" && valuationMeta.method !== "successor_member_decree_162_1_4" && (
        <div className="rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 p-2 text-caption text-rose-800 dark:text-rose-200">
          <span className="font-semibold">환산취득가 적용</span> · {valuationMeta.rationale}
          <RedevSec164_8ProvisoDetail step1={valuationMeta.preDisclosureStep1} />
        </div>
      )}

      {/* §166②1호(납부) · §166②2호(수령) 의제구조 안내 — subject="apt" 전용, 승계조합원 분기·입주권 분기에서 숨김 */}
      {!successorMemberApplied && !isRightSubject && (
        <div className="rounded-md bg-violet-100/60 border border-violet-200 p-2 text-caption text-violet-900 leading-relaxed dark:text-violet-200 dark:bg-violet-900/40">
          {isReceiveOnly ? (
            <>
              <span className="font-semibold">청산금 수령분 단독 신고</span> — 종전 부동산의 분할양도로, 양도차익은 청산금 수령액 − 안분 취득가액 − 안분 필요경비입니다 ({REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE} · {REDEVELOPMENT.REDEV_SETTLEMENT_DISPOSAL_RULING}).
              {detail.receiveOnlyProvisoComparison && (
                <span className="block pt-1" data-testid="redev-receive-only-proviso">
                  {detail.receiveOnlyProvisoComparison.chosen === "direct"
                    ? `${REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO} 적용 — 환산취득가액 + 개산공제 ${fmt(detail.receiveOnlyProvisoComparison.estimatedSide)} < 자본적지출·양도비 등 ${fmt(detail.receiveOnlyProvisoComparison.directSide)}이므로 환산취득가액을 차감하지 않고 자본적지출·양도비 등을 안분해 공제합니다.`
                    : `환산취득가액 + 개산공제 ${fmt(detail.receiveOnlyProvisoComparison.estimatedSide)} ≥ 자본적지출·양도비 등 ${fmt(detail.receiveOnlyProvisoComparison.directSide)}이므로 ${REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO}를 적용하지 않습니다.`}
                </span>
              )}
            </>
          ) : (
            <>
              <span className="font-semibold">{isAptReceive ? "시행령 §166②2호 (제1항제2호) 수령 구조" : "시행령 §166②1호 의제구조"}</span> — 분기별 양도가·취득가는 의제 안분값으로,
              합계 행의 단순 산식(양도가 − 취득가 − 필요경비) 검산은 본문 산식이 아닙니다. 양도차익은 인가전/인가후/청산금 3분기 의제 산식의 합으로 산출됩니다.
            </>
          )}
        </div>
      )}

      {/* 환산 동시신고·입주권 — §97②2호 단서 비교(2026-12-23 B안 · 엔진 `conversionProvisoComparison`). 단독 신고는 위 상자가 같은 내용을 적는다. */}
      {detail.conversionProvisoComparison && (
        <p className="rounded-md bg-violet-100/60 border border-violet-200 p-2 text-caption text-violet-900 leading-relaxed dark:text-violet-200 dark:bg-violet-900/40" data-testid="redev-conversion-proviso">
          {detail.conversionProvisoComparison.chosen === "direct"
            ? `${REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO} 적용 — 환산취득가액 + 개산공제 ${fmt(detail.conversionProvisoComparison.estimatedSide)} < 자본적지출·양도비 등 ${fmt(detail.conversionProvisoComparison.directSide)}이므로 인가전 분에서 환산취득가액·개산공제 대신 자본적지출·양도비 등을 공제합니다.`
            : `취득가액을 환산하면 필요경비는 개산공제뿐입니다(소득세법 §97 ② 2호). 환산취득가액 + 개산공제 ${fmt(detail.conversionProvisoComparison.estimatedSide)} ≥ 자본적지출·양도비 등 ${fmt(detail.conversionProvisoComparison.directSide)}이므로 ${REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO}를 적용하지 않아 자본적지출·양도비는 공제하지 않습니다.`}
        </p>
      )}

      {/* 1세대1주택 + 고가주택 안분 박스 (§95③·시행령 §160 — 사례 45, subject="apt" 전용)
          🔴 OH-63 — 기준금액은 엔진이 **양도일** 기준으로 쓴 값(`nontaxableThreshold`)이다. 「12억」을
             리터럴로 적으면 9억 시기 양도에서 「12억을 초과하므로」 옆에 900,000,000이 찍힌다. */}
      {!isRightSubject && highValueAllocation && (() => {
        const thresholdLabel = formatHighValueThresholdLabel(highValueAllocation.nontaxableThreshold);
        return (
          <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-caption text-amber-900 dark:text-amber-200 space-y-1">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-200 px-2 py-0.5 text-micro font-bold text-amber-800">1세대1주택 §95③·시행령 §160</span>
              <span className="font-semibold">고가주택 {thresholdLabel} 초과 안분 적용</span>
            </div>
            <p className="text-amber-800 dark:text-amber-200">
              1세대1주택 비과세 요건을 충족하고, 양도가액이 {thresholdLabel}을 초과하므로 §95③ 안분이 적용되었습니다.
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-1">
              <Row label="비과세 기준" value={highValueAllocation.nontaxableThreshold} />
              <Row label="과세대상 비율 (%)" value={Math.round(highValueAllocation.taxableRatio * 10000) / 100} />
              <Row label={`${thresholdLabel} 안분 전 양도차익`} value={highValueAllocation.nontaxableGain + highValueAllocation.taxableGain} />
              <Row label="과세대상 양도차익 (안분 후)" value={highValueAllocation.taxableGain} highlight />
            </div>
          </div>
        );
      })()}
      {/* L-12 — 청산금 수령분 권리가액 기준 고가주택 안분(§95③·시행령 §160①). 신축주택 안분과 따로 표시한다. */}
      {!isRightSubject && detail.settlementHighValueAllocation && (() => {
        const sva = detail.settlementHighValueAllocation;
        const thresholdLabel = formatHighValueThresholdLabel(sva.threshold);
        return (
          <div
            data-testid="redev-settlement-high-value"
            className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-caption text-amber-900 dark:text-amber-200 space-y-1"
          >
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-200 px-2 py-0.5 text-micro font-bold text-amber-800">§95③·시행령 §160①</span>
              <span className="font-semibold">청산금 수령분 고가주택 {thresholdLabel} 초과 안분</span>
            </div>
            <p className="text-amber-800 dark:text-amber-200">
              청산금 수령분은 종전주택 일부의 양도로 보아 권리가액으로 고가주택 여부를 판정합니다. 권리가액이{" "}
              {thresholdLabel}(청산금분 양도일 기준)을 초과하므로 청산금분 양도차익 × <Frac top={`권리가액 − ${thresholdLabel}`} bottom="권리가액" />만 과세합니다
              (서면-2016-법령해석재산-2705 · 부동산납세과-1850).
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-1">
              <Row label="권리가액" value={sva.rightsValue} />
              <Row label="비과세 기준" value={sva.threshold} />
              <Row label="청산금분 양도차익 (안분 전)" value={sva.gainBeforeAllocation} />
              <Row label="과세대상 양도차익 (안분 후)" value={sva.taxableGain} highlight />
            </div>
          </div>
        );
      })()}
      {/* 🔴 OH-44 — 전액 비과세(§89①3호가목)면 「전체 과세」 박스 대신 비과세를 알린다. 종전에는 이 플래그를
             읽지 않아 상단 「납부세액 0」 아래에 「분기별 양도차익 전체가 과세대상」이 함께 떴다. */}
      {!isRightSubject && aptOneHouseExemptionApplied && (
        <div
          data-testid="redev-apt-one-house-exempt"
          className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3 text-caption text-emerald-900 dark:text-emerald-200 space-y-1"
        >
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-200 px-2 py-0.5 text-micro font-bold text-emerald-800">§89①3호 가목</span>
            <span className="font-semibold">1세대1주택 비과세 적용</span>
          </div>
          <p className="text-emerald-800 dark:text-emerald-200">
            {settlementDirection === "receive"
              ? "신축주택분(인가전 분 · 인가후 기존건물분) 양도차익이 비과세됩니다. 청산금 수령분은 종전주택 일부의 양도로 청산금분 양도일(소유권이전 고시일 다음날) 현재 1세대1주택 여부와 권리가액으로 따로 판정합니다 (부동산거래관리과-380 · 사전-2022-법규재산-1282 · 서면-2016-법령해석재산-2705)."
              : "1세대1주택 비과세 요건을 충족하고 양도가액이 고가주택 기준 이하이므로 3분기 양도차익 전체가 비과세됩니다."}
          </p>
        </div>
      )}
      {!isRightSubject && !highValueAllocation && !successorMemberApplied && !aptOneHouseExemptionApplied && !detail.settlementExemptionApplied && !detail.settlementHighValueAllocation && (
        <div className="rounded-md bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 p-3 text-caption text-sky-900 dark:text-sky-200 space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-sky-200 px-2 py-0.5 text-micro font-bold text-sky-800">일반 과세</span>
            <span className="font-semibold">고가주택 안분 미적용 — 전체 과세</span>
          </div>
          {/* 단독 신고(사례 46)는 청산금 수령분 한 칸만 신고하므로 과세대상도 그 분이다 — 「신축주택분」이라 적으면 신고하지 않는 대상을 가리킨다(R-c08-11). */}
          {/* 1세대1주택 입력이어도 §154① 보유·거주 요건을 못 채우면 이 박스가 뜬다(E3-01·OH-19) —
              「1세대1주택이 아닌 입력」이라고만 적으면 그 경우에 사실과 다르다. */}
          <p className="text-sky-800 dark:text-sky-200">
            <span className="font-semibold">1세대1주택이 아니거나, 1세대1주택 비과세 요건(보유·거주 — 시행령 §154①)을 충족하지 않은 것</span>으로 판정되어, §95③ 비과세 안분 없이 {isReceiveOnly ? "청산금 수령분" : "신축주택분"} 양도차익 전체가 과세대상입니다.{" "}
            {/* 단독 신고의 보유 요건은 자산 카드의 선언으로만 판정한다(`applySettlementExemption`) — 「보유 상황」의 거주기간은 읽지 않는다. */}
            {isReceiveOnly
              ? "“자산 목록” 단계의 “비과세 보유 요건” 선언과 “보유 상황” 단계의 1세대 여부·보유 주택 수를 확인하세요."
              : "“보유 상황” 단계의 1세대 여부·보유 주택 수와 거주기간을 확인하세요."}
          </p>
        </div>
      )}

      {/* LTHD 거주월수 귀속 박스 (§154⑧ + 해석례 2020-386 — 사례 45) */}
      {lthdResidenceAttribution && (
        <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3 text-caption text-emerald-900 dark:text-emerald-200 space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-200 px-2 py-0.5 text-micro font-bold text-emerald-800">해석례 2020-386</span>
            <LawArticleModal legalBasis="소득세법 시행령 §154⑧" label="시행령 §154⑧" />
            <span className="font-semibold">장기보유공제 거주월수 귀속 분리</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-1">
            <Row
              label="기존건물분 거주 (종전+신축 통산)"
              value={fmtMonths(lthdResidenceAttribution.existingResidenceMonths)}
            />
            <Row
              label="청산금분 거주 (신축만)"
              value={fmtMonths(lthdResidenceAttribution.payResidenceMonths)}
            />
            <div className="text-micro">
              <p className="text-emerald-700 dark:text-emerald-300">기존건물분 적용 표</p>
              <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                {lthdResidenceAttribution.existingTable === "table2"
                  ? lthdResidenceAttribution.table2HoldingOnly
                    ? "표2 (보유만 · 2020.12.31. 이전 양도분)"
                    : "표2 (보유 + 거주)"
                  : "표1 (보유만)"}
              </p>
            </div>
            <div className="text-micro">
              <p className="text-emerald-700 dark:text-emerald-300">청산금분 적용 표</p>
              <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                {lthdResidenceAttribution.payTable === "table2"
                  ? lthdResidenceAttribution.table2HoldingOnly
                    ? "표2 (보유만 · 2020.12.31. 이전 양도분)"
                    : "표2 (보유 + 거주)"
                  : "표1 (보유만)"}
              </p>
            </div>
          </div>
          {/* 거주기간 산정 근거 (입주일·퇴거일) — UI 자동산정 입력 시에만 부착 */}
          {(lthdResidenceAttribution.priorPeriod || lthdResidenceAttribution.newPeriod) && (
            <div className="mt-2 rounded border border-emerald-200 bg-white/60 dark:bg-white/5 p-2 text-micro space-y-0.5">
              <p className="font-semibold text-emerald-800 dark:text-emerald-200">거주기간 산정 근거</p>
              {lthdResidenceAttribution.priorPeriod && (
                <p className="text-emerald-900 dark:text-emerald-200">
                  종전주택: <span className="font-mono">{lthdResidenceAttribution.priorPeriod.start}</span> ~{" "}
                  <span className="font-mono">{lthdResidenceAttribution.priorPeriod.end}</span>
                </p>
              )}
              {lthdResidenceAttribution.newPeriod && (
                <p className="text-emerald-900 dark:text-emerald-200">
                  신축주택: <span className="font-mono">{lthdResidenceAttribution.newPeriod.start}</span> ~{" "}
                  <span className="font-mono">{lthdResidenceAttribution.newPeriod.end}</span>
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3분할 표 — subject="right" + receive 시 인가전/인가후 2-블록 분해 (사례 38·39) */}
      {isRightSubject && settlementDirection === "receive" ? (
        <RedevRightReceiveBlocks detail={detail} estimatedDeductionRateLabel={estimatedDeductionRateLabel} preApprovalGiftTax={preApprovalGiftTax} />
      ) : (
      /* 기존 3분할 표 — subject="apt" 또는 subject="right"+pay · 단독 신고는 청산금 수령분 한 칸(인가전·인가후 분은 신고하지 않는다) */
      <div className={`grid grid-cols-1 gap-3 ${isRightSubject ? "md:grid-cols-2" : isReceiveOnly ? "" : "md:grid-cols-3"}`}>
        {/* 인가전 분 */}
        {!isReceiveOnly && (
        <div className="rounded-md bg-white dark:bg-gray-900 border border-violet-200 p-3 space-y-1.5">
          <p className="text-caption font-semibold text-violet-700 dark:text-violet-300">① 인가전 분</p>
          <p className="text-micro text-violet-700 dark:text-violet-400">
            {successorMemberApplied
              ? "미적용 — 승계조합원은 §166 안분을 하지 않습니다"
              : isRightSubject
              ? "§166①1호 · §166⑤1호 (취득일 → 관리처분 인가일 기산)"
              : isAptReceive
                ? "§166②2호 · §166①2호 나목 (수령 안분)"
                : "§166①1호 · §166⑤2호나목 (취득일 기산)"}
          </p>
          <Row label={successorMemberApplied ? "양도가액" : isAptReceive ? "의제 양도가액(=권리가액 − 청산금)" : "의제 양도가액(=권리가액)"} value={preApproval.apportionedTransfer} />
          <Row label="취득가액" value={preApproval.apportionedAcquisition} />
          {/* 🔴 「라목값」 하드코딩이었다 — 토지 종전자산 분기의 base는 **가목(개별공시지가)**이다
              (2026-09-07 대장 재대조 · #32). 어느 분기인지는 echo 필드가 말해 준다. */}
          {isAptSplit || isRightPaySplit ? (
            preApprovalBaseExpense > 0 && (
              <Row
                label={
                  estimatedLumpDeduction != null && estimatedLumpDeduction > 0
                    ? <>개산공제 ({lumpDeductionBaseLabel} × {estimatedDeductionRateLabel}, §163⑥){isAptReceive && <> × <Frac top="권리가액 − 청산금" bottom="권리가액" /></>}</>
                    : isAptReceive
                      ? <>안분 필요경비(=필요경비 × <Frac top="권리가액 − 청산금" bottom="권리가액" />)</>
                      : "필요경비"
                }
                value={preApprovalBaseExpense}
              />
            )
          ) : estimatedLumpDeduction != null && estimatedLumpDeduction > 0 && (
            <Row label={`개산공제 (${lumpDeductionBaseLabel} × ${estimatedDeductionRateLabel}, §163⑥)`} value={estimatedLumpDeduction} />
          )}
          {preApprovalGiftTax > 0 && (
            <Row label={`이월과세 증여세 상당액${isAptReceive ? "(안분 후)" : ""} — 소득세법 §97의2①3호`} value={preApprovalGiftTax} />
          )}
          <Row label="양도차익" value={preApproval.gain} highlight />
          <p className="pt-1 border-t border-violet-100 text-micro text-violet-700 dark:text-violet-400">
            장기보유공제 ({Math.floor(preApproval.holdingMonths / 12)}년 {preApproval.holdingMonths % 12}개월, {branchRateText(preApproval)})
          </p>
          {preApproval.lthdRateBasis && <p className="text-micro text-violet-700 dark:text-violet-400">{preApproval.lthdRateBasis}</p>}
          <Rental973Rows branch={preApproval} />
          <Row label="장기보유특별공제" value={preApproval.lthd} />
        </div>
        )}

        {/* 인가후 기존건물분 — subject="apt" 시만 표시 */}
        {!isRightSubject && !isReceiveOnly && (
        <div className="rounded-md bg-white dark:bg-gray-900 border border-violet-200 p-3 space-y-1.5">
          <p className="text-caption font-semibold text-violet-700 dark:text-violet-300">② 인가후 기존건물분</p>
          <p className="text-micro text-violet-700 dark:text-violet-400">
            {successorMemberApplied
              ? "소득세법 시행령 §162①4호 (안분 없음 — 단순 차감)"
              : isAptReceive
              ? "§166②2호 · §166①2호 가목 (양도가액 − (평가액 − 지급받은 청산금))"
              : "§166②1호 안분 (권리가액/분양가) · §166⑤2호나목"}
          </p>
          <Row label={isAptReceive || successorMemberApplied ? "양도가액" : "안분 양도가액"} value={postApprovalExistingHouse.apportionedTransfer} />
          <Row
            label={successorMemberApplied ? "취득가액" : isAptReceive ? "분양가(=권리가액 − 청산금)" : "안분 취득가액(=권리가액)"}
            value={postApprovalExistingHouse.apportionedAcquisition}
          />
          {isAptSplit && (postApprovalExistingHouse.expenses ?? 0) > 0 && (
            <Row
              label={isAptReceive ? "인가후 필요경비" : <>안분 인가후 필요경비(=인가후 필요경비 × <Frac top="권리가액" bottom="분양가" />)</>}
              value={postApprovalExistingHouse.expenses ?? 0}
            />
          )}
          <Row label="양도차익" value={postApprovalExistingHouse.gain} highlight />
          <p className="pt-1 border-t border-violet-100 text-micro text-violet-700 dark:text-violet-400">
            장기보유공제 ({Math.floor(postApprovalExistingHouse.holdingMonths / 12)}년 {postApprovalExistingHouse.holdingMonths % 12}개월, {branchRateText(postApprovalExistingHouse)})
          </p>
          {postApprovalExistingHouse.lthdRateBasis && <p className="text-micro text-violet-700 dark:text-violet-400">{postApprovalExistingHouse.lthdRateBasis}</p>}
          <Rental973Rows branch={postApprovalExistingHouse} />
          <Row label="장기보유특별공제" value={postApprovalExistingHouse.lthd} />
        </div>
        )}

        {/* 청산금 분 — 청산금분 양도일이 다른 해이거나 따로 계산하면 이 계산에 없다(엔진 `settlementOtherYearExcluded` · 경고 문구가 알린다) */}
        {!detail.settlementOtherYearExcluded && (
        <div className="rounded-md bg-white dark:bg-gray-900 border border-violet-200 p-3 space-y-1.5">
          <p className="text-caption font-semibold text-violet-700 dark:text-violet-300">
            {isRightSubject && settlementDirection === "receive"
              ? "② 청산금 수령분 (§166①2호 가목)"
              : isRightSubject
              ? "② 인가후·청산금 분 (§166①1호)"
              : isAptReceive
              ? `${isReceiveOnly ? "" : "③ "}청산금 수령분${detail.settlementExemptionApplied ? " (1세대1주택 비과세)" : ""}`
              : `③ 청산금 분${detail.settlementExemptionApplied ? " (1세대1주택 비과세)" : ""}`}
          </p>
          <p className="text-micro text-violet-700 dark:text-violet-400">
            {successorMemberApplied
              ? "미적용 — 승계조합원은 §166 안분을 하지 않습니다"
              : isRightSubject && settlementDirection === "receive"
              ? "§166①2호 가목 · §94①2호 (청산금 분 — 장기보유특별공제 대상 외)"
              : isRightSubject
              ? "§166①1호 · §166⑤1호 (인가일 기산 — 장기보유특별공제 대상 외)"
              : isAptReceive
              ? "종전주택 일부의 분할양도 (법규재산2012-358) — 취득일 → 청산금분 양도일 기산"
              : "§166②1호 안분 (청산금/분양가) · §166⑤2호가목 (인가일 기산)"}
          </p>
          <Row label={successorMemberApplied ? "양도가액" : isAptReceive ? "양도가액(=청산금)" : "안분 양도가액"} value={settlement.apportionedTransfer} />
          <Row
            label={
              successorMemberApplied
                ? "취득가액"
                : (isRightSubject || isAptReceive) && settlementDirection === "receive"
                ? <>안분 취득가액(=종전취득가 × <Frac top="청산금" bottom="권리가액" />)</>
                : detail.landContribDetail
                ? "취득가액(=권리가액 의제)" // 토지만 제공한 환산 — 엔진이 이 칸에 권리가액을 싣는다(redevelopment-branches.ts runLandContribEstimated)
                : "안분 취득가액(=청산금)"
            }
            value={settlement.apportionedAcquisition}
          />
          {/* 단독 신고 — 필요경비 등(환산이면 개산공제 · 이월과세 증여세 상당액 포함)의 청산금분 몫(집행기준 100-166-10). 없으면 화면 산식이 양도차익과 맞지 않았다. */}
          {isReceiveOnly ? (
            <Row label={<>안분 필요경비 등(=필요경비 등 × <Frac top="청산금" bottom="권리가액" />)</>} value={settlement.expenses ?? 0} />
          ) : isAptSplit ? (
            (settlement.expenses ?? 0) > 0 && (
              <Row
                label={
                  isAptReceive
                    ? <>안분 필요경비 등(=인가전 필요경비 등 × <Frac top="청산금" bottom="권리가액" />)</>
                    : <>안분 인가후 필요경비(=인가후 필요경비 × <Frac top="청산금" bottom="분양가" />)</>
                }
                value={settlement.expenses ?? 0}
              />
            )
          ) : isRightPaySplit && (settlement.expenses ?? 0) > 0 && (
            // 토지만 제공한 환산(`landContribDetail`)은 엔진이 납부 청산금을 이 칸에 함께 싣는다(redevelopment-branches.ts runLandContribEstimated).
            <Row label={detail.landContribDetail ? "납부 청산금 + 인가후 필요경비" : "인가후 필요경비"} value={settlement.expenses ?? 0} />
          )}
          {isRightSubject && !detail.settlementExemptionApplied ? (
            // 사례 36 입주권 양도 (subject="right") — §95② 본문 괄호 LTHD=0 명시
            <>
              <Row label="양도차익" value={settlement.gain} highlight />
              <div className="pt-1 border-t border-rose-200 rounded bg-rose-50/60 px-1.5 py-1 space-y-0.5 dark:bg-rose-950/40">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-rose-200 px-1.5 py-0.5 text-micro font-bold text-rose-800">§95② 본문 괄호</span>
                  <span className="text-micro text-rose-800 font-semibold dark:text-rose-200">장기보유특별공제 대상 제외</span>
                </div>
                <p className="text-micro text-rose-700 dark:text-rose-300">
                  인가후·청산금 분은 §95② 본문 괄호에 따라 장기보유특별공제 대상이 아닙니다.
                </p>
                <Row label="장기보유특별공제" value={0} />
              </div>
            </>
          ) : detail.settlementExemptionApplied ? (
            // 사례 47·46 — 4행 분해 (양도차익 → LTHD → 비과세 차감 → 결과 0). L-12: 신축주택 안분 미적용
            <>
              <Row label="양도차익" value={settlement.gainAfterAllocation ?? 0} />
              <p className="pt-1 border-t border-violet-100 text-micro text-violet-700 dark:text-violet-400">
                장기보유공제 ({Math.floor(settlement.holdingMonths / 12)}년 {settlement.holdingMonths % 12}개월, {fmtPct(settlement.lthdRate)})
              </p>
              <Row label="장기보유특별공제" value={settlement.lthdAfterAllocation ?? 0} />
              <div className="pt-1 mt-1 border-t border-rose-200 rounded bg-rose-50/60 px-1.5 py-1 dark:bg-rose-950/40">
                <Row
                  label="1세대1주택 비과세 차감"
                  value={-((settlement.gainAfterAllocation ?? 0) - (settlement.lthdAfterAllocation ?? 0))}
                />
                <p className="text-micro text-rose-700 mt-0.5 dark:text-rose-300">
                  청산금분 양도일 현재 1세대1주택 · 권리가액 ≤ 고가주택 기준금액 — 부동산거래관리과-380 · 사전-2022-법규재산-1282 — 양도소득금액 합산 제외
                </p>
              </div>
              <Row label="과세 양도소득금액" value={0} highlight />
            </>
          ) : (
            // 사례 44/45/46 기존 패턴
            <>
              <Row label="양도차익" value={settlement.gain} highlight />
              <p className="pt-1 border-t border-violet-100 text-micro text-violet-700 dark:text-violet-400">
                장기보유공제 ({Math.floor(settlement.holdingMonths / 12)}년 {settlement.holdingMonths % 12}개월, {branchRateText(settlement)})
              </p>
              <Rental973Rows branch={settlement} />
              <Row label="장기보유특별공제" value={settlement.lthd} />
            </>
          )}
        </div>
        )}
      </div>
      )}

      {/* 합계 */}
      <div className="rounded-md bg-violet-100/60 border border-violet-300 p-3 grid grid-cols-3 gap-2 text-xs dark:bg-violet-900/40">
        <div>
          <p className="text-micro text-violet-700 dark:text-violet-300">합계 양도차익</p>
          <p className="font-mono tabular-nums font-semibold text-violet-900 dark:text-violet-200">{fmt(total.gain)}</p>
        </div>
        <div>
          <p className="text-micro text-violet-700 dark:text-violet-300">합계 장기보유공제</p>
          <p className="font-mono tabular-nums font-semibold text-violet-900 dark:text-violet-200">{fmt(total.lthd)}</p>
        </div>
        <div>
          <p className="text-micro text-violet-700 dark:text-violet-300">양도소득금액</p>
          <p className="font-mono tabular-nums font-semibold text-violet-900 dark:text-violet-200">{fmt(total.taxableIncome)}</p>
        </div>
      </div>
    </div>
  );
}
