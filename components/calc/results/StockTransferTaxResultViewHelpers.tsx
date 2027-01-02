"use client";

/**
 * StockTransferTaxResultView — 서브 컴포넌트 모음 (800줄 분할)
 *
 * ResultRow · EstimatedValuationBreakdown · ProgressiveTaxBreakdown
 * RuleBadges · Warnings · UnsupportedItemsCard
 * TransferPriceFormulaCard · DeterminedTaxRows · StockAggregateResultTable
 *
 * 모두 순수 표시 컴포넌트 — hook 없음.
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { STOCK_EXIT_TAX } from "@/lib/tax-engine/legal-codes/stock";
import { RELATED_PARTY_PRICE } from "@/lib/tax-engine/legal-codes/related-party-price";
import { netAssetOnlyCitationLabel } from "@/lib/tax-engine/stock-transfer/net-asset-only-basis";
import { UNLISTED_MESSAGES } from "@/lib/tax-engine/stock-transfer/unlisted-messages";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { stockValuationBasisLines } from "@/components/calc/results/shared/stock-valuation-basis-lines";
import { FOREIGN_STOCK_FX_BORROW_TEXT } from "@/lib/calc/transfer-foreign-messages";
import { STX_CUTOFF_DATE } from "@/lib/tax-engine/data/securities-transaction-tax-rates";
import { progressiveBasisLabel } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { isMixedRateHolding } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { sumBasicDeductionByGroup } from "@/lib/tax-engine/stock-transfer/stock-basic-deduction-total";

export function fmt(n: number): string {
  return n.toLocaleString("ko-KR");
}

// ── ResultRow ──

export function ResultRow({
  label,
  value,
  highlight,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex justify-between items-center px-4 py-3 ${
        highlight ? "bg-white dark:bg-gray-900" : ""
      }`}
    >
      <span className={`text-sm ${highlight ? "font-medium text-slate-700 dark:text-slate-300" : "text-slate-600 dark:text-slate-400"}`}>
        {label}
      </span>
      <span
        className={`text-sm tabular-nums ${
          highlight ? "font-semibold text-slate-900 dark:text-slate-100" : "text-slate-700 dark:text-slate-300"
        }`}
      >
        {value.toLocaleString("ko-KR")}
      </span>
    </div>
  );
}

// ── EstimatedValuationBreakdown ──

export function EstimatedValuationBreakdown({ result }: { result: StockTransferResult }) {
  const detail = result.valuationDetail;
  if (!detail) return null;

  const isTradingHaltBypass = result.appliedRules?.includes("거래정지우회");
  const isHaltAcquisition = detail.method === "halt_acquisition_conversion";
  // 양도일만 거래정지 — 분모만 보충평가, 분자는 취득 당시 1개월 종가평균(ST-15)
  const isHaltTransferOnly = detail.method === "halt_transfer_conversion";
  // 제목 근거는 환산 경로별로 다르다 — §165⑤는 «취득 당시 비상장 · 양도 당시 코스닥·코넥스 상장» 환산에만 해당한다
  const titleCitation =
    detail.method === "post_listing_conversion"
      ? "소령 §165⑤"
      : isHaltAcquisition || isHaltTransferOnly
        ? "소령 §165③·§165④"
        : detail.method === "monthly_avg_listed"
          ? "소득세법 §99①3호 · 소령 §176의2②1호"
          : isTradingHaltBypass
            ? "소령 §165③·§165④ · §176의2②1호"
            : "소득세법 §99①4호 · 소령 §165④ · §176의2②1호";

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-5 py-4 space-y-2 dark:bg-amber-950/40">
      <p className="font-semibold text-amber-800 text-sm dark:text-amber-200">
        환산취득가 산식 분해 ({titleCitation})
      </p>
      {isHaltTransferOnly && (
        <p className="text-xs text-rose-700 dark:text-rose-300">
          양도일 거래정지·관리종목 — 양도 당시 기준시가만 비상장 보충 평가(§165④)로 산정했습니다
          (취득 당시는 1개월 종가평균).
        </p>
      )}
      {isTradingHaltBypass && !isHaltTransferOnly && (
        <p className="text-xs text-rose-700 dark:text-rose-300">
          양도일 거래정지·관리종목 — 소령 §165③에 따라 1개월 종가평균 대신 비상장 보충 평가(§165④)로 환산했습니다.
        </p>
      )}
      {isHaltAcquisition && (
        <p className="text-xs text-rose-700 dark:text-rose-300">
          취득일 거래정지·관리종목 — 소령 §165③에 따라 취득시 기준시가만 비상장 보충 평가(§165④)로
          산정했습니다 (양도시 기준시가는 1개월 종가평균 유지).
        </p>
      )}
      <div className="space-y-1 text-xs text-amber-700 font-mono dark:text-amber-300">
        {isHaltAcquisition && detail.conversionAcqStdPerShare !== undefined && (
          <>
            {detail.acquisitionNetAssetOnlyReason ? (
              <p>취득시 보충평가액 (1주당) = 순자산가치 단독 ({netAssetOnlyCitationLabel(detail.acquisitionNetAssetOnlyReason)}) = {fmt(detail.conversionAcqStdPerShare)}</p>
            ) : detail.section165_4Model === "max" ? (
              <p>
                취득시 보충평가액 (1주당) = 순손익가치 {fmt(detail.niPerShare ?? 0)}·순자산가치 {fmt(detail.naPerShare ?? 0)} 중 큰 금액
                {" "}= {fmt(detail.conversionAcqStdPerShare)} ({UNLISTED_MESSAGES.MAX_MODEL_CAPTION})
              </p>
            ) : (
              <>
                <p>
                  {/* U-34 — 우변은 가중평균(하한 전). 80% 하한이 걸리면 아래 줄이 최종값을 잇는다 · 구 이력은 가중평균 echo가 없다 */}
                  취득시 보충평가액 (1주당) ={" "}
                  <Frac
                    top={
                      <>
                        순손익가치 {fmt(detail.niPerShare ?? 0)} × {detail.isHeavyRE ? 2 : 3} + 순자산가치{" "}
                        {fmt(detail.naPerShare ?? 0)} × {detail.isHeavyRE ? 3 : 2}
                      </>
                    }
                    bottom="5"
                  />{" "}
                  = {fmt(detail.weightedAvgPerShare ?? detail.conversionAcqStdPerShare)}
                </p>
                {(detail.acquisitionNetAssetFloorApplied ?? detail.netAssetFloorApplied) &&
                  detail.weightedAvgPerShare !== undefined && (
                    <p>
                      → 순자산가치 {fmt(detail.naPerShare ?? 0)} × <Frac top="80" bottom="100" /> ={" "}
                      {fmt(detail.conversionAcqStdPerShare)} (가중평균이 순자산가치의 80%에 미달 —{" "}
                      {STOCK.ENFORCEMENT_DECREE_165_4_1_FLOOR_80})
                    </p>
                  )}
              </>
            )}
            <p>양도시 1개월 종가평균 (1주당) = {fmt(detail.conversionTransferStd ?? 0)}</p>
            <p>
              환산취득가 = 양도가액 ×{" "}
              <Frac top="취득시 보충평가액" bottom="양도시 1개월 종가평균" /> ={" "}
              {/* 당회차분 — 기신고 합산(영 §158②) 시 `acquisitionPrice` 는 합계라 환산 결과가 아니다 · 구 이력은 own 이 없다 */}
              <strong>{fmt(result.ownAcquisitionPrice ?? result.acquisitionPrice)}</strong>
            </p>
          </>
        )}
        {isHaltTransferOnly && <HaltTransferOnlyFormula result={result} />}
        {/* 취득일 거래정지·취득 후 상장·장부분실 액면가는 각자의 산식 줄이 평가 방법을 이미 보여 준다 */}
        {(detail.method === "weighted_avg" || detail.method === "net_asset_only" || isHaltTransferOnly) &&
          stockValuationBasisLines(result, { includeFloor: false }).map((line) => <p key={line}>{line}</p>)}
        {result.estimatedBase !== undefined && (
          <p>
            취득기준시가 합계 (개산공제 전) = {fmt(result.estimatedBase)}
          </p>
        )}
        {result.estimatedDeduction !== undefined && result.estimatedDeduction > 0 && (
          <p>
            개산공제 (취득기준시가 × 1%) = {fmt(result.estimatedDeduction)}
          </p>
        )}
        {detail.netAssetFloorApplied && detail.netAssetFloorValue !== undefined && (
          <p className="text-fuchsia-700 font-semibold dark:text-fuchsia-400">
            80% 하한 발동 (양도 당시): 평가액 = 순자산가치 × 80% = {fmt(detail.netAssetFloorValue)} (가중평균이 순자산가치 ×
            80%보다 적음 — 소령 §165④1호 단서)
          </p>
        )}
        {detail.acquisitionNetAssetFloorApplied && (
          <p data-testid="acq-net-asset-floor-line" className="text-fuchsia-700 font-semibold dark:text-fuchsia-400">
            80% 하한 발동 (취득 당시): 가중평균이 순자산가치 × 80%보다 적어 순자산가치 × 80%를 취득기준시가로 합니다
            (소령 §165④1호 단서)
          </p>
        )}
        {detail.section1659Detail && (
          <div className="mt-1 rounded border border-sky-200 bg-sky-50/60 px-2 py-1.5 text-sky-700 not-italic space-y-0.5 dark:text-sky-300 dark:bg-sky-950/40">
            <p className="font-semibold">§165⑨ 본체 — 양도·취득 기준시가 동일 → 소칙 §81④ 1호 월할 보정</p>
            <p>
              양도 기준시가 보정: {fmt(detail.section1659Detail.prior)} → {fmt(detail.section1659Detail.adjusted)}
            </p>
            <p>
              직전 사업연도 평가 {fmt(detail.section1659Detail.prior)} + (직전 {fmt(detail.section1659Detail.prior)} − 전전{" "}
              {fmt(detail.section1659Detail.prePrior)}) ×{" "}
              <Frac
                top={`${detail.section1659Detail.holdingMonths}개월`}
                bottom={`${detail.section1659Detail.priorBizYearMonths}개월`}
              />
            </p>
            <p>양도 기준시가가 상향되어 양도차익이 발생합니다 (취득 기준시가는 불변).</p>
          </div>
        )}
      </div>
      {result.swapComparison && (
        <SwapComparisonBlock result={result} />
      )}
    </div>
  );
}

