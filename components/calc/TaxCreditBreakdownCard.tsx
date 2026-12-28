"use client";

/**
 * TaxCreditBreakdownCard — 세액공제 내역 카드 (#35)
 * 상속세·증여세 결과 화면에서 TaxCreditResult 표시
 *
 * §28·§69 산출근거 펼침 (gift-tax-credit-formula-display feature):
 *   - priorGiftCreditDetail + computedTax prop 전달 시 §28 펼침 활성화
 *   - credit.filingCreditBase + credit.totalComputedTaxWithSurcharge 둘 다 있을 때 §69 펼침 활성화
 *   - 상속세·증여세 모두 echo 반환 (PR1, 2026-05-26) → §69 펼침 활성. 상속세는 §30 단기재상속공제 항목 추가 표시.
 */

import { ratePercent } from "@/lib/tax-engine/tax-utils";
import { INH } from "@/lib/tax-engine/legal-codes";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { useState } from "react";
import { FilingCreditReportedFormula } from "./FilingCreditReportedFormula";
import { FILING_CREDIT_NOT_ON_TIME_LABEL } from "@/lib/tax-engine/credits/filing-credit";
import { FILING_CREDIT_NO_BASE_LABEL } from "@/lib/tax-engine/credits/filing-credit";
import { foreignCreditClampReason } from "@/lib/tax-engine/credits/foreign-tax-credit";
import { shortTermReinheritBandLabel } from "@/lib/tax-engine/credits/short-term-reinheritance";
import { isWholeReinheritDetail } from "@/lib/tax-engine/credits/short-term-reinheritance";
import type {
  TaxCreditResult,
  PriorGiftCreditDetail,
  CalculationStep,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

// ============================================================
// 금액 인라인 표시 — 라벨(한국어) + 값
// ============================================================

function Amt({ val }: { val: number }) {
  return <span className="font-mono tabular-nums">{val.toLocaleString("ko-KR")}</span>;
}

// ============================================================
// §28 산식 빌더 (priorGiftCreditDetail + computedTax)
//   상증법 §28: 증여세액공제 = Min(종전 증여재산에 대한 산출세액, 공제한도)
//   공제한도 = 산출세액 × (가산한 증여재산의 과세표준 ÷ 합산 후 과세표준)
//   2001.1.1. 전 증여분(echo valueRatio): 산출세액 × (가산한 증여재산가액 ÷ 당해·가산 증여재산가액 합계액) — 구 §58②
// ============================================================

function buildSection28Formula(
  detail: PriorGiftCreditDetail,
  computedTax: number,
): React.ReactNode {
  const {
    priorComputedTax,
    priorAddedTaxBase,
    aggregatedTaxBase,
    creditLimit,
    priorPaidCredit,
    deceasedExclusion,
    deceasedMarginalNumerator,
    deceasedMarginalDenominator,
    valueRatio,
    timeBarredLatestRoundDate,
    roundNetTaxes,
    roundNetTaxesBelowThreshold,
  } = detail;

  return (
    <>
      <div>
        증여세액공제 = Min(종전 증여재산 산출세액, 공제한도)
      </div>
      <div className="flex flex-wrap items-baseline gap-x-1">
        = Min(<Amt val={priorComputedTax} />, <Amt val={creditLimit} />) ={" "}
        <span className="font-semibold"><Amt val={priorPaidCredit} /></span>
      </div>
      {timeBarredLatestRoundDate && (
        <div className="text-muted-foreground" data-testid="gift-credit-time-barred-note">
          ※ 가장 최근 합산 회차({timeBarredLatestRoundDate})는 증여세 부과제척기간 만료로 부과되지 아니해 그 세액을 공제하지 않고,
          그 앞의 만료되지 않은 회차 산출세액을 종전 증여재산 산출세액으로 씁니다({GIFT.PRIOR_TAX_CREDIT_PROVISO}). 합산은 그대로 합니다.
        </div>
      )}
      {roundNetTaxes && (
        <div className="text-muted-foreground" data-testid="gift-credit-round-net-taxes">
          <div>종전 증여재산 산출세액 = {roundNetTaxesBelowThreshold ? "회차마다" : "합산 회차마다"} (그 회차 산출세액 − 그 회차 납부세액공제)의 합계</div>
          {roundNetTaxes.map((r) => (
            <div key={r.giftDate} className="flex flex-wrap items-baseline gap-x-1">
              {r.giftDate}: <Amt val={r.computedTax} /> − <Amt val={r.priorTaxCredit} />
            </div>
          ))}
          <div className="flex flex-wrap items-baseline gap-x-1">
            = <Amt val={priorComputedTax} />
          </div>
          {roundNetTaxesBelowThreshold ? (
            <div>
              ※ {roundNetTaxes[roundNetTaxes.length - 1].giftDate} 회차는 그때 앞선 증여 합계가 1천만원 미만이라 앞 회차를 합산하지 않았습니다(§47②). 그 산출세액에 앞 회차
              세액이 들어 있지 않아 회차별로 더합니다(§58① · 재산세과-602 계산 방식).
            </div>
          ) : (
            <div>
              ※ 이번 합산기간이 지난 앞 회차가 가장 최근 회차의 합산기간 밖 더 이른 증여까지 합산해, 가장 최근 회차 산출세액에서
              그 앞 회차 산출세액을 빼지 않고 회차별로 계산합니다(재산세과-602).
            </div>
          )}
        </div>
      )}
      {deceasedExclusion &&
        deceasedMarginalNumerator != null &&
        deceasedMarginalDenominator != null && (
          <div className="mt-1 rounded-md bg-rose-50/60 dark:bg-rose-950/20 p-2 text-caption text-rose-700 dark:text-rose-300">
            <div>
              종전 증여재산 산출세액 = 부·모 합산 산출세액 ×{" "}
              <Frac top="생존 증여자분" bottom="부·모 합산 증여재산가액" />
            </div>
            <div className="flex flex-wrap items-baseline gap-x-1">
              = <Amt val={priorComputedTax} /> &nbsp;
              <Frac
                top={<>생존분 <Amt val={deceasedMarginalNumerator} /></>}
                bottom={<>합산 <Amt val={deceasedMarginalDenominator} /></>}
              />
            </div>
            <div className="mt-0.5 text-micro text-rose-700 dark:text-rose-400">
              ※ 증여자가 금번 증여 전 사망 — 생전 증여재산은 §47② 합산 제외 (재산-58·서일46014-11750)
            </div>
          </div>
        )}
      {valueRatio ? (
        <>
          <div className="text-gray-600 dark:text-gray-400 mt-1">
            공제한도 = 산출세액 × <Frac top="가산한 증여재산가액" bottom="당해 증여재산가액과 가산한 증여재산가액의 합계액" />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400">
            = <Amt val={computedTax} /> ×{" "}
            <Frac top={<Amt val={valueRatio.priorAddedValue} />} bottom={<Amt val={valueRatio.aggregatedValue} />} /> ={" "}
            <Amt val={creditLimit} />
          </div>
          <div className="text-micro text-gray-600 dark:text-gray-400 mt-1">
            ※ 2001.1.1. 전 증여분이라 과세표준 비율이 아니라 재산가액 비율({GIFT.PRIOR_TAX_CREDIT_LIMIT_PRE2001})입니다.
            합계액은 채무인수액을 뺀 10년 합산 증여가액으로 보았습니다 — 분모 구성 확인 필요.
          </div>
        </>
      ) : aggregatedTaxBase > 0 ? (
        <>
          <div className="text-gray-600 dark:text-gray-400 mt-1">
            공제한도 = 산출세액 × <Frac top="가산한 증여재산 과세표준" bottom="합산 후 과세표준" />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400">
            = <Amt val={computedTax} /> ×{" "}
            <Frac top={<Amt val={priorAddedTaxBase} />} bottom={<Amt val={aggregatedTaxBase} />} /> ={" "}
            <Amt val={creditLimit} />
          </div>
        </>
      ) : (
        <div className="text-rose-700 dark:text-rose-400">
          합산 후 과세표준이 0이므로 공제한도 산식 무효
        </div>
      )}
      <div className="text-micro text-gray-600 dark:text-gray-400 mt-1">
        ※ 산출세액은 세대생략 할증 전 금액
      </div>
    </>
  );
}

// ============================================================
// §29 외국납부세액공제 산식 빌더 (foreignCreditDetail)
//   상증령 §21①: 공제 = Min( 산출세액 × (국외 과세표준 ÷ 상속세 과세표준) , 외국 부과세액 )
// ============================================================

function buildSection29Formula(
  detail: NonNullable<TaxCreditResult["foreignCreditDetail"]>,
  /** 한도식 산출세액이 할증 포함 합계보다 작음 = §26(세대생략 할증 제외) 기준. 옛 이력(할증 포함)·할증 없음은 false */
  excludesSurcharge: boolean,
  /** 남은 산출세액까지만 공제한 사유 (foreignCreditClampReason) */
  clampReason: string,
): React.ReactNode {
  const {
    computedTax,
    foreignTaxPaid,
    foreignInheritanceTaxBase,
    overallTaxBase,
    creditLimit,
    creditAmount,
  } = detail;
  const beforeClamp = Math.min(creditLimit, foreignTaxPaid);

  return (
    <>
      <div>외국납부세액공제 = 한도와 외국에서 납부한 상속세액 중 작은 금액</div>
      <div className="flex flex-wrap items-baseline gap-x-1">
        = <Amt val={creditLimit} /> · <Amt val={foreignTaxPaid} /> 중 작은 금액 ={" "}
        <span className="font-semibold"><Amt val={beforeClamp} /></span>
      </div>
      {overallTaxBase > 0 ? (
        <>
          <div className="text-gray-600 dark:text-gray-400 mt-1">
            한도 = 상속세 산출세액{excludesSurcharge && "(세대생략 할증 제외)"} ×{" "}
            <Frac top="국외 상속재산 과세표준" bottom="상속세 과세표준" />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400">
            = <Amt val={computedTax} /> ×{" "}
            <Frac top={<Amt val={foreignInheritanceTaxBase} />} bottom={<Amt val={overallTaxBase} />} /> ={" "}
            <Amt val={creditLimit} />
          </div>
        </>
      ) : (
        <div className="text-rose-700 dark:text-rose-400">
          상속세 과세표준이 0이므로 한도 0
        </div>
      )}
      {creditAmount < beforeClamp && (
        <div className="text-micro text-amber-700 dark:text-amber-400 mt-1" data-testid="foreign-credit-clamp-reason">
          ※ {clampReason} → <Amt val={creditAmount} />
        </div>
      )}
      <div className="text-micro text-gray-600 dark:text-gray-400 mt-1">
        {excludesSurcharge
          ? "※ 상증령 §21① — 산출세액은 상증법 §26 산출세액(세대생략 가산액 제외)·세액공제 차감 전 금액 기준"
          : "※ 상증령 §21① — 산출세액은 세액공제 차감 전 금액 기준"}
      </div>
    </>
  );
}

// ============================================================
// §30 단기재상속 산식 빌더 (breakdown에서 §30 항목 추출)
//
// ShortTermReinheritResult.breakdown이 TaxCreditResult.breakdown에 포함됨.
// lawRef="상증법 §30" 항목 추출 → 안분 여부를 label 텍스트로 감지.
// prorationApplied=true 케이스: "재상속분 안분 (...)" 라벨 포함 시 안분 산식 표시.
// ============================================================

function buildSection30Formula(
  detail: TaxCreditResult["shortTermReinheritDetail"],
  breakdown: CalculationStep[],
  credit: TaxCreditResult,
): React.ReactNode | undefined {
  // 구조화 echo 우선 — 재산별 표 (집행 30-22-1②)
  if (detail && detail.perAsset.length > 0) {
    const {
      band,
      creditRate,
      priorComputedTax,
      priorEstateValue,
      perAsset,
      pre2020Deduction,
      creditAmount,
      limit,
    } = detail;
    const priorSum = perAsset.reduce((s, p) => s + p.priorValue, 0);
    // 전의 상속재산가액을 비운 전부 재상속 — 옛 이력은 재산가액 자리에 산출세액이 들어 있어 금액을 적지 않는다
    const whole = isWholeReinheritDetail(detail);
    const WHOLE = "미입력(전부 재상속)";
    // 상한에서 뺀 §28 공제 — 영리법인 사전증여분은 결정세액에서 따로 빼는 값이라 echo로 받는다(옛 이력은 없음)
    const corporateGiftCredit = detail.corporatePriorGiftCredit ?? 0;
    const priorGiftCredits = credit.giftTaxCredit + credit.specialTreatmentCredit + corporateGiftCredit;
    return (
      <>
        <div>
          단기재상속공제 = 전의 산출세액 × <Frac top="재상속분 재산가액" bottom="전의 상속재산가액" /> × 공제율
        </div>
        <div className="text-gray-600 dark:text-gray-400 mt-1">
          경과 구간 {shortTermReinheritBandLabel(band)} → 공제율 {(creditRate * 100).toFixed(0)}% · 전의 산출세액{" "}
          <Amt val={priorComputedTax} />, 전의 상속재산가액 {whole ? WHOLE : <Amt val={priorEstateValue} />}
        </div>
        {whole && (
          <div className="text-gray-600 dark:text-gray-400 mt-1">
            재상속분 재산가액과 전의 상속재산가액을 입력하지 않아 1차에서 상속받은 재산이 전부 다시 상속된 것으로 계산했습니다(비율 1).
          </div>
        )}
        {pre2020Deduction && (
          <div className="text-gray-600 dark:text-gray-400 mt-1">
            재상속분 재산가액 = 재상속분 재산 합계 <Amt val={pre2020Deduction.grossValue} /> − 전의 상속세 상당액{" "}
            <Amt val={pre2020Deduction.priorTaxEquivalent} /> = <Amt val={pre2020Deduction.netValue} />{" "}
            (구 §30③ · 2019.12.31. 이전 상속개시분)
            <div className="text-micro">
              ※ 전의 상속세 상당액 = 1차 상속 때 실제 부담한 상속세(신고세액공제 등 차감 후) 중 재상속 재산 몫(조심2015중3571). 합계에서 한 번 빼며, 재산별로 나눠 빼도 공제액은 몇 원의 절사 차이만 납니다.
            </div>
          </div>
        )}
        <table className="mt-1 w-full text-caption">
          <thead>
            <tr className="text-gray-600 dark:text-gray-400">
              <th className="text-left font-normal">재산</th>
              <th className="text-right font-normal">{pre2020Deduction ? "상당액을 뺀 재상속분" : "재상속분(1차가)"}</th>
              <th className="text-right font-normal">기준액</th>
              <th className="text-right font-normal">공제세액</th>
            </tr>
          </thead>
          <tbody>
            {perAsset.map((p, i) => (
              <tr key={i}>
                <td className="text-left">{p.name}</td>
                <td className="text-right font-mono tabular-nums">{whole ? WHOLE : p.priorValue.toLocaleString("ko-KR")}</td>
                <td className="text-right font-mono tabular-nums">{p.base.toLocaleString("ko-KR")}</td>
                <td className="text-right font-mono tabular-nums">{p.credit.toLocaleString("ko-KR")}</td>
              </tr>
            ))}
            <tr className="border-t border-gray-200 dark:border-gray-700 font-semibold">
              <td className="text-left">합계</td>
              <td className="text-right font-mono tabular-nums">{whole ? "" : priorSum.toLocaleString("ko-KR")}</td>
              <td></td>
              <td className="text-right font-mono tabular-nums">{creditAmount.toLocaleString("ko-KR")}</td>
            </tr>
          </tbody>
        </table>
        {detail.computedTax !== undefined ? (
          // 상한 = §26 산출세액(할증 제외) − 증여세액공제(§28·조특 특례) − 외국납부세액공제(§29), 0 하한 — 0원이어도 사유를 보인다
          <div className="text-micro text-gray-600 dark:text-gray-400 mt-1">
            {/* 2019.12.31. 이전 상속개시분의 구 §30③은 차감 규정이라 한도 조문 번호를 붙이지 않는다 */}
            {pre2020Deduction ? "공제 한도" : `${TAX_CREDIT.SHORT_TERM_REINH_LIMIT} 한도`} = 산출세액(세대생략 할증 제외) − 증여세액공제
            − 외국납부세액공제 = <Amt val={detail.computedTax} /> −{" "}
            <Amt val={priorGiftCredits} /> − <Amt val={credit.foreignTaxCredit} /> ={" "}
            <Amt val={limit} />
            {detail.computedTax - priorGiftCredits - credit.foreignTaxCredit < 0 && "(0원보다 작으면 0원)"}{" "}
            {creditAmount <= limit
              ? "≥ 공제액 → 전액 공제"
              : limit === 0
                ? "→ 공제할 한도가 없어 공제하지 않음"
                : "→ 한도까지 공제"}
            {corporateGiftCredit > 0 && (
              <div>
                ※ 증여세액공제에는 영리법인 사전증여의 공제 <Amt val={corporateGiftCredit} />이 들어 있습니다.
              </div>
            )}
          </div>
        ) : (
          <div className="text-micro text-gray-600 dark:text-gray-400 mt-1">
            {/* 2019.12.31. 이전 상속개시분의 구 §30③은 차감 규정이라 한도 조문 번호를 붙이지 않는다 */}
            {pre2020Deduction ? "공제 한도" : "§30③ 한도"}(산출세액 − §28 − §29) <Amt val={limit} />{" "}
            {creditAmount <= limit ? "≥ 공제액 → 전액 공제" : "→ 한도까지 공제"}
          </div>
        )}
        <div className="text-micro text-gray-600 dark:text-gray-400">
          {pre2020Deduction
            ? `※ ${TAX_CREDIT.SHORT_TERM_REINH_PRE2020} — 재상속분 재산 합계에서 전의 상속세 상당액을 한 번 빼고 한 줄로 계산 (원 미만 절사)`
            : "※ 상증법 §30②1호·집행 30-22-1② — 재산별 구분 계산 (원 미만 절사)"}
        </div>
      </>
    );
  }

  // legacy fallback — breakdown label-parse (구 저장 결과 호환)
  const steps = breakdown.filter((s) => s.lawRef === "상증법 §30");
  if (steps.length === 0) return undefined;
  const priorTaxStep = steps.find(
    (s) => s.label.includes("산출세액") || s.label.includes("납부세액"),
  );
  const rateStep = steps.find((s) => s.label.includes("단기재상속 공제율"));
  const limitStep = steps.find((s) => s.label?.includes("당해 산출세액 한도"));
  return (
    <>
      <div>단기재상속공제 = 전의 상속세 산출세액 × 공제율</div>
      {priorTaxStep && (
        <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400 mt-1">
          전의 산출세액 = <Amt val={priorTaxStep.amount} />
        </div>
      )}
      {rateStep && (
        <div className="flex flex-wrap items-baseline gap-x-1">
          공제율 적용 후 = <Amt val={rateStep.amount} />
        </div>
      )}
      {limitStep && (
        <div className="flex flex-wrap items-baseline gap-x-1 text-rose-700 dark:text-rose-400 mt-1">
          당해 산출세액 한도 적용: <Amt val={limitStep.amount} />
        </div>
      )}
    </>
  );
}

/**
 * 신고세액공제가 0원인 사유 — 엔진 breakdown의 사유 단계로 판정한다. 사유 단계가 없으면 null(일반 산식).
 *
 * - 조특법 특례 신고세액공제 배제(§30의5⑪ · 2022.12.31.까지 ⑩)는 **증여세** 신고에만 있다. 상속세는 특례 증여세를
 *   공제받아도 §69 신고세액공제가 배제되지 않는다 — 2026-12-20 전에는 상속세에서도 특례 공제 + 0원이면 이 사유를 보였다.
 * - 기한 내 미신고 · 공제할 신고분 세액 없음은 calcFilingCredit의 사유 라벨(FILING_CREDIT_*_LABEL).
 */
export function filingCreditZeroReason(credit: TaxCreditResult, isInheritance: boolean): string | null {
  if (credit.filingCredit !== 0) return null;
  if (!isInheritance) {
    // 옛 이력 호환 — 2026-06-11 특례 2-스트림 전환 뒤 운영 증여 결과의 일반분 creditDetail에는 이 배제 단계가 없다
    //   (gift-tax-two-stream.ts가 일반분 specialTreatment를 지움). 그 전 단일 경로 결과만 엔진이 lawRef ⑪로 남겼다.
    // 「조특법 §30의5⑩」은 2022.12.31.까지 배제 항이자 현행 특례 공제 항이라 lawRef만으로는 가리지 못한다 — 엔진 라벨 끝말까지 본다
    const excluded = credit.breakdown.find(
      (s) =>
        (s.lawRef === TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT ||
          s.lawRef === TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT_PRE_2023) &&
        s.label.endsWith("신고세액공제 배제"),
    );
    if (excluded) {
      return `신고세액공제 = 0 (${excluded.lawRef} — 창업자금·가업승계 증여세 과세특례를 적용받아 신고세액공제 배제)`;
    }
  }
  if (credit.breakdown.some((s) => s.label === FILING_CREDIT_NOT_ON_TIME_LABEL)) {
    return `신고세액공제 = 0 (${TAX_CREDIT.FILING_CREDIT} — 법정신고기한 내에 신고하지 않음)`;
  }
  if (credit.breakdown.some((s) => s.label === FILING_CREDIT_NO_BASE_LABEL)) {
    return "신고세액공제 = 0 (공제할 신고분 세액이 없음)";
  }
  return null;
}

// ============================================================
// §69 산식 빌더 (filingCreditBase + totalComputedTaxWithSurcharge)
// ============================================================

function buildSection69Formula(
  credit: TaxCreditResult,
  corporateExemption: number,
  farmlandReduction: number,
  culturalDeferral: number,
  isInheritance: boolean,
): React.ReactNode {
  const base = credit.filingCreditBase ?? 0;
  const totalWithSurcharge = credit.totalComputedTaxWithSurcharge ?? 0;
  // §69 신고세액공제율 (연도별 echo, 미전달 이력 호환 fallback 3%).
  const filingRatePct = ratePercent(credit.filingCreditRate ?? 0.03);
  const giftCredit = credit.giftTaxCredit;
  const foreign = credit.foreignTaxCredit;
  const special = credit.specialTreatmentCredit;
  const dividend = credit.excessDividendIncomeTaxCredit ?? 0;
  // 상속세 전용 — 단기재상속세액공제(§30). 증여세는 항상 0이라 분기 비활성(무영향).
  const shortTerm = credit.shortTermReinheritCredit;
  // 영리법인 면제(§3의2②) — §69①2호 "산출세액에서 공제·감면되는 금액"에 포함 → 기준세액에서 차감.
  const corp = corporateExemption;
  // 문화유산 등 징수유예(§74) — §69①1호로 기준세액에서 차감 (상속세 전용, 0이면 항 미표시)
  const cultural = culturalDeferral;
  const allOthersZero = foreign === 0 && special === 0 && shortTerm === 0;

  // 신고세액공제 0원 — 엔진이 남긴 사유 단계로 이유를 밝힌다(산식 「기준 × 율 = 0」은 사실과 어긋난다)
  const zeroReason = filingCreditZeroReason(credit, isInheritance);
  if (zeroReason) {
    return (
      <div className="text-micro text-amber-700 dark:text-amber-400">
        {zeroReason}
      </div>
    );
  }

  // 과소신고 — 신고분에만 적용한 산식
  if (credit.filingCreditReported) {
    return (
      <FilingCreditReportedFormula
        credit={credit}
        detail={credit.filingCreditReported}
        isInheritance={isInheritance}
        farmlandReduction={farmlandReduction}
        corporateExemption={corporateExemption}
      />
    );
  }

  return (
    <>
      <div>
        신고세액공제 = 신고기한 내 신고분 세액 × {filingRatePct}%
      </div>
      <div className="flex flex-wrap items-baseline gap-x-1">
        = <Amt val={base} /> × {filingRatePct}% ={" "}
        <span className="font-semibold"><Amt val={credit.filingCredit} /></span>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400 mt-1">
        신고분 세액 = (산출세액 + 세대생략 할증) − 증여세액공제
        {corp > 0 && <> − 영리법인 공제·면제</>}
        {cultural > 0 && <> − 문화유산 등 징수유예({INH.CULTURAL_HERITAGE_DEFERRAL})</>}
        {foreign > 0 && <> − 외국납부세액공제</>}
        {shortTerm > 0 && <> − 단기재상속세액공제</>}
        {special > 0 && <> − 조특 특례공제</>}
        {farmlandReduction > 0 && <> − 농지 감면세액</>}
        {dividend > 0 && <> − 초과배당 소득세 상당액</>}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400">
        = <Amt val={totalWithSurcharge} /> − <Amt val={giftCredit} />
        {corp > 0 && <> − <Amt val={corp} /></>}
        {cultural > 0 && <> − <Amt val={cultural} /></>}
        {foreign > 0 && <> − <Amt val={foreign} /></>}
        {shortTerm > 0 && <> − <Amt val={shortTerm} /></>}
        {special > 0 && <> − <Amt val={special} /></>}
        {farmlandReduction > 0 && <> − <Amt val={farmlandReduction} /></>}
        {dividend > 0 && <> − <Amt val={dividend} /></>}
        {" "}= <Amt val={base} />
      </div>
      {/* 끝수 처리는 세목별로 다르다 — 상속세는 총액 반올림 + 상속인별 최대잔여법, 증여세 §69②는 엔진 기본 절사(calcGiftTaxCredits) */}
      <div className="text-micro text-gray-600 dark:text-gray-400">
        {isInheritance ? (
          <>※ 신고분 세액 × {filingRatePct}%(원 미만 반올림) — 상속인별 금액은 합계가 같도록 나머지가 큰 상속인부터 1원씩 배분</>
        ) : (
          <>※ 신고분 세액 × {filingRatePct}%(원 미만 절사)</>
        )}
      </div>
      {allOthersZero && corp === 0 && (
        <div className="text-micro text-gray-600 dark:text-gray-400">
          (외국납부·조특 특례 미적용)
        </div>
      )}
      {special > 0 && (
        <div className="text-micro text-amber-700 dark:text-amber-400">
          ※ 조특 특례 세액공제분 차감 후 {filingRatePct}% 적용
        </div>
      )}
    </>
  );
}

// ============================================================
// CreditRow — formula prop으로 산출근거 펼침 토글 지원
// ============================================================

interface CreditRowProps {
  label: string;
  amount: number;
  lawRef?: string;
  highlight?: boolean;
  /** 산출근거 산식 (펼침). undefined 시 펼침 토글 미렌더 — 기존 동작 100% 보존 */
  formula?: React.ReactNode;
}

function CreditRow({ label, amount, lawRef, highlight, formula }: CreditRowProps) {
  const [expanded, setExpanded] = useState(false);
  // formula가 있으면 amount===0이어도 사유 안내를 위해 렌더 (신고세액공제 0원 사유 등)
  if (amount === 0 && !formula) return null;
  return (
    <div className="space-y-1">
      <div
        className={`flex items-center justify-between py-2 px-3 rounded-md ${
          highlight
            ? "bg-emerald-50 dark:bg-emerald-900/20 font-semibold"
            : "bg-gray-50 dark:bg-gray-800"
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`text-sm ${
              highlight
                ? "text-emerald-800 dark:text-emerald-200"
                : "text-gray-700 dark:text-gray-300"
            }`}
          >
            {label}
          </span>
          {lawRef && (
            <span className="text-xs text-gray-600 dark:text-gray-400">{lawRef}</span>
          )}
          {formula && (
            <button
              type="button"
              onClick={() => setExpanded((p) => !p)}
              className="text-micro text-gray-600 dark:text-gray-400 hover:text-violet-700 dark:hover:text-violet-300 transition-colors print:hidden"
              aria-expanded={expanded}
              aria-label={`${label} 산출근거 ${expanded ? "닫기" : "펼치기"}`}
            >
              {expanded ? "▲ 산출근거" : "▼ 산출근거"}
            </button>
          )}
        </div>
        <span
          className={`font-mono text-sm ${
            highlight
              ? "text-emerald-700 dark:text-emerald-300"
              : "text-blue-700 dark:text-blue-400"
          }`}
        >
          - {amount.toLocaleString("ko-KR")}
        </span>
      </div>
      {/* 접혀도 마운트 — 인쇄 시 자동 펼침 (print-only-css-toggle, RO2612 print-wiring-06) */}
      {formula && (
        <div
          className={`ml-3 px-3 py-2 text-caption text-gray-600 dark:text-gray-400 bg-gray-50/60 dark:bg-gray-900/40 rounded-md space-y-1 ${
            expanded ? "" : "hidden print:block"
          }`}
        >
          {formula}
        </div>
      )}
    </div>
  );
}

// ============================================================
// 메인 카드
// ============================================================

export interface TaxCreditBreakdownCardProps {
  credit: TaxCreditResult;
  /** 세액공제 전 세액 (공제 효과 계산용) */
  taxBeforeCredit: number;
  /** §28 산식 노출용 — GiftTaxResult.priorGiftCreditDetail (미전달 시 §28 펼침 미표시) */
  priorGiftCreditDetail?: PriorGiftCreditDetail | null;
  /** §28 산식 ⑦(할증 전) — GiftTaxResult.computedTax (미전달 시 §28 펼침 미표시) */
  computedTax?: number;
  /**
   * 영리법인 면제세액 (§3의2②) — §69 신고분 세액 산식에서 차감 항으로 표시.
   * 상속세 전용. 미전달(0) 시 면제 항 미표시 (증여세는 항상 0).
   */
  corporateExemption?: number;
  /**
   * 조특법 §71 영농자녀 농지 감면세액 — §69 신고분 세액 산식의 차감 항.
   * 엔진이 remainingTax에서 이 값을 뺀 뒤 filingCreditBase로 echo하므로
   * (inheritance-gift-tax-credit.ts:523-528·:600), 항을 적지 않으면 등식이 안 맞는다.
   * 증여세 전용. 미전달(0) 시 항 미표시.
   */
  farmlandReduction?: number;
  /**
   * 문화유산 등 징수유예(상증법 §74) — §69①1호로 신고분 세액에서 뺀 금액(엔진 echo creditDetail.filingCreditCulturalDeferral).
   * 상속세 전용. 미전달(0) 시 항 미표시 — 이 차감 전에 저장된 옛 이력은 echo가 없어 종전 등식 그대로다.
   */
  culturalDeferral?: number;
  /** 상속세 결과 카드 여부 — §69 fine-print 끝수 문구(상속세 총액 반올림·상속인별 배분 / 증여세 절사)를 고른다. 미전달 시 증여세 문구. */
  isInheritance?: boolean;
}

/** 카드를 그릴 내용이 있는지 — 공제 합계가 0원이어도 상한 때문에 외국납부·단기재상속 공제가 0원이 됐으면 그 사유를 보인다 */
export function hasTaxCreditContent(credit: TaxCreditResult | undefined): boolean {
  return (credit?.totalCredit ?? 0) > 0 || (credit?.creditCutByCap ?? 0) > 0;
}

/** 증여세 §59가 남은 산출세액까지만 공제된 사유 — 증여세는 한도 echo가 없어 엔진 계산 단계 라벨을 그대로 쓴다(옛 이력도 저장 당시 문구) */
function giftForeignClampFormula(credit: TaxCreditResult): React.ReactNode | undefined {
  const step = credit.breakdown.find((s) => s.label.startsWith("외국납부세액공제 — ") && s.label.endsWith("까지만 공제"));
  if (!step) return undefined;
  return (
    <div className="text-micro text-amber-700 dark:text-amber-400" data-testid="foreign-credit-clamp-reason">
      ※ {step.label.replace("외국납부세액공제 — ", "")} → <Amt val={step.amount} />
      {step.note && <> ({step.note})</>}
    </div>
  );
}

export function TaxCreditBreakdownCard({
  credit,
  taxBeforeCredit,
  priorGiftCreditDetail,
  computedTax,
  corporateExemption = 0,
  farmlandReduction = 0,
  culturalDeferral = 0,
  isInheritance = false,
}: TaxCreditBreakdownCardProps) {
  if (!hasTaxCreditContent(credit)) return null;

  const creditRate =
    taxBeforeCredit > 0
      ? ((credit.totalCredit / taxBeforeCredit) * 100).toFixed(1)
      : "0";

  // §28 산식 활성 조건: priorGiftCreditDetail + computedTax 모두 전달 시
  const section28Formula =
    priorGiftCreditDetail && computedTax !== undefined
      ? buildSection28Formula(priorGiftCreditDetail, computedTax)
      : undefined;

  // §29 외국납부세액공제 산식: foreignCreditDetail echo (상증령 §21① 점유비 한도 적용 시)
  //   옛 이력(할증 포함 값 저장)에 「할증 제외」 문구가 붙지 않도록 할증 포함 합계와 비교해 고른다.
  const section29Formula = credit.foreignCreditDetail
    ? buildSection29Formula(
        credit.foreignCreditDetail,
        credit.totalComputedTaxWithSurcharge !== undefined &&
          credit.foreignCreditDetail.computedTax < credit.totalComputedTaxWithSurcharge,
        foreignCreditClampReason({
          giftTaxCredit: credit.giftTaxCredit,
          specialTreatmentCredit: credit.specialTreatmentCredit,
          // 상한 echo(taxCreditCap)가 없는 옛 이력은 할증까지 공제한 결과다. 산출세액 − 증여세액공제가 상한보다 크면 그 차이가 영리법인분
          corporatePriorGiftCredit:
            credit.taxCreditCap === undefined
              ? 0
              : credit.foreignCreditDetail.computedTax - credit.giftTaxCredit - credit.taxCreditCap,
          surcharge:
            (credit.totalComputedTaxWithSurcharge ?? 0) <= (computedTax ?? credit.foreignCreditDetail.computedTax)
              ? "none"
              : credit.taxCreditCap === undefined
                ? "included"
                : "excluded",
        }),
      )
    : isInheritance
      ? undefined
      : giftForeignClampFormula(credit);

  // §30 단기재상속 산식: 구조화 echo(재산별 표) 우선, 없으면 breakdown label-parse fallback.
  //   상한 때문에 0원이 된 경우에도 echo가 있으면 사유를 보인다.
  const section30Formula =
    credit.shortTermReinheritCredit > 0 || credit.shortTermReinheritDetail
      ? buildSection30Formula(credit.shortTermReinheritDetail, credit.breakdown, credit)
      : undefined;

  // §69 산식 활성 조건: echo 두 필드 모두 존재 시 (상속세·증여세 모두 반환 — PR1)
  const section69Formula =
    credit.filingCreditBase !== undefined &&
    credit.totalComputedTaxWithSurcharge !== undefined
      ? buildSection69Formula(credit, corporateExemption, farmlandReduction, culturalDeferral, isInheritance)
      : undefined;

  return (
    <div className="border border-blue-200 dark:border-blue-800 rounded-xl overflow-hidden">
      {/* 헤더 */}
      <div className="bg-blue-50 dark:bg-blue-900/20 px-4 py-3 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-blue-800 dark:text-blue-200">
          세액공제 내역
        </h4>
        <div className="text-right">
          <p className="text-base font-bold text-blue-700 dark:text-blue-300">
            - {formatKRW(credit.totalCredit)}
          </p>
          <p className="text-xs text-blue-700 dark:text-blue-400">
            세액공제 전 세액의 {creditRate}%
          </p>
        </div>
      </div>

      {/* 공제 항목 */}
      <div className="p-3 space-y-2">
        <CreditRow
          label="증여세액공제"
          amount={credit.giftTaxCredit}
          lawRef="§28"
          formula={section28Formula}
        />
        <CreditRow
          label="외국납부세액공제"
          amount={credit.foreignTaxCredit}
          lawRef="§29 / §59"
          formula={section29Formula}
        />
        <CreditRow
          label="단기재상속공제"
          amount={credit.shortTermReinheritCredit}
          lawRef="§30"
          formula={section30Formula}
        />
        <CreditRow
          label="초과배당 소득세 상당액 공제"
          amount={credit.excessDividendIncomeTaxCredit ?? 0}
          lawRef="구 상증법 §41의2②(2020.12.22. 개정 전)"
        />
        <CreditRow
          label={`신고세액공제 (${ratePercent(credit.filingCreditRate ?? 0.03)}%)`}
          amount={credit.filingCredit}
          lawRef="§69"
          formula={section69Formula}
        />
        <CreditRow
          label="조특법 과세특례 (창업·가업)"
          amount={credit.specialTreatmentCredit}
          lawRef="조특 §30의5·§30의6"
        />
        <CreditRow
          label="세액공제 합계"
          amount={credit.totalCredit}
          highlight
        />
      </div>

      {/* 근거 조문 배지 */}
      {credit.appliedLaws.length > 0 && (
        <div className="px-3 pb-3 flex flex-wrap gap-1.5">
          {credit.appliedLaws.map((law) => (
            <span
              key={law}
              className="text-xs px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300"
            >
              {law}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
