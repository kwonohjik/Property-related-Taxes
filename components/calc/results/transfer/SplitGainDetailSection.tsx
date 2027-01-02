"use client";

type SplitPart = NonNullable<TransferTaxResult["splitDetail"]>["land"];

/** 12억 안분(영 §160①)·비과세 제외로 과세 양도차익이 양도차익보다 작아졌는가. */
function hasProration(part: SplitPart): boolean {
  return (
    part.taxableGainAfterProration !== undefined && part.taxableGainAfterProration !== part.gain
  );
}

/**
 * 부담부증여 × 소유자 분리의 비소유 파트 칸 — 엔진은 그 파트를 계산하지 않는다(입력 계약상 값이 0이다).
 * 0원·「환산취득가」·「취득시 기준시가 0 × 3%」를 찍으면 계산한 값처럼 읽히므로 「—」로 비운다(칸 설명은 표 위 한 줄).
 */
function NotOwnedCell({ testId }: { testId?: string }) {
  return <span className="text-right text-muted-foreground" data-testid={testId ?? "split-card-not-owned-cell"}>—</span>;
}

/**
 * 취득가액 셀 — §97②2호 단서 swap이 발동한 파트는 **차감되지 않았음**을 밝힌다.
 * 금액은 그대로 보여 준다(사용자가 입력·산정한 값이므로 숨기면 그것대로 혼란이다).
 */
function AcqCell({ owned, part, testId, hideNotOwned = false }: { owned: boolean; part: SplitPart; testId: string; hideNotOwned?: boolean }) {
  if (hideNotOwned && !owned) return <NotOwnedCell testId={testId} />;
  // 표의 다른 금액 칸과 같은 클래스를 쓴다 — 비소유 파트는 종전대로 취소선·연회색이다.
  const cls = owned
    ? "font-mono tabular-nums text-right"
    : "font-mono tabular-nums text-right text-muted-foreground line-through";
  if (!part.swapApplied) {
    return <span className={cls} data-testid={testId}>{part.acquisitionPrice.toLocaleString("ko-KR")}</span>;
  }
  return (
    <span className={cls} data-testid={testId}>
      <span className="line-through">{part.acquisitionPrice.toLocaleString("ko-KR")}</span>
      <span className="block text-caption font-normal text-rose-700 dark:text-rose-400">
        차감 안 됨 (§97②2호 단서 — 자본적지출·양도비 택일)
      </span>
    </span>
  );
}

/**
 * 개산공제 칸 보조 줄 — swap 파트는 엔진이 개산공제를 0으로 두지만 `stdPriceAtAcq`는 그대로 싣는다.
 * 「취득시 기준시가 × 3%」를 함께 적으면 0원과 산식이 어긋나 공제가 누락된 것처럼 읽힌다(R-c09-06).
 */
function LumpSwapNote({ testId }: { testId: string }) {
  return (
    <span className="block text-muted-foreground font-normal" data-testid={testId}>
      개산공제 미적용 ({NECESSARY_EXPENSE.SWAP_PROVISO} — 자본적지출·양도비 택일)
    </span>
  );
}

/**
 * 토지·건물 분리 양도차익 상세 (소득령 §166⑥ · §100②).
 *
 * `TransferTaxResultView`의 인라인 IIFE 블록에서 추출(R1-b) — 일괄(bundled) 자산별 카드에서도
 * 같은 산출근거를 보여주기 위해서다.
 *
 * **`<PrintSection>` 래퍼는 포함하지 않는다.** 단건 뷰는 이 컴포넌트를 감싸 인쇄 선택 출력에
 * 편입하고(id="split-detail"), 일괄 뷰는 그대로 렌더한다 — 인쇄 섹션 id·순서를 단건 뷰가
 * 계속 소유하게 해서 기존 기능을 건드리지 않는다.
 */