/** 양도일만 거래정지 — 분자(1개월 평균)·분모(보충평가)·환산취득가. 분모가 0 이하면 echo가 없어 그리지 않는다 */
function HaltTransferOnlyFormula({ result }: { result: StockTransferResult }) {
  const d = result.valuationDetail;
  if (!d || d.conversionAcqStdPerShare === undefined || d.conversionTransferStd === undefined) return null;
  const isWeighted = !d.netAssetOnlyReason && d.section165_4Model !== "max";
  const weighted = isWeighted ? (
    <>
      <Frac
        top={
          <>
            순손익가치 {fmt(d.niPerShare ?? 0)} × {d.isHeavyRE ? 2 : 3} + 순자산가치 {fmt(d.naPerShare ?? 0)} ×{" "}
            {d.isHeavyRE ? 3 : 2}
          </>
        }
        bottom="5"
      />{" "}
      ={" "}
    </>
  ) : null;
  const floored = d.netAssetFloorApplied;

  return (
    <>
      <p>취득 당시 1개월 종가평균 (1주당) = {fmt(d.conversionAcqStdPerShare)}</p>
      {/* 80% 하한이 걸리면 가중평균과 평가액이 다르다 — 두 줄로 나누고 하한 안내는 아래 공통 줄이 한다 */}
      {floored && isWeighted && (
        <p>
          양도 당시 순손익·순자산 가중평균 (1주당) = {weighted}
          {fmt(d.weightedAvgPerShare ?? 0)}
        </p>
      )}
      <p>
        양도 당시 보충평가액 (1주당) = {!floored && weighted}
        {fmt(d.conversionTransferStd)}
      </p>
      <p>
        환산취득가액 = 양도가액 × <Frac top="취득 당시 1개월 종가평균" bottom="양도 당시 보충평가액" /> ={" "}
        <strong>{fmt(result.ownAcquisitionPrice ?? result.acquisitionPrice)}</strong>
      </p>
    </>
  );
}

