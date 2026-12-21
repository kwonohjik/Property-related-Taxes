"use client";

/**
 * GiftTwoStreamDetailSection — 증여세 조특법 특례 2-스트림 분리과세 상세 카드.
 *
 * GiftTaxResultView.tsx 800줄 분할 (2026-06-26).
 * specialStreamTax > 0 (창업자금 §30의5·가업승계 §30의6 특례) 또는 가업자산상당액 echo(U-17)가 있을 때만 렌더 — 그 외 null.
 * 일반 스트림(§47·§53·§56) + 특례 스트림(10%/20%, §69 배제) + 최종 합산 표시.
 */

import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Row } from "@/components/calc/results/GiftTaxResultViewHelpers";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { startupNoFilingCreditCitation } from "@/lib/tax-engine/special-treatment-citation";
import { specialStreamFormulaLabel } from "@/lib/calc/special-treatment-era-rule";
import { portionRatesText } from "@/lib/tax-engine/gift-family-business-cross-era-tax";

/**
 * 렌더 술어 — 결과뷰의 렌더 게이트와 인쇄 가용 id(`two-stream-detail`)가 함께 쓴다(RO2612 print-wiring-04).
 * U-17: 가업자산상당액 echo가 있으면 특례세액 0(사업무관 ≥ 총자산 · 상당액 ≤ 10억)이어도 산식 줄을 보인다.
 */
export function hasGiftTwoStreamDetail(result: GiftTaxResult): boolean {
  return (result.specialStreamTax != null && result.specialStreamTax > 0) || result.familyBusinessAssetEquivalent != null;
}

