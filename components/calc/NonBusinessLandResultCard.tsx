"use client";

import type { NonBusinessLandJudgment, JudgmentStep, StepStatus, DeemedTransferReason } from "@/lib/tax-engine/non-business-land";
import type { NblSurchargeExclusionReason } from "@/lib/tax-engine/types/transfer-result.types";
import { nblExclusionBannerText } from "@/components/calc/results/transfer/nbl-surcharge-exclusion-label";
import { nblLthdBannerPhrase } from "@/components/calc/results/transfer/nbl-surcharge-exclusion-label";
import { resolvePeriodEvaluation } from "@/lib/tax-engine/non-business-land/period-evaluation";
import { NBL } from "@/lib/tax-engine/legal-codes";
import { PROPERTY_TAX_BASIS_LABEL, PROPERTY_TAX_BASIS_LEGAL, UNCONFIRMED_REASON_TEXT } from "@/lib/tax-engine/non-business-land/property-tax-basis";
import { propertyTaxTypeLabel } from "@/lib/tax-engine/non-business-land/property-tax-type-label";
import { NblStateHistoryPeriodTable } from "@/components/calc/NblStateHistoryPeriodTable";
import { NblRevenuePeriodTable } from "@/components/calc/NblRevenuePeriodTable";
import { NblRevenueParcelTable } from "@/components/calc/NblRevenueParcelTable";
import { NblVacantLotPeriodNote } from "@/components/calc/NblVacantLotPeriodNote";
import { nblVerdictOf } from "@/lib/calc/nbl-judgment-verdict";

interface Props {
  judgment: NonBusinessLandJudgment;
  /** +10%p 배제 시 문구 조정(세율만 배제, 판정은 비사업용 유지). 사유는 `nblSurchargeExcludedBy`. */
  nblSurchargeExcluded?: boolean;
  /** 배제 사유 — 취득일 기준 부칙 §9270호 §14① 또는 양도일 기준 유예(§104⑥). 없으면 위기취득(이력 호환). */
  nblSurchargeExcludedBy?: NblSurchargeExclusionReason;
  /**
   * 판정 메뉴 전용 — 사업용·비사업용 여부만 말한다. 세율·중과·장기보유특별공제를 단정하는 문장 2곳(배너·면적 안분 안내)만 바꾼다.
   * 미지정(계산기)이면 현행 문구 그대로. 판정 메뉴는 중과 배제·유예 결과(`nblSurchargeExcluded`)를 갖지 못하므로 세율 문장이 틀릴 수 있다.
   */
  judgmentOnly?: boolean;
}

const DEEMED_REASON_LABEL: Record<DeemedTransferReason, string> = {
  none: "해당 없음",
  auction: "민사집행법 경매 (최초 경매기일)",
  public_sale: "국세징수법 공매 (최초 공매일)",
  kamco_consignment: "캠코 매각위임 (위임일)",
  newspaper_public_offering: "신문 매각공고 (최초 공고일)",
  republication: "매각 재공고 (최초 공고일)",
};

// JSON 직렬화 경유 시 Date → ISO string 이 되므로 양쪽 모두 안전 처리.
function formatDeemedDate(d: Date | string): string {
  return typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10);
}

/**
 * 재촌 인정 방법 라벨 — **근거 조문이 지목마다 다르다** (U3-02, 2026-09-02 코드리뷰).
 *
 * 농지는 「소득세법 시행령」 §153③(동일 시·군·구 / 연접 / 직선거리 30km)이 재촌을 정의하고,
 * 임야는 같은 영 §168조의9②이 **별도로** 정의한다(주민등록 + 사실상 거주 요건 포함).
 * 종전에는 임야 판정에도 농지 조문과 「농지」라는 낱말을 그대로 표시했다.
 */