// ── SwapComparisonBlock (B-2 §97②2호 단서) ──

export function SwapComparisonBlock({ result }: { result: StockTransferResult }) {
  const cmp = result.swapComparison;
  if (!cmp) return null;
  const applied = result.swapApplied === true;
  return (
    <div
      className={`mt-2 rounded-lg border px-4 py-3 space-y-1 text-xs ${
        applied
          ? "border-fuchsia-300 bg-fuchsia-50/70 text-fuchsia-800 dark:text-fuchsia-200 dark:bg-fuchsia-950/40"
          : "border-slate-200 bg-slate-50/60 dark:bg-slate-800/20 text-slate-600 dark:text-slate-400"
      }`}
    >
      <p className="font-semibold">
        {applied ? "§97②2호 단서 적용 — 실제 필요경비 선택" : "§97②2호 단서 비교 — 본문(개산공제) 적용"}
      </p>
      <div className="font-mono tabular-nums space-y-0.5">
        <p>가목 (환산취득가 + 개산공제) = {fmt(cmp.estimatedSide)}</p>
        <p>나목 (자본적지출 + 양도비) = {fmt(cmp.directSide)}</p>
      </div>
      {applied ? (
        <p>
          나목이 더 크므로 실제 필요경비를 적용합니다. 양도차익 계산에서 환산취득가는 차감되지 않습니다 (양도차익 = 양도가액 − 실제 필요경비).
        </p>
      ) : (
        <p>가목이 나목 이상이므로 환산취득가 + 개산공제를 필요경비로 적용합니다.</p>
      )}
    </div>
  );
}

// ── ProgressiveTaxBreakdown ──

/**
 * 누진세율 산식 분해 — **실제 적용된 세율·누진공제**로 만든다.
 *
 * 🔴 종전에는 대주주 20/25% 표(§104①11 가목2)를 **하드코딩**했다. 렌더 게이트가
 *    `progressiveDeduction > 0` 하나뿐이라 기타자산 §55 8단계(§104①1호)와
 *    §104①9호 NBL(기본세율 +10%p)도 그대로 이 카드를 탔고, 그때마다
 *    ① 「3억 이하 20% + 3억 초과 25%」 구간 합이 실제 세액과 다르고
 *    ② 「과세표준 × 25% − 누진공제」 좌변이 우변과 맞지 않는 **항등식 2중 파괴**가 났다.
 *    else 분기는 누진공제 항 자체가 없어 대주주 3억 이하가 게이트에서 걸러지는 구조상
 *    **렌더되는 전량이 거짓**이었다.
 *
 * ⇒ 항상 `taxBase × appliedRate − progressiveDeduction = calculatedTax` 한 줄로 낸다.
 *   구간 분해는 **대주주 2단 표일 때만** 보여준다(그 표에서만 「3억」이 실재하는 경계다).
 *   형제 경로(`DetailedStatementHelpers.ts`·`StockFilingFormTableHelpers.ts`)는 이미
 *   `appliedRate`를 동적으로 읽고 있어, 종전에는 같은 화면 안에서 두 표시가 모순됐다.
 *
 * 근거: 소득세법 §55①(기본세율 8단계) · §104①1호(기타자산) · §104①9호(NBL 과다소유법인)
 *      · §104①11호 가목2)(대주주 20/25%)
 */