import { isLthdExclusionClause4Era } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { SaleSplitJudgmentBlock } from "./SaleSplitJudgmentBlock";
import { SaleSplitUnenteredNotice } from "./SaleSplitUnenteredNotice";
import { saleSplitUnenteredNotice } from "./sale-split-unentered-notice";
import { AcqSplitJudgmentBlock } from "./AcqSplitJudgmentBlock";
import { SplitNonBusinessLandBlock } from "./SplitNonBusinessLandBlock";
import { SplitCarryoverComparisonCard } from "./SplitCarryoverComparisonCard";
import { Frac, FLine } from "@/components/calc/results/shared/FormulaParts";
import {
  splitAcqBasisView,
  splitAcqModeLabel,
  splitCauseLabel,
  splitRateBasisNote,
  splitHouseBasisRateNote,
  splitRateBasisDateText,
  splitSaleApportionView,
  splitRateHoldingLines,
  summarizeSplitGain,
} from "@/lib/tax-engine/transfer-tax-split-display";
import { splitPartLthdRateText } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitNotOwnedHeaderNote } from "@/lib/tax-engine/transfer-tax-split-display";
import { formatLumpRate } from "./split-acq-text";
import { cn } from "@/lib/utils";
import { BG_NOT_OWNED_NOTE } from "@/lib/calc/bg-owner-split-result";
import { appurtenantLandLthdNoticeText } from "@/lib/tax-engine/appurtenant-land-lthd-rate";
import { NECESSARY_EXPENSE } from "@/lib/tax-engine/legal-codes/transfer-necessary-expense";

type SplitDetail = NonNullable<TransferTaxResult["splitDetail"]>;