function residenceMatchLabel(m: {
  matchType: "same" | "adjacent" | "within_30km";
  distanceKm?: number;
  landCategory?: "farmland" | "forest";
  byReorg?: boolean;
}): string {
  const isForest = m.landCategory === "forest";
  const subject = isForest ? "임야" : "농지";
  const article = isForest ? "「소득세법 시행령」 §168조의9②" : "「소득세법 시행령」 §153③";
  switch (m.matchType) {
    case "same":
      return `${subject} 소재 시·군·구 내 거주 (${article}${isForest ? "" : "1호"})`;
    case "adjacent":
      if (m.byReorg) {
        return `경작개시 당시 행정구역으로는 ${subject}와 연접한 시·군·구 거주 (${article} 본문 괄호 — 행정구역 개편으로 연접하지 않게 된 지역 포함)`;
      }
      return `${subject}와 연접한 시·군·구 거주 (${article}${isForest ? "" : "2호"})`;
    case "within_30km":
      return `직선거리 30km 이내 거주 (${article}${isForest ? "" : "3호"}${
        m.distanceKm !== undefined ? ` — 실측 ${m.distanceKm.toFixed(1)}km` : ""
      })`;
  }
}

export function NonBusinessLandResultCard({ judgment, nblSurchargeExcluded, nblSurchargeExcludedBy, judgmentOnly }: Props) {
  const isNonBusiness = judgment.isNonBusinessLand;
  const exemption = judgment.unconditionalExemption;
  const area = judgment.areaProportioning;
  // NBL2611-V5-H — 장특 문구는 엔진 echo로 가른다(종전 고정 문구 「표1 적용」은 2016.1.1. 전 양도분에서 틀렸다).
  const lthdExcluded = judgment.surcharge?.longTermDeductionExcluded === true;
  // 엔진 echo의 가산율이 양도일의 시기를 말한다(0.2 = 2028.1.1. 이후).
  const era2028 = judgment.surcharge?.additionalRate === 0.2;
  const addonText = era2028 ? "+20%p" : "+10%p";
  // NBL2611-V10-P — 「기간 분석」은 엔진 echo(`periodEvaluation`)가 정한다. 사용기간으로 실제 판정한 경우에만 일수·비율을 보이고,
  // 양도일 상태를 전 기간에 적용했거나 기간기준을 판정하지 않은 경우의 값은 «판정 근거가 아닌 표시값»이라 숨기고 사실만 밝힌다.
  const periodEval = resolvePeriodEvaluation(judgment);
  const showPeriodTable = periodEval.basis === "usage_periods" && judgment.totalOwnershipDays > 0;
  const periodBasisLabels = periodEval.legalBasis?.join(" · ");
  // RO2612 view-judgment-foreign-03 — 판정 메뉴 배너는 머리 배지와 같은 단일 소스(`nblVerdictOf`)로 「일부 비사업용」(면적 안분 0<r<1)을 가른다.
  const verdict = nblVerdictOf(judgment);
  const judgmentOnlyBanner =
    verdict.label === "일부 비사업용"
      ? `${verdict.label} — ${verdict.detail}`
      : isNonBusiness ? "비사업용 토지에 해당합니다." : "사업용 토지에 해당합니다.";

  return (
    <div className="rounded-xl border border-border overflow-hidden">

      {/* ① 자연어 요약 배너 */}
      <div className={isNonBusiness
        ? "bg-red-50 dark:bg-red-950/30 border-b border-red-200 dark:border-red-900 px-4 py-3"
        : "bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-900 px-4 py-3"
      }>
        <div className="flex items-start gap-2">
          <span className="text-lg mt-0.5">{isNonBusiness ? "⚠️" : "✅"}</span>
          <div>
            <p
              className={`text-sm font-bold ${isNonBusiness ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}
              data-testid={judgmentOnly ? "nbl-judgment-banner" : undefined}
            >
              {judgmentOnly
                ? judgmentOnlyBanner
                : isNonBusiness
                ? nblSurchargeExcluded
                  ? nblExclusionBannerText(nblSurchargeExcludedBy, lthdExcluded, judgment.surcharge?.nonBusinessAreaRatio, era2028)
                  : `비사업용 토지 — 기본세율 ${addonText} 중과 (${nblLthdBannerPhrase(lthdExcluded, judgment.surcharge?.nonBusinessAreaRatio, era2028)}).`
                : "사업용 토지 — 일반세율이 적용됩니다."}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">{judgment.judgmentReason}</p>
          </div>
        </div>
      </div>

      {/* ② 무조건 면제 강조 (해당 시) */}
      {exemption?.isApplied && (
        <div className="px-4 py-3 bg-blue-50 dark:bg-blue-950/20 border-b border-blue-200 dark:border-blue-800">
          <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
            무조건 사업용 — 소득세법 시행령 §168의14③
          </p>
          <p className="text-xs text-blue-700 dark:text-blue-400 mt-0.5">{exemption.detail}</p>
        </div>
      )}

      {/* 양도일 의제 (§168의14②) — 해당 시 */}
      {judgment.deemedTransfer && (
        <div className="px-4 py-3 bg-rose-50/40 dark:bg-rose-950/20 border-b border-rose-200 dark:border-rose-800">
          <p className="text-xs font-semibold text-rose-700 dark:text-rose-400 mb-0.5">양도일 의제 (§168의14②)</p>
          <p className="text-xs text-muted-foreground">
            {DEEMED_REASON_LABEL[judgment.deemedTransfer.reason]} — {formatDeemedDate(judgment.deemedTransfer.date)}을 양도일로 보아 기간기준(§168의6)을 판정했습니다. (양도차익·세율·도시지역·편입유예는 실제 양도일 기준)
          </p>
        </div>
      )}

      {/* §168의11② 수입금액비율 (해당 시) */}
      {judgment.revenueTestDetail && (
        <div className={`px-4 py-3 border-b ${judgment.revenueTestDetail.pass
          ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800"
          : "bg-muted/20 border-border"}`}>
          <p className="text-xs font-semibold text-foreground mb-1">§168의11② 수입금액비율</p>
          <p className="text-xs text-muted-foreground">{judgment.revenueTestDetail.detail}</p>
          {judgment.revenueTestDetail.annualizationApplied && (
            <div className="mt-1.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-2.5 py-1.5 text-caption text-amber-800 dark:text-amber-200 space-y-0.5">
              <p className="font-medium">§168의11③3호 연환산 적용</p>
              <div className="grid grid-cols-2 gap-x-6 gap-y-0.5">
                {judgment.revenueTestDetail.currentBusinessDays !== undefined && (
                  <>
                    <span>당해 영위일수</span>
                    <span className="font-mono tabular-nums text-right">{judgment.revenueTestDetail.currentBusinessDays}일</span>
                  </>
                )}
                <span>당해 연간환산 수입 (원)</span>
                <span className="font-mono tabular-nums text-right">{judgment.revenueTestDetail.annualizedCurrentRevenue.toLocaleString("ko-KR")}</span>
                {judgment.revenueTestDetail.priorBusinessDays !== undefined && (
                  <>
                    <span>직전 영위일수</span>
                    <span className="font-mono tabular-nums text-right">{judgment.revenueTestDetail.priorBusinessDays}일</span>
                  </>
                )}
                {judgment.revenueTestDetail.annualizedPriorRevenue !== undefined && (
                  <>
                    <span>직전 연간환산 수입 (원)</span>
                    <span className="font-mono tabular-nums text-right">{judgment.revenueTestDetail.annualizedPriorRevenue.toLocaleString("ko-KR")}</span>
                  </>
                )}
              </div>
            </div>
          )}
          {(judgment.revenueTestDetail.deemedRentCurrent > 0 || judgment.revenueTestDetail.deemedRentPrior > 0) && (
            <div className="mt-1.5 rounded-md bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 px-2.5 py-1.5 text-caption text-violet-800 dark:text-violet-200 space-y-0.5">
              {/*
                U3-06 — 금액 표시에 「원」 접미사를 붙이지 않는다(결과 화면 표기 정책).
                단위는 좌측 라벨의 「(원)」으로만 밝힌다 — 같은 화면의 다른 결과 카드와 동일.
              */}
              <p className="font-medium">§168의11③1호 간주임대료 합산</p>
              <div className="grid grid-cols-2 gap-x-6 gap-y-0.5">
                <span>당해 간주임대료 (원)</span>
                <span className="font-mono tabular-nums text-right">{judgment.revenueTestDetail.deemedRentCurrent.toLocaleString("ko-KR")}</span>
                {judgment.revenueTestDetail.deemedRentPrior > 0 && (
                  <>
                    <span>직전 간주임대료 (원)</span>
                    <span className="font-mono tabular-nums text-right">{judgment.revenueTestDetail.deemedRentPrior.toLocaleString("ko-KR")}</span>
                  </>
                )}
              </div>
            </div>
          )}
          {(judgment.revenueTestDetail.commonApportionedCurrent > 0 || judgment.revenueTestDetail.commonApportionedPrior > 0) && (
            <div className="mt-1.5 rounded-md bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 px-2.5 py-1.5 text-caption text-violet-800 dark:text-violet-200 space-y-0.5">
              <p className="font-medium">§168의11③2호 공통수입 안분</p>
              <div className="grid grid-cols-2 gap-x-6 gap-y-0.5">
                <span>당해 안분액 (원)</span>
                <span className="font-mono tabular-nums text-right">{judgment.revenueTestDetail.commonApportionedCurrent.toLocaleString("ko-KR")}</span>
                {judgment.revenueTestDetail.commonApportionedPrior > 0 && (
                  <>
                    <span>직전 안분액 (원)</span>
                    <span className="font-mono tabular-nums text-right">{judgment.revenueTestDetail.commonApportionedPrior.toLocaleString("ko-KR")}</span>
                  </>
                )}
              </div>
            </div>
          )}
          {judgment.revenueTestDetail.deemedRateUnavailable && (
            <p className="mt-1.5 text-caption text-rose-700 dark:text-rose-400">
              ⚠️ 전세금·보증금이 입력되었으나 해당 과세연도의 정기예금이자율(부가세칙 §47)이 미등재되어 간주임대료를 적용하지 못했습니다. 해당 연도 율 확인이 필요합니다.
            </p>
          )}
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs mt-1.5">
            <span className="text-muted-foreground">당해 비율</span>
            <span className="font-mono tabular-nums text-right">{(judgment.revenueTestDetail.ratioCurrent * 100).toFixed(2)}%</span>
            {judgment.revenueTestDetail.ratioCombined !== undefined && (
              <>
                <span className="text-muted-foreground">합산 비율(당해+직전)</span>
                <span className="font-mono tabular-nums text-right">{(judgment.revenueTestDetail.ratioCombined * 100).toFixed(2)}%</span>
              </>
            )}
            <span className="text-muted-foreground">적용 비율(큰 값)</span>
            <span className="font-mono tabular-nums text-right">{(judgment.revenueTestDetail.actualRatio * 100).toFixed(2)}%</span>
            <span className="text-muted-foreground">기준 비율</span>
            <span className="font-mono tabular-nums text-right">{(judgment.revenueTestDetail.threshold * 100).toFixed(0)}%</span>
          </div>
        </div>
      )}

      {/* §168의11② 후단 필지별 계산 — 필지가 2건 이상일 때만 echo가 있다(단일 수입금액 격자 `revenueTestDetail`은 이 모드에서 비어 있다). */}
      {judgment.revenueParcelDetail && judgment.revenueParcelDetail.length > 0 && <NblRevenueParcelTable parcels={judgment.revenueParcelDetail} />}

      {/* NBL2611-V1-A — 재산세 분류 «근거»(기타토지). 엔진 echo(`propertyTaxBasis`)가 있을 때만 — 선언·근거·판정에 쓴 분류를 한국어로 밝힌다. */}
      {judgment.propertyTaxBasis && (
        <div className="px-4 py-2 border-b border-border" data-testid="nbl-property-tax-basis-echo">
          <p className="text-xs font-medium text-muted-foreground mb-1">재산세 분류 근거</p>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
            <span className="text-muted-foreground">선택한 재산세 분류</span>
            <span className="text-right">{propertyTaxTypeLabel(judgment.propertyTaxBasis.declared)}</span>
            <span className="text-muted-foreground">근거</span>
            <span className="text-right">
              {judgment.propertyTaxBasis.basis ? PROPERTY_TAX_BASIS_LABEL[judgment.propertyTaxBasis.basis] : "선택하지 않음"}
            </span>
            {judgment.propertyTaxBasis.basis && PROPERTY_TAX_BASIS_LEGAL[judgment.propertyTaxBasis.basis] && (
              <>
                <span className="text-muted-foreground">근거 조문</span>
                <span className="text-right">{PROPERTY_TAX_BASIS_LEGAL[judgment.propertyTaxBasis.basis]}</span>
              </>
            )}
            <span className="text-muted-foreground">판정에 쓴 분류</span>
            <span className="text-right font-medium">{propertyTaxTypeLabel(judgment.propertyTaxBasis.effective)}</span>
          </div>
          {judgment.propertyTaxBasis.outcome === "unconfirmed" && (
            <p className="text-caption text-amber-700 dark:text-amber-300 leading-snug mt-1.5" data-testid="nbl-property-tax-basis-unconfirmed-echo">
              {judgment.propertyTaxBasis.unconfirmedReason === "demolished_period_elapsed" || judgment.propertyTaxBasis.unconfirmedReason === "demolished_date_missing"
                ? /* E3-⑤ E3f-1b — 근거는 골랐지만 철거ㆍ멸실일이 한시 기간을 못 채우는(또는 없는) 경우 — «근거를 확인하지 못해»가 아니라 그 사실을 말한다(문구는 엔진 사유 표). */
                  `근거 «철거ㆍ멸실» — ${UNCONFIRMED_REASON_TEXT[judgment.propertyTaxBasis.unconfirmedReason]} 이 근거를 인정하지 않고 종합합산으로 판정했습니다 — 확인 필요.`
                : "건축물이 없는 토지의 비종합합산 선언은 근거가 확인돼야 인정됩니다. 근거를 확인하지 못해 종합합산으로 판정했습니다 — 확인 필요."}
            </p>
          )}
        </div>
      )}

      {/* ③ 기간 분석 — NBL2611-V10-P: 엔진 echo(`periodEvaluation`)로 분기한다. */}
      {showPeriodTable && (
        <div className="px-4 py-3 bg-muted/20 border-b border-border">
          <p className="text-xs font-medium text-muted-foreground mb-2">기간 분석</p>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
            <span className="text-muted-foreground">전체 보유일수</span>
            <span className="font-mono tabular-nums text-right">{judgment.totalOwnershipDays.toLocaleString("ko-KR")}일</span>
            <span className="text-muted-foreground">사업용 사용일수</span>
            <span className="font-mono tabular-nums text-right">{judgment.effectiveBusinessDays.toLocaleString("ko-KR")}일</span>
            <span className="text-muted-foreground">사업용 비율</span>
            <span className="font-mono tabular-nums text-right">{(judgment.businessUseRatio * 100).toFixed(1)}%</span>
            {judgment.gracePeriodDays > 0 && (
              <>
                <span className="text-muted-foreground">유예기간 가산</span>
                <span className="font-mono tabular-nums text-right">{judgment.gracePeriodDays.toLocaleString("ko-KR")}일</span>
              </>
            )}
          </div>
        </div>
      )}
      {/* NBL-STATE-HISTORY-U2 — 건축물 이력(일 단위 구간)으로 판정한 경우: 구간표 + 영 §168조의6 기준. 고지는 아래 「주의사항」(엔진 warnings)이 맡는다. */}
      {periodEval.basis === "state_history" && periodEval.stateHistory && (
        <NblStateHistoryPeriodTable
          stateHistory={periodEval.stateHistory}
          totalOwnershipDays={judgment.totalOwnershipDays}
          effectiveBusinessDays={judgment.effectiveBusinessDays}
          gracePeriodDays={judgment.gracePeriodDays}
          isNonBusiness={isNonBusiness}
        />
      )}
      {/* NBL-STATE-HISTORY-E3-④ — 13호(무주택 1세대 1필지 나지)가 사업용 구간을 정했을 때만(엔진 echo `periodEvaluation.vacantLot`). 이력 경로·이력 OFF 경로 모두 — 키 부재 = 블록 없음. */}
      {periodEval.vacantLot && <NblVacantLotPeriodNote vacantLot={periodEval.vacantLot} graceJudged={periodEval.graceJudged} />}
      {periodEval.basis === "state_at_transfer" && (
        <div className="px-4 py-2 border-b border-border" data-testid="nbl-period-state-at-transfer-notice">
          <p className="text-caption text-muted-foreground leading-snug">
            양도일 현재의 이용 상태를 소유기간 전체에 적용해 판정했습니다. 소유기간 중 사용기간별 일수·비율은 판정 근거가 아니어서 표시하지 않습니다 — 확인 필요.
          </p>
          {judgment.revenueTestDetail?.businessStartJudged && (
            // NBL2611-D1 (DM-01) — 수입금액비율 업종은 전 기간이 아니라 「당해 사업개시일 ~ 양도일」을 사업 구간으로 판정했다(엔진 echo).
            <p className="text-caption text-muted-foreground leading-snug mt-1" data-testid="nbl-period-revenue-start-judged-notice">
              수입금액비율 업종에 사용한 구간은 당해 사업개시일({judgment.revenueTestDetail.businessStartJudged.startDate})부터 양도일까지 {judgment.revenueTestDetail.businessStartJudged.businessDays.toLocaleString("ko-KR")}일(소유기간 {judgment.revenueTestDetail.businessStartJudged.totalOwnershipDays.toLocaleString("ko-KR")}일 중)로 보아 {NBL.CRITERIA}의 기간기준을 판정했습니다 —{" "}
              {judgment.revenueTestDetail.businessStartJudged.meets ? "충족합니다." : "충족하지 않습니다."}
            </p>
          )}
          {periodEval.graceJudged && (
            // NBL2611-V2-C1 — 유예기간을 «빈 사업기간 + 유예»로 실제 판정에 쓴 사실(엔진 echo). 충족하면 그 덕에 비사업용 잔여분이 사업용이 된 것이다.
            <p className="text-caption text-muted-foreground leading-snug mt-1" data-testid="nbl-period-grace-judged-notice">
              {NBL.UNAVOIDABLE_PERIOD}의 유예기간 {periodEval.graceJudged.gracePeriodDays.toLocaleString("ko-KR")}일(소유기간 {periodEval.graceJudged.totalOwnershipDays.toLocaleString("ko-KR")}일 중)을 사업용으로 보아 {NBL.CRITERIA}의 기간기준을 판정했습니다 —{" "}
              {periodEval.graceJudged.meets ? "충족하여 비사업용 잔여분이 없는 것으로 봅니다." : "그래도 충족하지 않습니다."}
            </p>
          )}
        </div>
      )}
      {periodEval.basis === "not_judged" && periodBasisLabels && (
        <div className="px-4 py-2 border-b border-border" data-testid="nbl-period-skipped-notice">
          <p className="text-caption text-muted-foreground leading-snug">
            {NBL.CRITERIA}의 기간기준은 이 판정에 반영되지 않았습니다. {periodBasisLabels}의 배율 × 면적으로만 판정합니다.
          </p>
        </div>
      )}

      {/* NBL-STATE-HISTORY-E3-② — 업종 영위 기간(개시·폐업)으로 과세기간별 판정을 한 경우: 연도별 수입금액비율 표. 엔진 echo가 있을 때만 — 꺼짐은 키 부재 = 표 없음. 기존 구간표는 불변. */}
      {periodEval.revenueHistory && <NblRevenuePeriodTable history={periodEval.revenueHistory} />}

      {/* ④ 면적 안분 시각화 (주택·목장 해당 시) */}
      {area && (
        <div className="px-4 py-3 border-b border-border">
          <p className="text-xs font-medium text-muted-foreground mb-2">면적 안분</p>
          <AreaBar businessArea={area.businessArea} nonBusinessArea={area.nonBusinessArea} />
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs mt-2">
            <span className="text-muted-foreground">사업용 면적</span>
            <span className="font-mono tabular-nums text-right text-emerald-700 dark:text-emerald-400">{area.businessArea.toFixed(1)} ㎡</span>
            <span className="text-muted-foreground">비사업용 면적</span>
            <span className="font-mono tabular-nums text-right text-red-700 dark:text-red-400">{area.nonBusinessArea.toFixed(1)} ㎡</span>
            {area.mixedUseBuildingRatio !== undefined && (
              <>
                <span className="text-muted-foreground">특정용도분 비율 (§168의11⑥)</span>
                <span className="font-mono tabular-nums text-right">{(area.mixedUseBuildingRatio * 100).toFixed(1)}%</span>
              </>
            )}
          </div>
          {area.contiguousNblDetail && area.contiguousNblDetail.length > 0 && (
            <div className="mt-3 rounded-md border border-border/60 overflow-hidden">
              <p className="text-caption font-medium text-muted-foreground px-2 py-1 bg-muted/30">§168의11⑤ 연접 다필지 — 취득시기순 비사업용 귀속</p>
              <table className="w-full text-caption">
                <thead>
                  <tr className="text-muted-foreground border-b border-border/60">
                    <th className="text-left font-medium px-2 py-1">필지</th>
                    <th className="text-right font-medium px-2 py-1">취득일</th>
                    <th className="text-right font-medium px-2 py-1">면적</th>
                    <th className="text-right font-medium px-2 py-1">비사업용 귀속</th>
                  </tr>
                </thead>
                <tbody>
                  {area.contiguousNblDetail.map((p, i) => (
                    <tr key={p.id} className="border-b border-border/40 last:border-0">
                      <td className="px-2 py-1">{i + 1}</td>
                      <td className="px-2 py-1 text-right font-mono tabular-nums">{formatDeemedDate(p.acquisitionDate)}</td>
                      <td className="px-2 py-1 text-right font-mono tabular-nums">{p.landArea.toFixed(1)} ㎡</td>
                      <td className={`px-2 py-1 text-right font-mono tabular-nums ${p.nonBusinessArea > 0 ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>{p.nonBusinessArea.toFixed(1)} ㎡</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!nblSurchargeExcluded && (
            <p className="text-caption text-muted-foreground mt-2 leading-snug">
              {judgmentOnly
                ? `비사업용 면적분(전체의 ${(area.nonBusinessRatio * 100).toFixed(1)}%)이 비사업용으로 판정됩니다.`
                : `비사업용 면적분(전체의 ${(area.nonBusinessRatio * 100).toFixed(1)}%)에만 중과세(${addonText})가 적용됩니다 — 중과분은 비사업용 면적비율로 안분 계산됩니다.`}{" "}
              {area.legalBasis && area.legalBasis.length > 0
                ? `(면적 안분 근거: ${area.legalBasis.join(" · ")}.)`
                : /* 근거 echo가 없는 이력 복원 결과 — 일반 안내 */
                  "(기준면적 초과분 — 주택 부수토지 영 §168의12, 건물 부수토지 「지방세법 시행령」 §101①2호, 목장 §168의10③·기타토지 §168의11①, 건축물 바닥면적 외 부속토지 §101①2호나목, 복합용도 건축물 §168의11⑥, 연접 다필지 §168의11⑤, 공장 부수토지 「지방세법 시행령」 §102①1호[별표6]·§101①1호.)"}
            </p>
          )}
        </div>
      )}

      {/* 재촌 인정 근거 (동일/연접/직선거리 30km — §153③) */}
      {judgment.residenceMatch && (
        <div className="px-4 py-3 border-b border-border">
          <p className="text-xs font-medium text-muted-foreground mb-1">재촌 인정 근거</p>
          <p className="text-xs text-foreground">{residenceMatchLabel(judgment.residenceMatch)}</p>
        </div>
      )}

      {/* ⑤ 판정 단계 타임라인 */}
      {judgment.judgmentSteps.length > 0 && (
        <div className="px-4 py-3 border-b border-border">
          <p className="text-xs font-medium text-muted-foreground mb-3">판정 과정</p>
          <ol className="space-y-2">
            {judgment.judgmentSteps.map((step) => (
              <StepItem key={step.id} step={step} />
            ))}
          </ol>
        </div>
      )}

      {/* ⑥ 경고 */}
      {judgment.warnings.length > 0 && (
        <div className="px-4 py-3 border-b border-border bg-amber-50/50 dark:bg-amber-950/20">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-1">주의사항</p>
          <ul className="space-y-1">
            {judgment.warnings.map((w, i) => (
              <li key={i} className="text-xs text-amber-700 dark:text-amber-400 flex gap-1.5">
                <span>•</span><span>{w}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ⑦ 적용 법령 */}
      {judgment.appliedLawArticles.length > 0 && (
        <div className="px-4 py-3">
          <p className="text-xs font-medium text-muted-foreground mb-2">적용 법령</p>
          <div className="flex flex-wrap gap-1.5">
            {judgment.appliedLawArticles.map((law, i) => (
              <span key={i} className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {law}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── 면적 안분 Bar ──
function AreaBar({ businessArea, nonBusinessArea }: { businessArea: number; nonBusinessArea: number }) {
  const total = businessArea + nonBusinessArea;
  if (total <= 0) return null;
  const businessPct = Math.round((businessArea / total) * 100);
  return (
    <div className="flex rounded-full overflow-hidden h-3">
      <div className="bg-emerald-400 dark:bg-emerald-600" style={{ width: `${businessPct}%` }} title={`사업용 ${businessPct}%`} />
      <div className="bg-red-400 dark:bg-red-600 flex-1" title={`비사업용 ${100 - businessPct}%`} />
    </div>
  );
}

// ── 단계별 타임라인 ──
function StepItem({ step }: { step: JudgmentStep }) {
  const { icon, iconBg, textColor } = getStepStyle(step.status);
  return (
    <li className="flex gap-3 items-start">
      <span className={`mt-0.5 flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-xs ${iconBg}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className={`text-xs font-medium ${textColor}`}>{step.label}</span>
          <span className={`text-xs ${getStatusLabel(step.status).color}`}>{getStatusLabel(step.status).text}</span>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{step.detail}</p>
        {step.legalBasis && (
          <span className="inline-block mt-1 text-micro text-muted-foreground border border-border/60 rounded px-1.5 py-0.5">{step.legalBasis}</span>
        )}
      </div>
    </li>
  );
}

function getStepStyle(status: StepStatus) {
  switch (status) {
    case "PASS":         return { icon: "✓", iconBg: "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-400", textColor: "text-foreground" };
    case "FAIL":         return { icon: "✗", iconBg: "bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-400",             textColor: "text-foreground" };
    case "SKIP":         return { icon: "→", iconBg: "bg-muted text-muted-foreground",                         textColor: "text-muted-foreground" };
    case "NOT_APPLICABLE": return { icon: "–", iconBg: "bg-muted text-muted-foreground",                       textColor: "text-muted-foreground" };
  }
}

function getStatusLabel(status: StepStatus): { text: string; color: string } {
  switch (status) {
    case "PASS":            return { text: "충족",   color: "text-emerald-700 dark:text-emerald-400" };
    case "FAIL":            return { text: "미충족", color: "text-red-700 dark:text-red-400" };
    case "SKIP":            return { text: "건너뜀", color: "text-muted-foreground" };
    case "NOT_APPLICABLE":  return { text: "해당없음", color: "text-muted-foreground" };
  }
}