export function ProgressiveTaxBreakdown({ result }: { result: StockTransferResult }) {
  const taxBase = result.taxBase;
  const deduction = result.progressiveDeduction ?? 0;
  const ratePct = (result.appliedRate * 100).toFixed(result.appliedRate * 100 % 1 === 0 ? 0 : 1);

  /**
   * §104①11호 가목2)의 2단 표(3억 이하 20% / 초과 25%)인가.
   * 이 표에서만 「3억」이 실재하는 구간 경계다 — §55 8단계·NBL 표는 경계가 다르다.
   */
  const isMajorTwoTier =
    result.taxCategory === "listed_major" || result.taxCategory === "unlisted_major";
  const THRESHOLD = 300_000_000; // §104①11 가목2) — 3억
  const upperPart = isMajorTwoTier ? Math.max(0, taxBase - THRESHOLD) : 0;
  const lowerPart = Math.min(taxBase, THRESHOLD);

  // 기타자산은 분류로 근거를 고른다 — §104①9호 표에는 25% 구간이 있어 「§55① 8단계」 제목이 틀린다.
  const otherAssetBasis = progressiveBasisLabel(result);
  const title = isMajorTwoTier
    ? "누진세율 산식 분해 (소득세법 §104①11호 가목2))"
    : otherAssetBasis
      ? `누진세율 산식 분해 (소득세법 ${otherAssetBasis})`
      : "누진세율 산식 분해 (소득세법 §55① 기본세율 8단계)";
  // 영 §168② 차감이 있으면 `calculatedTax`는 차감 «후»다 — 등식 우변은 차감 «전» 산출세액이어야 한다.
  const credit168 = result.clause168_2Credit;

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-5 py-4 space-y-2 dark:bg-sky-950/40">
      <p className="font-semibold text-sky-800 text-sm dark:text-sky-200">{title}</p>
      <div className="space-y-1 text-xs text-sky-700 dark:text-sky-300">
        {upperPart > 0 && (
          <>
            <p>3억 이하 분: {fmt(lowerPart)} × 20% = {fmt(Math.floor(lowerPart * 0.2))}</p>
            <p>3억 초과 분: {fmt(upperPart)} × 25% = {fmt(Math.floor(upperPart * 0.25))}</p>
          </>
        )}
        <p>
          산출세액: 과세표준 {fmt(taxBase)} × {ratePct}%
          {deduction > 0 && <> − 누진공제 {fmt(deduction)}</>} ={" "}
          <strong>{fmt(credit168 ? credit168.grossCalculatedTax : result.calculatedTax)}</strong>
          {credit168 && <> (차감 전)</>}
        </p>
        {credit168 && (
          <p>
            산출세액 {fmt(credit168.grossCalculatedTax)} − 대주주로서 납부한 세액 {fmt(credit168.deducted)} (소득세법 시행령
            §168②) = <strong>{fmt(result.calculatedTax)}</strong> (10원 미만 절사)
          </p>
        )}
      </div>
    </div>
  );
}

// ── RuleBadges ──

const RULE_BADGE: Record<string, string> = {
  "국외주식§118②준용": "bg-sky-100 text-sky-700 border-sky-200",
  "§94②우선": "bg-rose-100 text-rose-700 border-rose-200",
  "다목요건충족": "bg-rose-100 text-rose-700 border-rose-200",
  "다목요건미충족폴백": "bg-amber-100 text-amber-700 border-amber-200",
  "§168②대주주기납부차감": "bg-emerald-100 text-emerald-700 border-emerald-200",
  "80%하한": "bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200",
  "80%하한미적용": "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200",
  "단기30%": "bg-rose-100 text-rose-700 border-rose-200",
  "거래정지우회": "bg-amber-100 text-amber-700 border-amber-200",
  "취득일거래정지우회": "bg-amber-100 text-amber-700 border-amber-200",
  "§97②단서swap": "bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200",
  "KOTC중소중견비과세": "bg-emerald-100 text-emerald-700 border-emerald-200",
  "KOTC벤처비과세": "bg-emerald-100 text-emerald-700 border-emerald-200",
  "월할가산": "bg-sky-100 text-sky-700 border-sky-200",
  "의제취득일적용": "bg-amber-100 text-amber-700 border-amber-200",
  "의제취득일적용(기타자산)": "bg-amber-100 text-amber-700 border-amber-200",
  "의제취득일물가상승가산": "bg-amber-100 text-amber-700 border-amber-200",
  "장부분실액면가": "bg-amber-100 text-amber-700 border-amber-200",
  "기타자산우선§55누진": "bg-sky-100 text-sky-700 border-sky-200",
  "기본공제부동산그룹합산": "bg-sky-100 text-sky-700 border-sky-200",
  "§96③양도가액조정": "bg-emerald-100 text-emerald-700 border-emerald-200",
  "§163⑩취득가액가산": "bg-amber-100 text-amber-700 border-amber-200",
  "§163⑩1호증여의제이익가산": "bg-amber-100 text-amber-700 border-amber-200",
  "§163⑩1호증여재산가액가감": "bg-amber-100 text-amber-700 border-amber-200",
  "§163①5호분할취득원가": "bg-amber-100 text-amber-700 border-amber-200",
  "§118의17⑤취득가액": "bg-amber-100 text-amber-700 border-amber-200",
  "로트개별법": "bg-violet-100 text-violet-700 border-violet-200",
  "로트선입선출": "bg-violet-100 text-violet-700 border-violet-200",
  "로트이동평균": "bg-violet-100 text-violet-700 border-violet-200",
};