export function SplitGainDetailSection({
  splitDetail,
  transferDate,
  assetKind,
  exemptionNote,
  saleSplitActual,
  isExempt,
  bgOwnerSplit = false,
}: {
  splitDetail: SplitDetail;
  /** 배율 초과 토지 블록의 공제·가산율 문구가 양도일로 갈린다(2028.1.1.) */
  transferDate?: string;
  /**
   * 부담부증여 × 소유자 분리(증여한 부분만 §159) — 비소유 파트는 계산하지 않았으므로 0원 열 대신 「—」로 비운다.
   * 호출부가 엔진 결과(`bgOwnedPartOfResult`)로 판정한다. 일반 소유자 분리(부담부증여 아님)는 종전대로 취소선 참고 열이다.
   */
  bgOwnerSplit?: boolean;
  /**
   * 자산 종류 — 안내 문구가 `building`일 때만 달라진다(아래 §99①1호 나목 분기).
   * 종전에는 `formData.assets[0].assetKind`를 직접 읽었으나, 일괄에서는 **자산별**로 달라지므로
   * prop으로 받는다(자산 0번 고정 참조는 다자산에서 틀린 문구를 낸다).
   */
  assetKind?: string;
  /**
   * §166⑧ 예외 근거 문구 — **엔진을 거치지 않으므로**(계획서 §15.3) 호출부가 폼에서 읽어 넘긴다.
   * 판정 결과(`splitDetail.saleSplitJudgment`)에는 사유(호)만 있고 사용자가 적은 문구는 없다.
   */
  exemptionNote?: string;
  /**
   * 사용자가 양도가액 구분 방식을 «구분 기재(actual)»로 골랐는가 — **엔진을 거치지 않는 사실**이라(일반건물은 와이어에 모드를 싣지 않는다)
   * `exemptionNote`와 같이 호출부가 폼에서 읽어 넘긴다. 엔진 echo(`splitDetail.saleApportionBasisKind`)와 **둘 다** 참일 때만 안내가 뜬다.
   */
  saleSplitActual?: boolean;
  /**
   * 전액 비과세 결과인가 — 장특공제는 과세 양도차익에 곱하는 공제라 비과세 결과에는 적용 대상이 없다.
   * 엔진 파트 echo는 보유연수·공제율을 그대로 싣기 때문에(예: 보유 15년 · 30%·0원) 설명 없이 두면 「공제율은 있는데 공제액이 없다」로 읽힌다.
   */
  isExempt?: boolean;
}) {
    const selfOwns = splitDetail.selfOwns ?? "both";
    const landIsOwned = selfOwns !== "building_only";
    const buildingIsOwned = selfOwns !== "land_only";
    const ownerLabel = selfOwns === "building_only" ? "건물" : selfOwns === "land_only" ? "토지" : null;
    // 비소유 파트 칸을 비우는가(부담부증여 소유자 분리만) — 열별로 소유 여부와 함께 읽는다.
    const hideLand = bgOwnerSplit && !landIsOwned;
    const hideBuilding = bgOwnerSplit && !buildingIsOwned;
    const colCls = (owned: boolean) =>
      owned ? "font-mono tabular-nums text-right" : "font-mono text-right text-muted-foreground line-through";
    const headerCls = (owned: boolean) =>
      owned ? "font-medium text-center" : "font-medium text-center text-muted-foreground";
    // 모드 라벨은 입력 화면 라디오·상세명세서·신고서와 **같은 어휘**다(엔진 leaf) — 구 이력(모드 echo 없음)은 실거래가.
    const acqModeLabel = (m?: "actual" | "estimated" | "appraisal" | "salesCase") => splitAcqModeLabel(m ?? "actual");
    // 개산공제율은 엔진이 적용한 율 echo를 읽는다(미등기 0.3% · 분양권 등 1%). echo가 없는 구 이력은 종전 3%.
    const lumpRateLabel = (rate?: number) => (rate !== undefined ? formatLumpRate(rate) : "3%");
    const { mixedCause, rateBasisShown } = summarizeSplitGain(splitDetail);
    // D1-4·D2-4 — 영 §163⑨ 단서 1호(토지)·2호(건물) 비교가 적용된 파트. 엔진 echo를 그대로 읽는다.
    // 두 파트에 동시에 서지 않는다(1호는 건물 매매, 2호는 토지 매매일 때만) — 하나만 렌더한다.
    const acqBasis = splitAcqBasisView(splitDetail.land) ?? splitAcqBasisView(splitDetail.building);
    const rebuildLines = splitRateHoldingLines(splitDetail);
    const houseBasisNote = splitHouseBasisRateNote(splitDetail);
    const saleApportion = splitSaleApportionView(splitDetail);
    // «구분 기재 + 두 칸 비움» 안분 흔적 — 폼 선택(호출부) ∧ 엔진 echo가 모두 참일 때만 문장이 나온다.
    const unenteredText = saleSplitUnenteredNotice(saleSplitActual, splitDetail.saleApportionBasisKind);
  return (
        <div className="rounded-lg border border-border p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-semibold">토지/건물 분리 양도차익</p>
              {ownerLabel && (
                <span className="text-xs rounded-full bg-primary/10 text-primary px-2 py-0.5 font-medium">
                  본인 신고분: {ownerLabel}
                </span>
              )}
            </div>
          </div>
          <div className="text-xs grid grid-cols-3 gap-x-2 gap-y-1">
            <span />
            <span className={headerCls(landIsOwned)}>토지{!landIsOwned && splitNotOwnedHeaderNote(splitDetail, "land")}</span>
            <span className={headerCls(buildingIsOwned)}>건물{!buildingIsOwned && splitNotOwnedHeaderNote(splitDetail, "building")}</span>
            {bgOwnerSplit && ownerLabel && (
              <span className="col-span-3 text-caption text-muted-foreground leading-snug" data-testid="split-card-bg-not-owned-note">
                {landIsOwned ? "건물" : "토지"}: {BG_NOT_OWNED_NOTE} (증여한 부분: {ownerLabel})
              </span>
            )}
            <span className="text-muted-foreground">취득 방식</span>
            {hideLand ? <NotOwnedCell testId="split-card-acq-mode-land" /> : <span className={cn(headerCls(landIsOwned), "font-normal")} data-testid="split-card-acq-mode-land">{acqModeLabel(splitDetail.land.acqMode)}</span>}
            {hideBuilding ? <NotOwnedCell testId="split-card-acq-mode-building" /> : <span className={cn(headerCls(buildingIsOwned), "font-normal")} data-testid="split-card-acq-mode-building">{acqModeLabel(splitDetail.building.acqMode)}</span>}
            {/*
              D1-3 — 토지·건물 취득원인이 다를 때만(엔진 `mixedCause`) 원인·세율 기산일 행을 낸다(같으면 종전 화면 그대로).
              값은 엔진 echo를 그대로 읽는다 — 「세율 기산일」은 파트 세율 판정에 쓰인 `appliedRateBasisDate`다.
            */}
            {mixedCause && (
              <>
                <span className="text-muted-foreground">취득 원인</span>
                {(["land", "building"] as const).map((k) => (
                  <span key={k} className={cn(headerCls(true), "font-normal")} data-testid={`split-card-cause-${k}`}>
                    {splitCauseLabel(splitDetail[k].acquisitionCause!)}
                  </span>
                ))}
                {/* 세율 기산일은 엔진이 파트별 기산일로 세율을 판정했을 때만 — 결손 등으로 자산 단위 세율이면 계산과 어긋난다. */}
                {rateBasisShown && (
                  <>
                    <span className="text-muted-foreground">세율 기산일 (소득세법 §104②)</span>
                    {(["land", "building"] as const).map((k) => (
                      <span key={k} className="font-mono tabular-nums text-right" data-testid={`split-card-rate-basis-${k}`}>
                        {splitRateBasisDateText(splitDetail[k])}
                        {splitRateBasisNote(splitDetail[k], splitDetail.building.acquisitionCause) && (
                          <span className="block text-caption font-sans font-normal text-muted-foreground text-left leading-snug">
                            {splitRateBasisNote(splitDetail[k], splitDetail.building.acquisitionCause)}
                          </span>
                        )}
                      </span>
                    ))}
                  </>
                )}
              </>
            )}
            {/*
              구주택 멸실·신축 통산(해석 (5)) — 토지 파트의 세율 보유기간이 두 구간의 합이다. `appliedRateBasisDate`는 그 합을 만드는 환산 기산일이라
              실제 취득일로 읽히지 않게 구간·합산 개월을 풀어 보인다(`mixedCause`와 무관 — 엔진 echo가 있으면 항상).
            */}
            {rebuildLines.length > 0 && (
              <div className="col-span-3 space-y-0.5 rounded-md bg-muted/40 px-2 py-1.5 text-caption leading-snug text-muted-foreground" data-testid="split-card-rate-holding">
                <span className="block font-medium text-foreground/80">토지 세율 보유기간 — 구주택 멸실·신축 통산 (서면법규과-1222 · 사전-2023-법규재산-0097)</span>
                {rebuildLines.map((line, i) => (
                  <span key={i} className="block" data-testid={`split-card-rate-holding-line-${i}`}>{line}</span>
                ))}
              </div>
            )}
            <span className="text-muted-foreground">양도가액</span>
            {hideLand ? <NotOwnedCell /> : <span className={colCls(landIsOwned)}>{splitDetail.land.transferPrice.toLocaleString("ko-KR")}</span>}
            {hideBuilding ? <NotOwnedCell /> : <span className={colCls(buildingIsOwned)}>{splitDetail.building.transferPrice.toLocaleString("ko-KR")}</span>}
            {/* 구분 기재 없이 안분한 양도가액의 산식 — 값은 엔진 echo(`saleApportionBasis`) 그대로다. */}
            {saleApportion && (
              <div className="col-span-3 space-y-0.5 text-caption text-muted-foreground leading-snug" data-testid="split-card-sale-apportion">
                <span className="block font-medium text-foreground/80">
                  양도가액 안분 (양도 당시 {saleApportion.basisName} 비율 — {saleApportion.law})
                </span>
                <FLine>
                  토지 = {saleApportion.total.toLocaleString("ko-KR")} ×{" "}
                  <Frac
                    top={`토지 ${saleApportion.basisName} ${saleApportion.landBasis.toLocaleString("ko-KR")}`}
                    bottom={`토지 ${saleApportion.landBasis.toLocaleString("ko-KR")} + 건물 ${saleApportion.buildingBasis.toLocaleString("ko-KR")}`}
                  />{" "}
                  = <span className="font-mono tabular-nums">{saleApportion.land.toLocaleString("ko-KR")}</span>
                </FLine>
                <FLine>
                  건물 = {saleApportion.total.toLocaleString("ko-KR")} − 토지 {saleApportion.land.toLocaleString("ko-KR")} ={" "}
                  <span className="font-mono tabular-nums">{saleApportion.building.toLocaleString("ko-KR")}</span>
                </FLine>
              </div>
            )}
            {/*
              🔴 **§97②2호 단서 swap이 발동한 파트는 취득가액이 차감되지 않는다**
                 (2026-09-07 UI 리뷰). 엔진은 그 파트에서 취득가액을 **전혀 빼지 않는다**
                 (`transfer-tax-split-gain.ts:248` — `… − (swapApplied ? 0 : acqPrice) − …`).
                 종전에는 환산취득가액 전액을 그대로 찍어, 억 단위 금액이 차감된 것처럼 보이는
                 표와 그것을 반영하지 않은 양도차익이 나란히 놓였다.
            */}
            <span className="text-muted-foreground">취득가액</span>
            <AcqCell owned={landIsOwned} part={splitDetail.land} testId="split-card-acq-land" hideNotOwned={bgOwnerSplit} />
            <AcqCell owned={buildingIsOwned} part={splitDetail.building} testId="split-card-acq-building" hideNotOwned={bgOwnerSplit} />
            {/*
              D1-4 — 1990.8.30. 전 상속·증여 토지: 취득가액은 평가액과 영 §164④ 가액 중 **많은 금액**이다(D2-4 — 2005.4.30. 전
              상속·증여 건물은 평가액과 영 §164⑦ 가액의 건물 몫). 두 값과 채택을 보인다
              (채택이 ②이면 위 취득가액 칸의 값은 평가액이 아니라 ② — 이 블록 없이는 입력한 평가액과 달라 보인다).
              동점은 평가액(엔진 규약). 구 이력·비교 미적용(echo 없음)은 렌더하지 않는다.
            */}
            {acqBasis && (
              <div className="col-span-3 space-y-0.5 text-caption text-muted-foreground leading-snug" data-testid="split-card-acq-basis" data-part={acqBasis.partLabel}>
                <span className="block font-medium text-foreground/80">
                  {acqBasis.partLabel} 취득가액 비교 ({acqBasis.legalBasis} — 많은 금액)
                </span>
                <FLine>
                  {acqBasis.reportedLabel} <span className="font-mono tabular-nums" data-testid="split-card-acq-basis-reported">{acqBasis.reported.toLocaleString("ko-KR")}</span>
                  {" · "}
                  {acqBasis.sec164Label} <span className="font-mono tabular-nums" data-testid="split-card-acq-basis-sec164">{acqBasis.sec164.toLocaleString("ko-KR")}</span>
                  {/* 1985.1.1. 전 토지 파트 — ③(환산취득가액)도 비교한다(3자 max). 채택되면 그 파트는 추계(개산공제·§97②2호 단서). */}
                  {acqBasis.converted !== undefined && (
                    <>
                      {" · "}
                      {acqBasis.convertedLabel} <span className="font-mono tabular-nums" data-testid="split-card-acq-basis-converted">{acqBasis.converted.toLocaleString("ko-KR")}</span>
                    </>
                  )}
                </FLine>
                <FLine>
                  채택: <span className="font-medium text-foreground/80" data-testid="split-card-acq-basis-adopted">{acqBasis.adoptedLabel}</span>{" "}
                  <span className="font-mono tabular-nums">{acqBasis.adoptedValue.toLocaleString("ko-KR")}</span>
                </FLine>
                {acqBasis.uncomparedNote && (
                  <span className="block" data-testid="split-card-acq-basis-uncompared">{acqBasis.uncomparedNote}</span>
                )}
              </div>
            )}
            <span className="text-muted-foreground">필요경비 (개산공제)</span>
            {hideLand ? <NotOwnedCell /> : <span className={colCls(landIsOwned)}>
              {splitDetail.land.appraisalDeduction.toLocaleString("ko-KR")}
              {/* base는 엔진이 실제로 쓴 값(지분 기준시가)을 노출한다 — 100% 값을 쓰면
                  지분 자산에서 산식이 표시된 개산공제를 못 만든다. */}
              {splitDetail.land.swapApplied ? <LumpSwapNote testId="split-card-lump-swap-land" /> : splitDetail.land.stdPriceAtAcq != null && (
                <span className="block text-muted-foreground font-normal" data-testid="split-card-lump-base-land">취득시 기준시가 {(splitDetail.land.lumpDeductionBase ?? splitDetail.land.stdPriceAtAcq).toLocaleString("ko-KR")} × {lumpRateLabel(splitDetail.land.lumpDeductionRate)}</span>
              )}
            </span>}
            {hideBuilding ? <NotOwnedCell /> : <span className={colCls(buildingIsOwned)}>
              {splitDetail.building.appraisalDeduction.toLocaleString("ko-KR")}
              {splitDetail.building.swapApplied ? <LumpSwapNote testId="split-card-lump-swap-building" /> : splitDetail.building.stdPriceAtAcq != null && (
                <span className="block text-muted-foreground font-normal" data-testid="split-card-lump-base-building">취득시 기준시가 {(splitDetail.building.lumpDeductionBase ?? splitDetail.building.stdPriceAtAcq).toLocaleString("ko-KR")} × {lumpRateLabel(splitDetail.building.lumpDeductionRate)}</span>
              )}
            </span>}
            {/*
              S3-1 — 개별주택가격(부수토지 포함 결합 공시)을 토지·건물 기준시가 비율로 **비례 안분**한 내역.
              엔진이 `stdSplit`을 실을 때(일반 주택 비-별개)만 렌더하고 그 값을 **그대로 읽는다**(재계산 금지 —
              `feedback_engine_result_display_drift`). 건물분은 잔액 흡수(`개별주택가격 − 토지분`)다.
              `stdSplit`이 없는 결과(별개 취득·일반건물·종전 저장 이력의 뺄셈 결과)는 아래 종전 안내를 유지한다.
            */}
            {splitDetail.stdSplit && (
              <div className="col-span-3 space-y-0.5 text-caption text-muted-foreground leading-snug" data-testid="split-std-split-detail">
                <span className="block font-medium text-foreground/80">
                  개별주택가격 분할 (취득시 — 소득세법 §99①1호 라목·시행령 §166⑥)
                </span>
                <FLine>
                  토지분 기준시가 = 개별주택가격 {splitDetail.stdSplit.housingTotal.toLocaleString("ko-KR")} ×{" "}
                  <Frac
                    top={`토지 기준시가 ${splitDetail.stdSplit.landStd.toLocaleString("ko-KR")}`}
                    bottom={`토지 기준시가 ${splitDetail.stdSplit.landStd.toLocaleString("ko-KR")} + 건물 기준시가 ${splitDetail.stdSplit.buildingStd.toLocaleString("ko-KR")}`}
                  />{" "}
                  = <span className="font-mono tabular-nums" data-testid="split-std-split-land">{splitDetail.stdSplit.landBasis.toLocaleString("ko-KR")}</span>
                </FLine>
                <FLine>
                  건물분 기준시가 = 개별주택가격 {splitDetail.stdSplit.housingTotal.toLocaleString("ko-KR")} − 토지분{" "}
                  {splitDetail.stdSplit.landBasis.toLocaleString("ko-KR")} ={" "}
                  <span className="font-mono tabular-nums" data-testid="split-std-split-building">{splitDetail.stdSplit.buildingBasis.toLocaleString("ko-KR")}</span>
                </FLine>
              </div>
            )}
            {/* V-7 — 취득가액 총액을 취득 당시 감정평가가액 비율로 나눈 경우(엔진 echo). 기준시가 비율이면 줄을 내지 않는다. */}
            {splitDetail.acqApportionBasisKind === "appraisal" && (
              <span className="col-span-3 text-caption text-muted-foreground leading-snug" data-testid="split-acq-apportion-appraisal">
                취득가액은 취득 당시 토지·건물 감정평가가액 비율로 나눴습니다 (소득세법 §100②·부가가치세법 시행령 §64①1호 단서).
              </span>
            )}
            {!splitDetail.stdSplit && splitDetail.building.stdPriceDerivedFromTotal && (
              <span className="col-span-3 text-caption text-muted-foreground leading-snug">
                {/* 결함 표식이 아니다 — 의미가 propertyType별로 정반대다.
                    일반 건물은 가목·나목이 각각 공시되므로 총액에서 안분한 값이 한시 후퇴다.
                    주택(라목)은 이제 `stdSplit`(비례 안분)이 위에서 표시된다 — 이 갈래의 주택 문구는
                    `stdSplit`이 없는 종전 저장 이력(뺄셈으로 계산된 결과 스냅샷)에서만 보인다. */}
                {assetKind === "building"
                  ? "건물 취득시 기준시가를 직접 입력하지 않아 결합 총액에서 안분한 값입니다 — 건물 취득일 기준 고시분을 입력하면 더 정확합니다 (소득세법 §99①1호 나목)."
                  : "개별주택가격(부수토지 포함)에서 토지분을 분리한 값입니다 (소득세법 시행령 §163⑥2호가목)."}
              </span>
            )}
            {/*
              🔴 **자본적지출·양도비 행이 없었다** (2026-09-07 UI 리뷰). 엔진 산식은
                 `gain = 양도가액 − 취득가액 − effectiveDirect − 개산공제`
                 (`transfer-tax-split-gain.ts:248~249`)이고, 실지취득가액 파트는
                 `effectiveAppraisalDed: 0 / effectiveDirect: directExp`다(:338~341).
                 ⇒ 가장 흔한 실가 분리취득 사안에서 표는 「필요경비(개산공제) 0」만 찍고
                 실제 차감된 자본적지출·양도비(자산 단위 양도비 안분분 포함)는 **어디에도 없었다** —
                 표만으로 양도차익을 재현할 수 없었다.
            */}
            {(splitDetail.land.directExpenses > 0 || splitDetail.building.directExpenses > 0) && (
              <>
                <span className="text-muted-foreground">자본적지출·양도비</span>
                {hideLand ? <NotOwnedCell /> : <span className={colCls(landIsOwned)}>{splitDetail.land.directExpenses.toLocaleString("ko-KR")}</span>}
                {hideBuilding ? <NotOwnedCell /> : <span className={colCls(buildingIsOwned)}>{splitDetail.building.directExpenses.toLocaleString("ko-KR")}</span>}
              </>
            )}
            <span className="text-muted-foreground">양도차익</span>
            {hideLand ? <NotOwnedCell /> : <span className={cn(colCls(landIsOwned), landIsOwned && "font-semibold")}>{splitDetail.land.gain.toLocaleString("ko-KR")}</span>}
            {hideBuilding ? <NotOwnedCell /> : <span className={cn(colCls(buildingIsOwned), buildingIsOwned && "font-semibold")}>{splitDetail.building.gain.toLocaleString("ko-KR")}</span>}
            {/*
              🔴 **장특공제액의 base는 12억 안분 후 과세 양도차익이다** (2026-09-07 UI 리뷰).
                 `calcLongTermHoldingDeduction`의 split 분기는
                 `applyRate(taxableGainAfterProration, rate)`로 계산한다(`transfer-tax-lthd.ts:388~405`).
                 1세대1주택 고가주택(12억 초과)·부수토지 비과세 제외(G-3) 사안에서는
                 `taxableGainAfterProration < gain`이라 「양도차익 × 공제율 ≠ 장특공제액」이 되고,
                 12억 안분이 적용된 사실 자체가 이 카드에서 사라졌다. 두 값이 다를 때만 행을 낸다.
                 라벨은 「12억 안분」이라 적지 않는다(OH-43) — G-3 부수토지 제외는 안분이 아니고,
                 과거 양도분의 기준금액은 9억·6억이다.
            */}
            {(hasProration(splitDetail.land) || hasProration(splitDetail.building)) && (
              <>
                <span className="text-muted-foreground">과세 양도차익 (비과세분 제외 후)</span>
                {hideLand ? <NotOwnedCell /> : <span className={colCls(landIsOwned)}>
                  {(splitDetail.land.taxableGainAfterProration ?? splitDetail.land.gain).toLocaleString("ko-KR")}
                </span>}
                {hideBuilding ? <NotOwnedCell /> : <span className={colCls(buildingIsOwned)}>
                  {(splitDetail.building.taxableGainAfterProration ?? splitDetail.building.gain).toLocaleString("ko-KR")}
                </span>}
              </>
            )}
            {/* 원인이 다르면 보유연수(장특 — 상속개시일부터)와 세율 기산일(피상속인 취득일부터)이 다른 개념임을 라벨로 가른다. */}
            <span className="text-muted-foreground">{mixedCause ? "보유연수 (장기보유특별공제)" : "보유연수"}</span>
            {hideLand ? <NotOwnedCell /> : <span className={colCls(landIsOwned)}>{splitDetail.land.holdingYears}년</span>}
            {hideBuilding ? <NotOwnedCell /> : <span className={colCls(buildingIsOwned)}>{splitDetail.building.holdingYears}년</span>}
            {/* 토지 보유연수와 세율 구간이 어긋나 보이는 자리 — 토지 세율은 주택부수토지로서의 보유기간으로 판정했다(엔진 echo 게이트). */}
            {houseBasisNote && (
              <span className="col-span-3 text-caption text-muted-foreground leading-snug" data-testid="split-card-house-basis-rate">{houseBasisNote}</span>
            )}
            <span className="text-muted-foreground">{isLthdExclusionClause4Era(transferDate) ? "공제율" : "장특공제율"}</span>
            {hideLand ? <NotOwnedCell /> : <span className={colCls(landIsOwned)}>{splitPartLthdRateText(splitDetail.land)}</span>}
            {hideBuilding ? <NotOwnedCell /> : <span className={colCls(buildingIsOwned)}>{splitPartLthdRateText(splitDetail.building)}</span>}
            <span className="text-muted-foreground">{isLthdExclusionClause4Era(transferDate) ? "공제액" : "장특공제액"}</span>
            {hideLand ? <NotOwnedCell /> : <span className={colCls(landIsOwned)}>{splitDetail.land.longTermDeduction.toLocaleString("ko-KR")}</span>}
            {hideBuilding ? <NotOwnedCell /> : <span className={colCls(buildingIsOwned)}>{splitDetail.building.longTermDeduction.toLocaleString("ko-KR")}</span>}
            {isExempt && (
              <span className="col-span-3 text-caption text-muted-foreground leading-snug" data-testid="split-card-exempt-lthd-note">
                비과세 — 장기보유특별공제 없음
              </span>
            )}
            {/* 기본통칙 95-0…1 — 토지가 주택보다 먼저 취득돼 토지분 공제율이 「표1·표2 중 큰 공제율」로 정해졌다(엔진 echo를 그대로 읽는다). */}
            {splitDetail.land.appurtenantLthd?.changedFromOwnYears && landIsOwned && !isExempt && (
              <span className="col-span-3 text-caption text-muted-foreground leading-snug" data-testid="split-card-appurtenant-lthd-note">
                {appurtenantLandLthdNoticeText({
                  landHoldingYears: splitDetail.land.holdingYears,
                  houseHoldingYears: splitDetail.land.appurtenantLthd.houseHoldingYears,
                  table1Rate: splitDetail.land.appurtenantLthd.table1Rate,
                  table2Rate: splitDetail.land.appurtenantLthd.table2Rate,
                  table1Applied: splitDetail.land.appurtenantLthd.table1Applied,
                  basis: splitDetail.land.appurtenantLthd.basis,
                })}
              </span>
            )}
          </div>
          {/* 배율 초과 부수토지(비사업용 토지) 파트 — 있을 때만(#17). 열 값(토지 이내분)과 합쳐야 자산 과세 양도차익·장특과 맞는다. */}
          {splitDetail.nonBusinessLandPart && <SplitNonBusinessLandBlock nb={splitDetail.nonBusinessLandPart} transferDate={transferDate} />}
          {/*
            §100③ 판정 — **구분 기재가 있고 안분값도 산출된 경우에만** 채워진다. 일괄양도는
            비교 대상이 없어 판정하지 않으므로 이 블록도 뜨지 않는다(엔진 계약 그대로).
          */}
          {/* 취득 당시 계약서 구분금액의 §100③ 판정(#17-6) — 계약서 구분금액을 입력한 같은 날 취득 주택에서만 존재한다. */}
          {splitDetail.acqSplitJudgment && <AcqSplitJudgmentBlock j={splitDetail.acqSplitJudgment} />}
          {/* «구분 기재 + 두 칸 비움» — 판정이 비는 자리(구분 기재 없이 안분)에서만 뜬다. 판정과 배타. */}
          {unenteredText && <SaleSplitUnenteredNotice text={unenteredText} />}
          {splitDetail.saleSplitJudgment && (
            <SaleSplitJudgmentBlock
              j={splitDetail.saleSplitJudgment}
              {...(exemptionNote ? { exemptionNote } : {})}
            />
          )}
          {/* 파트 이월과세(§97의2①) 판정·비교 — 엔진 echo가 있을 때만(P2 C). 구 이력·이월과세 아님은 렌더하지 않는다. */}
          {splitDetail.carryoverEvent && <SplitCarryoverComparisonCard splitDetail={splitDetail} />}
        </div>
  );
}