export function GiftTwoStreamDetailSection({ result, giftDate }: { result: GiftTaxResult; giftDate?: string }) {
  const fbDetail = result.familyBusinessAssetEquivalentDetail;
  if (!hasGiftTwoStreamDetail(result)) return null;
  const specialStreamTax = result.specialStreamTax ?? 0;
  const specialTaxLabel = specialStreamFormulaLabel(result.specialTreatmentType, giftDate, {
    eligibleValue: result.specialStreamEligibleValue,
    priorTaxPaid: result.specialStreamPriorTaxPaid,
    priorCreditLimited: result.specialStreamPriorTaxCreditLimit !== undefined,
    appraisalFee: result.specialStreamAppraisalFee,
    disasterLoss: result.specialStreamDisasterLoss,
    priorEraRates: (result.specialStreamRatePortions?.length ?? 0) > 0,
  });
  return (
    <div className="space-y-2">
      {/* 일반 스트림 */}
      {(result.ordinaryStreamTax != null && result.ordinaryStreamTax > 0) && (
        <div className="border rounded-xl overflow-hidden">
          <div className="bg-muted/30 px-4 py-2.5">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200">
              일반 증여 스트림 (§47·§53·§56·§58·§69)
            </h3>
            <div className="flex flex-wrap gap-1 mt-1">
              <LawArticleModal legalBasis="상증법 §47" label="§47 과세가액" />
              <LawArticleModal legalBasis="상증법 §53" label="§53 증여재산공제" />
              <LawArticleModal legalBasis="상증법 §56" label="§56 세율" />
              <LawArticleModal legalBasis="상증법 §58" label="§58 기납부세액공제" />
              <LawArticleModal legalBasis="상증법 §69" label="§69 신고세액공제" />
            </div>
          </div>
          <div className="divide-y divide-border">
            {/* 「산출세액」이 아니다 — ordinaryStreamTax는 §58·§69·§29 등 세액공제를 모두 차감한
                결정세액이다(gift-tax-two-stream.ts:335-338·:501). 엔진 자신의 breakdown 라벨도
                :347 「일반 스트림 납부세액」이다. */}
            <Row label="일반 증여 결정세액" value={formatKRW(result.ordinaryStreamTax)} highlight />
          </div>
        </div>
      )}
      {(result.ordinaryStreamTax == null || result.ordinaryStreamTax === 0) && (
        <div className="border rounded-xl px-4 py-3 bg-muted/10">
          <p className="text-xs text-muted-foreground">일반 스트림 없음 (일반 증여재산 없음 또는 산출세액 0)</p>
        </div>
      )}

      {/* 특례 스트림 */}
      <div className="border border-emerald-200 rounded-xl overflow-hidden">
        <div className="bg-emerald-50 dark:bg-emerald-900/20 px-4 py-2.5">
          <h3 className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
            조특법 과세특례 스트림 (§30의5·§30의6)
          </h3>
          <div className="flex flex-wrap gap-1 mt-1">
            <LawArticleModal legalBasis="조특법 §30의5" label="조특법 §30의5 창업자금" />
            <LawArticleModal legalBasis="조특법 §30의6" label="조특법 §30의6 가업승계" />
            {fbDetail && (
              <LawArticleModal legalBasis="조세특례제한법 시행령 §27의6" label="조특령 §27의6⑩ 가업자산상당액" />
            )}
          </div>
        </div>
        <div className="divide-y divide-border">
          {/* U-17 가업자산상당액 — 주식별 산식 (조특령 §27의6⑩ → 상증령 §15⑤2호 준용, 기준일=증여일) */}
          {fbDetail?.map((d, i) => (
            <Row
              key={i}
              label={
                <>
                  {`${d.name || "가업승계 특례 주식"} 가업자산상당액 = 주식 평가액 ${formatKRW(d.grossValue)} × `}
                  <Frac
                    top={`법인 총자산 ${formatKRW(d.totalAssets)} − 사업무관자산 ${formatKRW(d.sumOfNonBusiness)}`}
                    bottom={`법인 총자산 ${formatKRW(d.totalAssets)}`}
                  />
                  {d.sumOfNonBusiness >= d.totalAssets ? " (사업무관자산이 총자산 이상이라 0)" : ""}
                </>
              }
              value={formatKRW(d.assetEquivalent)}
              sub
            />
          ))}
          {(result.familyBusinessNonBusinessPortion ?? 0) > 0 && (
            <Row
              label="사업무관자산 비율분 — 특례 미적용, 일반 증여 스트림에 합산"
              value={formatKRW(result.familyBusinessNonBusinessPortion ?? 0)}
              sub
            />
          )}
          {(result.specialStreamDebt ?? 0) > 0 && (
            <Row
              label="특례 자산 채무인수 차감 (§47①)"
              value={`- ${formatKRW(result.specialStreamDebt ?? 0)}`}
              sub
              deduction
            />
          )}
          {(result.specialStreamDebtExcessToOrdinary ?? 0) > 0 && (
            <Row
              label="특례 자산가액을 넘는 인수 채무 — 버리지 않고 일반 증여 과세가액에서 차감 (§47①)"
              value={`- ${formatKRW(result.specialStreamDebtExcessToOrdinary ?? 0)}`}
              sub
              deduction
            />
          )}
          {(result.specialStreamAggregatedValue ?? 0) > 0 && (
            <Row
              label="특례 스트림 합산 과세가액 (신규 + 기간무관 종전분)"
              value={formatKRW(result.specialStreamAggregatedValue ?? 0)}
            />
          )}
          {/* 한도는 증여일 시행본(§30의5①·§30의6①) — 넘는 신규 증여분은 엔진이 일반 스트림으로 옮긴다(excessToOrdinary) */}
          {result.specialStreamEligibleValue !== undefined &&
            result.specialStreamEligibleValue < (result.specialStreamAggregatedValue ?? 0) && (
              <Row
                label="특례 한도 안 과세가액 (증여일 시행본 한도 — 넘는 신규 증여분은 일반 증여 스트림에 합산)"
                value={formatKRW(result.specialStreamEligibleValue)}
              />
            )}
          {/* 특례 자산 몫의 재해손실공제 — 상증법 §54(조특법 §30의5⑬·§30의6⑤가 상증법에 따르게 함), 별지 제10호의2서식 ㉓. 수수료(㉔)보다 먼저 뺀다 */}
          {(result.specialStreamDisasterLoss ?? 0) > 0 && (
            <Row
              label="특례분 재해손실공제 (상증법 §54 · 별지 제10호의2서식 ㉓)"
              value={`- ${formatKRW(result.specialStreamDisasterLoss ?? 0)}`}
              sub
              deduction
            />
          )}
          {/* 특례가 맡은 감정평가수수료 — 상증법 §55①(조특법 §30의5⑬·§30의6⑤), 별지 제10호의2서식 ㉔ */}
          {(result.specialStreamAppraisalFee ?? 0) > 0 && (
            <Row
              label="특례분 감정평가수수료 (상증법 §55① · 별지 제10호의2서식 ㉔)"
              value={`- ${formatKRW(result.specialStreamAppraisalFee ?? 0)}`}
              sub
              deduction
            />
          )}
          {/* 가업승계 연도 걸친 합산 — 회차 몫마다 그 증여일 시행본 세율(조특법 법률 제19199호 부칙 §35①·제19936호 부칙 §38①).
              10% 문턱은 합산 과세표준 전체에 하나 — 앞 회차가 10%로 쓴 몫만큼 뒤 회차의 10% 몫이 준다(사전-2024-법규재산-0526) */}
          {/* 몫이 0인 회차(공제가 늘어 누적이 줄었거나 합산 과세표준에서 잘림)는 세액 0이라 싣지 않는다 */}
          {result.specialStreamRatePortions
            ?.filter((x) => x.taxBase > 0)
            .map((x, i) => (
              <Row
                key={i}
                label={`${x.isCurrent ? "이번 증여분" : "종전 특례분"}(${x.giftDate}) 과세표준 몫 ${formatKRW(x.taxBase)} = ${portionRatesText(x, formatKRW)}`}
                value={formatKRW(x.tax)}
                sub
              />
            ))}
          {/* §58② 한도 echo가 없는 이전 저장 결과는 낸 세액 전액을 뺐다 — 그 값 그대로 보인다 */}
          {(result.specialStreamPriorTaxPaid ?? 0) > 0 && result.specialStreamPriorTaxCreditLimit === undefined && (
            <Row
              label="종전 특례 기납부세액 차감 (기간 무관 합산분)"
              value={`- ${formatKRW(result.specialStreamPriorTaxPaid ?? 0)}`}
              sub
              deduction
            />
          )}
          {/* 상증법 §58② 한도 — 공제 = min(낸 세액, 산출세액 × 종전 특례분 과세표준 ÷ 과세표준)(gift-special-prior-credit.ts) */}
          {(result.specialStreamPriorTaxPaid ?? 0) > 0 && result.specialStreamPriorTaxCreditLimit !== undefined && (
            <>
              <Row
                label={
                  <>
                    {`§58② 한도 = 특례 산출세액 ${formatKRW(result.specialStreamComputedTax ?? 0)} × `}
                    <Frac
                      top={`종전 특례분 과세표준 ${formatKRW(result.specialStreamPriorAddedTaxBase ?? 0)}`}
                      bottom={`과세표준 ${formatKRW(result.specialStreamTaxBase ?? 0)}`}
                    />
                  </>
                }
                value={formatKRW(result.specialStreamPriorTaxCreditLimit)}
                sub
              />
              <Row
                label={`종전 특례 기납부세액 공제 (§58 — 낸 세액 ${formatKRW(result.specialStreamPriorTaxPaid ?? 0)}과 한도 중 작은 금액)`}
                value={`- ${formatKRW(Math.min(result.specialStreamPriorTaxPaid ?? 0, result.specialStreamPriorTaxCreditLimit))}`}
                sub
                deduction
              />
            </>
          )}
          {/* 공제·세율은 증여일 시행본(엔진과 같은 연혁표 — special-treatment-eras.ts). 증여일·echo를 모르면 종전 표기 */}
          <Row
            label={`특례 스트림 세액 ${specialTaxLabel ? `= ${specialTaxLabel}` : "(10% 또는 20%)"}`}
            value={formatKRW(specialStreamTax)}
            highlight
          />
          {/* §69② 신고세액공제 배제 안내 — 항 번호는 증여일 시행본(⑩/⑪). 가업승계(§30의6)는 같은 항을 준용한다
              — 준용 조항의 항 번호도 시기마다 달라(④→⑤) 여기서는 항을 적지 않는다. */}
          {result.creditDetail?.specialTreatmentCredit === 0 && (
            <div className="px-4 py-2.5 text-caption text-amber-700 dark:text-amber-400">
              신고세액공제(§69) 배제 — {startupNoFilingCreditCitation(giftDate)}(가업승계 특례는 조특법 §30의6에서 준용): 조특법 과세특례 선택 시 신고세액공제 미적용
            </div>
          )}
        </div>
      </div>

      {/* 최종 납부세액 합산 */}
      {(result.ordinaryStreamTax ?? 0) > 0 && (
        <div className="border border-gray-300 rounded-xl overflow-hidden">
          <div className="bg-muted/50 px-4 py-2.5">
            {/* 결정세액(가산세 전) 합계다 — 가산세가 있으면 핵심 결과 카드의 「총 납부세액」과 축이 다르다(RO2612 view-gift-11) */}
            <h3 className="text-sm font-semibold">
              결정세액 합계 (일반 + 특례{result.aggregationExcludedDetail ? " + 합산배제" : ""})
            </h3>
          </div>
          <div className="divide-y divide-border">
            {/* finalTax는 합산배제 스트림(§41의3·§41의5)까지 더한 값이다
                (gift-tax-two-stream.ts:339). 두 항만 적으면 합산배제 자산이 함께 있을 때
                라벨의 합 ≠ 표시 금액이 된다 — 엔진 breakdown(:356-358)과 같은 조건으로 분기한다. */}
            <Row
              label={
                result.aggregationExcludedDetail
                  ? `= 일반 ${formatKRW(result.ordinaryStreamTax ?? 0)} + 특례 ${formatKRW(specialStreamTax)} + 합산배제 ${formatKRW(result.aggregationExcludedDetail.finalTax)}`
                  : `= 일반 ${formatKRW(result.ordinaryStreamTax ?? 0)} + 특례 ${formatKRW(specialStreamTax)}`
              }
              value={formatKRW(result.finalTax)}
              highlight
            />
          </div>
        </div>
      )}
    </div>
  );
}