// ── RuleBadges → legalBasis 매핑 (UI 레이어, 엔진 무변경) ──
// 기존 RULE_BADGE(tone)와 별개. appliedRules 20종 전수(Record 강제 — 누락 시 컴파일 에러).
// 대주주 판정 세부 3종(F15F16·판정기준일·본인미보유)은 §157/§167의8 세부 항 모호 → 링크 보류("", tone 배지만).
const RULE_BADGE_LAW_MAP: Record<
  NonNullable<StockTransferResult["appliedRules"]>[number],
  string
> = {
  "국외주식§118②준용": "소득세법 §118②1호",
  "국외전출세§118의9": "소득세법 §118의9",
  "§94②우선": "소득세법 §94②",
  // §94①4 다목 요건 게이트 (2026-09-13) — 요건은 법 본문 + 영 §158①②
  "다목요건충족": "소득세법 시행령 §158",
  "다목요건미충족폴백": "소득세법 시행령 §158",
  "§168②대주주기납부차감": "소득세법 시행령 §168②",
  // 영 §158② 기신고분 합산 — 요건 조문은 §158②, 합산 계산의 전제는 §168②이다.
  //   배지는 «요건» 조문을 가리킨다(차감 배지가 §168②을 이미 가리킨다).
  "§158②기신고합산": "소득세법 시행령 §158②",
  "80%하한": "소득세법 시행령 §165④1",
  "80%하한미적용": "소득세법 시행령 §165④1",
  "단기30%": "소득세법 §104①11",
  "거래정지우회": "소득세법 시행령 §165③",
  "취득일거래정지우회": "소득세법 시행령 §165③",
  "§97②단서swap": "소득세법 §97②",
  "KOTC중소중견비과세": "소득세법 §94①3 나목 단서",
  "KOTC벤처비과세": "조세특례제한법 §14①7호",
  "월할가산": "소득세법 시행규칙 §81④",
  // 영 §162⑦ — 주식(§94①3호) 3호 1986.1.1. · 기타자산(§94①4호) 1호 1985.1.1.
  "의제취득일적용": STOCK.ENFORCEMENT_DECREE_162_7_3_DEEMED_STOCK,
  "의제취득일적용(기타자산)": STOCK.ENFORCEMENT_DECREE_162_7_1_DEEMED_OTHER_ASSET,
  "의제취득일물가상승가산": STOCK.ENFORCEMENT_DECREE_176_2_4_PRE_DEEMED,
  "장부분실액면가": "소득세법 §99①4",
  "기타자산우선§55누진": "소득세법 §55①",
  "기본공제부동산그룹합산": "소득세법 §103①1호",
  // 소득세법 §96③ / 시행령 §163⑩ — 특수관계인 등과의 고가양도·저가양수 가격 조정(상수는 legal-codes 단일 소스)
  "§96③양도가액조정": RELATED_PARTY_PRICE.SEC96_3,
  "§163⑩취득가액가산": RELATED_PARTY_PRICE.DECREE163_10,
  "§163⑩1호증여의제이익가산": RELATED_PARTY_PRICE.DECREE163_10_CLAUSE1,
  "§163⑩1호증여재산가액가감": RELATED_PARTY_PRICE.DECREE163_10_CLAUSE1,
  "§163①5호분할취득원가": STOCK.ENFORCEMENT_DECREE_163_1_5_SPLIT,
  "§118의17⑤취득가액": STOCK_EXIT_TAX.SECTION_118_17_5_REENTRY_ACQ_PRICE,
  "로트개별법": "소득세법 시행령 §162⑤",
  "로트선입선출": "소득세법 시행령 §162⑤",
  "로트이동평균": "소득세법 시행령 §162⑤",
  "F15F16대차사모펀드자동가산": "",
  "판정기준일특수분기": "",
  "본인미보유강제합산": "",
};

/** 배지에 보이는 글자 — 규칙 키(API `appliedRules`)는 그대로 두고 화면 말만 사용자 말로 바꾼다. 없으면 키를 그대로 쓴다. */
const RULE_LABEL: Record<string, string> = {
  "§97②단서swap": "§97②단서 적용(실제 경비)",
  "다목요건미충족폴백": "다목 요건 미충족 — 일반 규정 적용",
};

export function RuleBadges({ appliedRules }: { appliedRules: StockTransferResult["appliedRules"] }) {
  if (!appliedRules || appliedRules.length === 0) return null;
  const badgeCls = "px-2 py-0.5 rounded border text-xs font-medium";
  return (
    <div className="flex flex-wrap gap-2">
      {appliedRules.map((rule) => {
        const tone = RULE_BADGE[rule] ?? "bg-slate-100 text-slate-600 border-slate-200";
        const legalBasis = RULE_BADGE_LAW_MAP[rule];
        const label = RULE_LABEL[rule] ?? rule;
        return legalBasis ? (
          <LawArticleModal key={rule} legalBasis={legalBasis} label={label} className={`${badgeCls} ${tone}`} />
        ) : (
          <span key={rule} className={`${badgeCls} ${tone}`}>
            {label}
          </span>
        );
      })}
    </div>
  );
}

// ── Warnings ──

export function Warnings({ warnings }: { warnings: string[] }) {
  if (!warnings || warnings.length === 0) return null;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-4 py-3 space-y-1 dark:bg-amber-950/40">
      {warnings.map((w, i) => (
        <p key={i} className="text-xs text-amber-700 dark:text-amber-300">⚠ {w}</p>
      ))}
    </div>
  );
}

// ── UnsupportedItemsCard ──

/**
 * 「현재 미지원 항목」 고지 — 종전 `PrRoadmapCard`(개발용 PR 로드맵) 대체.
 *
 * ## 왜 로드맵을 없앴는가
 *
 * 종전 카드의 「PR-3 현재 / 후속 대기」는 **구현 현황과 아무 연결이 없는 하드코딩**이었다.
 * PR-3 본체(다자산·가산세·신고서)와 후속 3축(§97의2·국외전출세·해외주식)이 전부 머지된
 * 뒤에도 화면은 「PR-3 진행 중」이라고 말하고 있었다. 애초에 **내부 PR 번호는 사용자에게
 * 의미가 없다** — 사용자가 알아야 할 것은 「이 계산기가 지금 무엇을 못 하는가」다.
 *
 * ## 규율
 *
 * · 항목은 **실측 근거가 있는 것만** 적는다(「아마 안 될 것」 금지).
 * · 항목이 해소되면 **같은 PR 에서 이 문구를 지운다** — 안 그러면 이 카드가 다음 stale 표시가 된다.
 *
 * 🔴 **그 규율이 한 번 깨졌다** (2026-09-12 실측 재판정). 이 카드가 대체한 `PrRoadmapCard` 와
 *    **같은 방식으로** stale 해져 있었다 — 4항목 중 3항목이 거짓 고지였다:
 *    ① 증권거래세 커버 시작일이 `2021-01-01` 로 적혀 있었으나 매트릭스는 그보다 이른 날부터
 *       연다(`STX_CUTOFF_DATE`). 당시 세율로 정확히 계산되고 경고도 뜨지 않는 구간을
 *       「미지원」이라 말하고 있었다. (커버는 이후 2026-09-14 에 2017-04-01 까지 더 넓어졌다 —
 *       문구가 상수 보간이라 **그때는 아무것도 고칠 게 없었다**. 그게 이 수정의 목적이다.)
 *    ② 「보유현황 신고서 미생성」 — `ExitTaxHoldingReportForm`(별지 제104호서식)이 구현돼
 *       Step 4 에 마운트돼 있다. **삭제**.
 *    ③ 「국외 종목만이면 가산세 미계산」 — `pickFilingAxisInput` 이 국내·국외를 가르지 않아
 *       전부 국외인 신고도 신고 단위 1회로 산정된다(anchor FP-2-2). **삭제**.
 *    ⇒ 항목을 **추가**할 때만이 아니라 기능을 **구현**할 때도 이 목록을 역방향으로 훑을 것.
 */
export function UnsupportedItemsCard({ hasForeignStock = false }: { hasForeignStock?: boolean }) {
  const items: { title: string; detail: string }[] = [
    {
      // 🔑 날짜를 손으로 적지 않는다 — 매트릭스가 커버를 넓히면 이 문구가 **자동으로** 따라간다.
      //    종전에는 리터럴이라 커버가 2021-01-01 → 2020-04-01 로 확대된 뒤에도 옛 날짜가 남았다.
      title: `증권거래세 — ${STX_CUTOFF_DATE} 이전 양도`,
      detail:
        "당시 세율표를 지원하지 않아 현행 세율로 표시합니다. 양도소득세 계산에는 영향이 없습니다(증권거래세는 정보성 표시입니다).",
    },
    {
      title: "국외전출세 — 기준환율",
      detail: "한국은행 고시 기준환율을 자동으로 가져오지 않습니다. 직접 입력해야 합니다.",
    },
    ...(hasForeignStock ? [{ title: "국외주식 — 외화차입 환차익", detail: FOREIGN_STOCK_FX_BORROW_TEXT }] : []),
  ];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/20 px-5 py-4">
      <p className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">현재 지원하지 않는 항목</p>
      <ul className="space-y-2">
        {items.map((it) => (
          <li key={it.title} className="text-xs leading-relaxed">
            <span className="font-semibold text-slate-700 dark:text-slate-300">{it.title}</span>
            <span className="block text-slate-600 dark:text-slate-400">{it.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── TransferPriceFormulaCard (결과뷰 800줄 정책으로 이동) ──

/**
 * 양도가액 산식 카드 — per_share / total 분기 표시.
 * exchange 모드(transferPriceBreakdown 존재) 또는 split 모드는 표시 안 함.
 */
export function TransferPriceFormulaCard({
  result,
  shareCount,
  transferActualInputMode,
  perShareTransferPrice,
}: {
  result: StockTransferResult;
  shareCount: number;
  transferActualInputMode: "per_share" | "total";
  perShareTransferPrice: number;
}) {
  // 교환·분할 모드는 별도 표시 — 본 카드 미렌더.
  // 분할(lot) 모드의 양도가액은 매도 lot 합이라 폼 전역 입력 방식·1주당 단가로 등식을 만들면 거짓이 된다
  // (「직접 입력」 또는 「1주당 0 × 0주 = 총액」). 매칭 표가 그 합을 보인다.
  if (result.transferPriceBreakdown || result.lotMatchingDetail) return null;
  /**
   * 🔴 **`ownTransferPrice`(당회차분)로 등식을 맺는다.** `transferPrice` 는 영 §158②
   *    기신고분 합산 «후» 총액이라, 그것을 쓰면 「1주당 단가 × 주식수 = 총액」이
   *    **눈에 보이게 거짓**이 된다(당회차 40,000주 × 37,500 인데 2,100,000,000 이라 적힌다).
   *    합산분은 아래에 «더하는 줄»로 따로 보여 준다
   *    ([[feedback_aggregate_display_rederives_engine_value]]).
   */
  /**
   * 특수관계인 가격 조정(소득세법 §96③)이 적용됐으면 «입력한 값 × 주식수» 등식은 조정 전 거래대가와 맺는다 —
   * `ownTransferPrice`는 조정 «후» 값이라 그대로 쓰면 「1주당 단가 × 주식수 = 총액」이 눈에 보이게 거짓이 된다.
   * 조정은 바로 아래 `StockRelatedPartyPriceResultCard`가 풀어쓴다.
   */
  const rpSale = result.relatedPartyPriceAdjustment?.sale;
  const rpApplied = rpSale?.applied === true;
  const own = rpApplied ? rpSale.contractPrice : result.ownTransferPrice;
  const prior = result.priorAggregation?.transferPrice ?? 0;
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 px-4 py-3 text-sm dark:bg-emerald-950/40">
      <p className="font-semibold text-emerald-800 mb-1 dark:text-emerald-200">양도가액 산식 (§96① 실지거래가액)</p>
      {transferActualInputMode === "total" ? (
        <>
          <p className="text-emerald-900 dark:text-emerald-200">
            양도가액 합계 직접 입력 = <strong>{fmt(own)}</strong>
          </p>
          {shareCount > 0 && (() => {
            const exact = own % shareCount === 0;
            const reverse = own / shareCount;
            return (
              <p className="text-xs text-emerald-700 mt-1 dark:text-emerald-300">
                참고: 역산 1주당 단가 = {exact ? reverse.toLocaleString("ko-KR") : reverse.toFixed(4)}
                {!exact && " (정확히 떨어지지 않음 — 계산에 미사용)"}
              </p>
            );
          })()}
        </>
      ) : (
        <p className="text-emerald-900 dark:text-emerald-200">
          1주당 양도가액 {perShareTransferPrice.toLocaleString("ko-KR")} × {shareCount.toLocaleString("ko-KR")}주
          = <strong>{fmt(own)}</strong>
        </p>
      )}
      {prior > 0 && (
        <p className="text-emerald-900 mt-1 border-t border-emerald-200 pt-1 dark:text-emerald-200">
          {rpApplied && (
            <>
              조정 후 양도가액 <strong>{fmt(result.ownTransferPrice)}</strong>{" "}
            </>
          )}
          + 기신고분 합산 <strong>{fmt(prior)}</strong> (소득세법 시행령 §158②) ={" "}
          <strong>{fmt(result.transferPrice)}</strong>
        </p>
      )}
    </div>
  );
}

// ── DeterminedTaxRows ──

/**
 * 산출세액 → 결정세액 사이 행(외국납부세액공제·전자신고 세액공제·가산세)과 결정세액.
 *
 * 「계산 결과」 표가 산출세액 → 지방소득세 → 총 납부세액으로 바로 가면 공제·가산세가 있을 때
 * 표 안의 합이 맞지 않는다(가산세 카드는 다른 출력 항목이라 「핵심 결과」만 고르면 빠진다).
 * 값이 하나도 없으면 결정세액 = 산출세액이라 행을 만들지 않는다.
 */
export function DeterminedTaxRows({
  foreignCredit,
  electronicFilingCredit,
  penalty,
  manualPenalty,
  finalTax,
}: {
  foreignCredit: number;
  electronicFilingCredit: number;
  penalty: number;
  /** 가산세에 직접 입력(Q-12)이 있다 — 0이어도 행을 둔다(「핵심 결과」만 인쇄해도 표시가 남는다) */
  manualPenalty?: boolean;
  finalTax: number;
}) {
  if (foreignCredit <= 0 && electronicFilingCredit <= 0 && penalty <= 0 && !manualPenalty) return null;
  return (
    <>
      {foreignCredit > 0 && <ResultRow label="△ 외국납부세액공제 (소득세법 §118의6①1호)" value={-foreignCredit} />}
      {electronicFilingCredit > 0 && (
        <ResultRow label={`△ 전자신고 세액공제 (${STOCK.ELECTRONIC_FILING_CREDIT})`} value={-electronicFilingCredit} />
      )}
      {(penalty > 0 || manualPenalty) && (
        <ResultRow label={manualPenalty ? "＋ 가산세 (직접 입력 포함)" : "＋ 가산세 (신고불성실·납부지연)"} value={penalty} />
      )}
      <ResultRow label="결정세액 (10원 미만 절사)" value={finalTax} highlight />
    </>
  );
}

// ── MajorFlatRateBasisLines ──

/** 산출세액 아래 — 2019.12.31. 이전 양도의 대주주 단일세율 근거(ST-10 · Q-5). 같은 근거는 한 번만 */
export function MajorFlatRateBasisLines({ items }: { items: StockTransferResult[] }) {
  const lines = [
    ...new Set(
      items.flatMap((r) =>
        r.majorFlatRate
          ? [
              `${r.majorFlatRate.rate * 100}% — ${r.majorFlatRate.basis}` +
                // 매수 건이 1년 미만·이상으로 섞이면 세율이 둘이다(§104①11호 가목 1)의 30%)
                (isMixedRateHolding(r) ? " · 1년 미만 보유분은 30%" : ""),
            ]
          : [],
      ),
    ),
  ];
  return (
    <>
      {lines.map((line) => (
        <p
          key={line}
          data-testid="major-flat-rate-basis"
          className="px-4 py-2 text-caption text-slate-600 dark:text-slate-400"
        >
          적용 세율 {line}
        </p>
      ))}
    </>
  );
}

// ── StockAggregateResultTable ──

/**
 * 다종목 합산 「계산 결과」 표 — **엔진 합계(aggregate)만** 읽는다.
 *
 * 대표 `result`는 마지막 종목이라 그 값으로 그리면 「총 납부세액」이 신고서 31행 합계와 달라지고
 * (대주주 2종목 10,450,000인데 2,200,000), 마지막 종목이 비과세면 「최종 납부세액 0」이 인쇄됐다.
 * 양도가액·취득가액·필요경비는 종목마다 축이 달라 합계 한 줄로 두지 않는다 — 신고서 종목 열이 보인다.
 */
export function StockAggregateResultTable({ aggregate }: { aggregate: StockTransferAggregateResult }) {
  const a = aggregate;
  // 신고서 25-1행과 같은 축(종목 echo의 합)
  const foreignCredit = a.items.reduce((s, r) => s + (r.foreignDetail?.foreignTaxCreditApplied ?? 0), 0);
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="bg-slate-50 dark:bg-slate-800/20 px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-400">
        계산 결과 ({a.items.length}종목 합산 — 종목별 금액은 신고서의 종목 열)
      </div>
      <div className="divide-y divide-slate-100">
        <ResultRow label="양도소득금액 합계" value={a.totalTransferIncome} highlight />
        <ResultRow label="기본공제 (§103① 그룹별)" value={sumBasicDeductionByGroup(a.basicDeductionByGroup)} />
        <ResultRow label="과세표준" value={a.totalTaxBase} highlight />
        <ResultRow
          label={(a.totalClause168_2Deducted ?? 0) > 0 ? "산출세액 (영 §168② 차감 후)" : "산출세액"}
          value={a.totalCalculatedTax}
          highlight
        />
        <MajorFlatRateBasisLines items={a.items} />
        <DeterminedTaxRows
          foreignCredit={foreignCredit}
          electronicFilingCredit={a.electronicFilingCredit}
          penalty={a.totalUnderReportPenalty + a.totalLatePaymentPenalty}
          manualPenalty={a.manualPenalty !== undefined}
          finalTax={a.totalFinalTax}
        />
        <ResultRow label="지방소득세" value={a.totalLocalIncomeTax} />
      </div>
      <div className="bg-sky-50 px-4 py-3 border-t border-sky-200 dark:bg-sky-950/40">
        <div className="flex justify-between items-center">
          <span className="text-sm font-semibold text-sky-800 dark:text-sky-200">총 납부세액 (양도세 + 지방세)</span>
          <span className="text-base font-bold text-sky-900 dark:text-sky-200">
            {fmt(a.totalFinalTax + a.totalLocalIncomeTax)}
          </span>
        </div>
      </div>
    </div>
  );
}
