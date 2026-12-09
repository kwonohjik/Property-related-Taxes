"use client";

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import type { ExcessDividendDetail } from "@/lib/tax-engine/gift-deemed/types";
import { EXCESS_DIVIDEND_PRE2018_SURCHARGE_CHECK } from "@/lib/tax-engine/excess-dividend-gift-tax-credit";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";

// ─────────────────────────────────────────────────────────────
// §41의2 초과배당 상세 섹션 (ExcessDividendDetail echo)
// ─────────────────────────────────────────────────────────────

export function ExcessDividendDetailSection({ detail }: { detail: ExcessDividendDetail }) {
  const [showCalcDetail, setShowCalcDetail] = useState(true);

  // 율표 세트 표시 라벨
  const rateTableLabel =
    detail.appliedRateTableSet === "4bracket_2016"
      ? "4구간 율표 (2016년 배당)"
      : detail.appliedRateTableSet === "5bracket_2017"
        ? "5구간 율표 (2017년 배당)"
        : detail.appliedRateTableSet === "6bracket_2018"
          ? "6구간 율표 (2018.1.1.~2021.3.15. 배당)"
          : detail.appliedRateTableSet === "7bracket_2021"
            ? "7구간 율표 (2021.3.16.~2024.3.21. 배당)"
            : detail.appliedRateTableSet === "7bracket_2024"
              ? "7구간 율표 (2024.3.22 이후)"
              : null;

  // 소득세 모드 표시 라벨
  const incomeTaxModeLabel: Record<string, string> = {
    undetermined: "미확정 — 율표 자동",
    separate: "분리과세 확정",
    comprehensive: "종합과세 확정",
    exempt: "비과세",
  };

  return (
    <>
      {/* ── A: 초과배당금액 자동산정 내역 ── */}
      <div
        className="rounded-lg border border-sky-200 bg-sky-50/40 p-4 dark:bg-sky-950/40"
        data-testid="ed-calc-detail"
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-sky-800 dark:text-sky-200">
            초과배당금액 자동산정 내역 (시행령 §31의2②)
          </span>
          <ExpandToggleButton
            open={showCalcDetail}
            onClick={() => setShowCalcDetail(!showCalcDetail)}
            tone="sky"
          />
        </div>

        <div className={showCalcDetail ? "mt-3 block" : "mt-3 hidden print:block"}>
          {/* 특수관계인 1인 단위(법 §41의2① 「본인이」) — 수증자가 여럿이면 아래 내역이 누구의 값인지 먼저 보인다 */}
          {detail.donees && detail.donees.length > 1 && (
            <table className="mb-3 w-full text-sm" data-testid="ed-donee-table">
              <thead>
                <tr className="text-xs text-sky-700 dark:text-sky-300">
                  <th className="py-1 text-left font-medium">수증자</th>
                  <th className="py-1 text-right font-medium">① 가액</th>
                  <th className="py-1 text-right font-medium">초과배당금액</th>
                  <th className="py-1 pl-2 text-right font-medium">비고</th>
                </tr>
              </thead>
              <tbody>
                {detail.donees.map((d) => (
                  <tr key={d.id} className="border-t border-sky-100">
                    <td className="py-1.5 pr-2 text-sky-800 dark:text-sky-200">{d.name}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(d.excessBeforeRatio)}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(d.excessDividendAmount)}</td>
                    <td className="py-1.5 pl-2 text-right text-xs text-muted-foreground">
                      {[d.id === detail.targetDoneeId ? "계산 대상" : "", d.isForProfitCorp ? "영리법인 — 과세 제외" : ""]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <table className="w-full text-sm">
            <tbody>
              <tr className="border-t border-sky-100">
                <td className="py-1.5 pr-2 text-muted-foreground">법인 전체 배당총액</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(detail.totalDividend)}
                </td>
              </tr>
              <tr className="border-t border-sky-100">
                <td className="py-1.5 pr-2 text-muted-foreground">수증자 본인 비례배당액 (본인 지분율 × 총배당)</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(detail.proportionalDividend)}
                </td>
              </tr>
              <tr className="border-t border-sky-100">
                <td className="py-1.5 pr-2 text-muted-foreground">① 가액 (실수령 − 비례배당)</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(detail.excessBeforeRatio)}
                </td>
              </tr>
              <tr className="border-t border-sky-100">
                <td className="py-1.5 pr-2 text-muted-foreground">최대주주등 과소배당금액</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(detail.majorShortfall)}
                </td>
              </tr>
              <tr className="border-t border-sky-100">
                <td className="py-1.5 pr-2 text-muted-foreground">총과소배당금액 (전체 주주)</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(detail.totalShortfall)}
                </td>
              </tr>
              <tr className="border-t border-sky-100">
                <td className="py-1.5 pr-2 text-muted-foreground">
                  ② 비율 <Frac top="최대주주 과소" bottom="총과소배당" />
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {detail.ratioDenom > 0
                    ? `${((detail.ratioNumer / detail.ratioDenom) * 100).toFixed(4)}%`
                    : "—"}
                </td>
              </tr>
              <tr className="border-t border-sky-200 bg-sky-50 dark:bg-sky-950/40">
                <td className="py-1.5 pr-2 font-semibold text-sky-900 dark:text-sky-200">
                  초과배당금액 (① × ②)
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap font-bold text-sky-900 dark:text-sky-200">
                  {formatKRW(detail.excessDividendAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ── B: 소득세 상당액 산정 내역 ── */}
      <div
        className="rounded-lg border border-amber-200 bg-amber-50/40 p-4 dark:bg-amber-950/40"
        data-testid="ed-income-tax-detail"
      >
        <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">소득세 상당액 산정 내역</p>
        <table className="mt-2 w-full text-sm">
          <tbody>
            <tr className="border-t border-amber-100">
              <td className="py-1.5 pr-2 text-muted-foreground">확정 유형</td>
              <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                {detail.taxMethod === "legacy_credit_from_tax" ? "율표 (개정 전 §41의2)" : (incomeTaxModeLabel[detail.incomeTaxMode] ?? detail.incomeTaxMode)}
              </td>
            </tr>
            {rateTableLabel && (
              <tr className="border-t border-amber-100">
                <td className="py-1.5 pr-2 text-muted-foreground">적용 율표</td>
                <td className="py-1.5 text-right text-xs text-amber-700 dark:text-amber-300">{rateTableLabel}</td>
              </tr>
            )}
            {detail.comprehensiveMaxDetail && (
              <>
                <tr className="border-t border-amber-100">
                  <td className="py-1.5 pr-2 text-muted-foreground">ⓐ 과세표준 세율 적용액</td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatKRW(detail.comprehensiveMaxDetail.taxA)}
                  </td>
                </tr>
                <tr className="border-t border-amber-100">
                  <td className="py-1.5 pr-2 text-muted-foreground">ⓑ 차감액 세율 적용액</td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatKRW(detail.comprehensiveMaxDetail.taxB)}
                  </td>
                </tr>
                <tr className="border-t border-amber-100">
                  <td className="py-1.5 pr-2 text-muted-foreground">ⓐ − ⓑ</td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatKRW(detail.comprehensiveMaxDetail.taxAminusB)}
                  </td>
                </tr>
                <tr className="border-t border-amber-100">
                  <td className="py-1.5 pr-2 text-muted-foreground">초과배당금액 × 14%</td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatKRW(detail.comprehensiveMaxDetail.taxFloor)}
                  </td>
                </tr>
                <tr className="border-t border-amber-100">
                  <td className="py-1.5 pr-2 text-muted-foreground">ⓐ−ⓑ와 14% 상당액 중 큰 금액 (적용액)</td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap font-semibold">
                    {formatKRW(detail.comprehensiveMaxDetail.appliedAmount)}
                  </td>
                </tr>
              </>
            )}
            {detail.annualAggregation &&
              (
                [
                  [`1년 이내 과세된 초과배당 ${detail.annualAggregation.priorCount}건 (§43②)`, detail.annualAggregation.priorDividendTotal],
                  ["합산 초과배당금액", detail.annualAggregation.combinedDividendAmount],
                  ["합산 금액의 소득세 상당액 (율표)", detail.annualAggregation.combinedIncomeTax],
                  ["이전 회차에서 공제한 소득세 상당액 (차감)", detail.annualAggregation.priorCreditedIncomeTax],
                ] as const
              ).map(([label, amount]) => (
                <tr key={label} className="border-t border-amber-100" data-testid="ed-annual-aggregation-row">
                  <td className="py-1.5 pr-2 text-muted-foreground">{label}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(amount)}</td>
                </tr>
              ))}
            <tr className="border-t border-amber-200 bg-amber-50 dark:bg-amber-950/40">
              <td className="py-1.5 pr-2 font-semibold text-amber-900 dark:text-amber-200">
                {detail.annualAggregation ? "소득세 상당액 (이번 회차분)" : "소득세 상당액"}
              </td>
              <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap font-bold text-amber-900 dark:text-amber-200">
                {formatKRW(detail.incomeTaxEquivalent)}
              </td>
            </tr>
          </tbody>
        </table>
        {detail.taxMethod === "legacy_credit_from_tax" && (
          <p className="mt-2 text-xs text-amber-800 dark:text-amber-200" data-testid="ed-legacy-rate-only-notice">
            2020.12.31. 이전 배당에서 공제하는 소득세 상당액은 시행규칙 §10의3의 율표로 산출한 금액이며, 실제 납부한
            소득세가 아닙니다 (부산고등법원 2024누20536).
          </p>
        )}
        {detail.rateTableBeforeRuleEffective && (
          <p
            className="mt-2 text-xs text-amber-800 dark:text-amber-200"
            data-testid="ed-rate-before-rule-notice"
          >
            확인 필요: 2016년 율표를 정한 시행규칙(제557호) 부칙 §2는 2016.3.21. 이후 증여받는 경우부터 적용한다고
            정합니다. 2016.1.1.~3.20. 배당에도 같은 율표를 적용해 계산했습니다.
          </p>
        )}
        {detail.annualAggregationNotice && (
          <p className="mt-2 text-xs text-amber-800 dark:text-amber-200" data-testid="ed-annual-aggregation-notice">
            {detail.annualAggregationNotice}
          </p>
        )}
      </div>

      {/* ── C: 구법(2016~2020) 산출세액공제 ── */}
      {detail.taxMethod === "legacy_credit_from_tax" && detail.legacyCredit && (
        <div
          className="rounded-lg border border-violet-200 bg-violet-50/40 p-4 dark:bg-violet-950/40"
          data-testid="ed-legacy-credit"
        >
          <p className="text-sm font-semibold text-violet-800 dark:text-violet-200">
            {detail.legacyCredit.isBelowIncomeTax
              ? "구법 적용 — 증여세액과 소득세 상당액 비교 (2020.12.31. 이전 배당)"
              : "구법 적용 — 소득세 상당액 산출세액공제 (2016~2020 배당)"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {detail.legacyCredit.isBelowIncomeTax
              ? "초과배당금액에 대한 증여세액이 소득세 상당액보다 적어 제1항을 적용하지 않습니다 (2020.12.22. 개정 전 상증법 §41의2③)."
              : "구법(2016~2020): 소득세 상당액을 과세표준에서 차감하지 않고 산출세액에서 직접 공제합니다."}
          </p>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {detail.legacyCredit.priorAggregation &&
                (
                  [
                    ["합산한 10년 이내 사전증여가액 (§47②)", detail.legacyCredit.priorAggregation.priorGiftValue],
                    ["합산 과세표준", detail.legacyCredit.priorAggregation.aggregatedTaxBase],
                    ["합산 산출세액 (세대생략 할증 포함)", detail.legacyCredit.priorAggregation.aggregatedTax],
                    ["기납부세액공제 (§58)", detail.legacyCredit.priorAggregation.priorTaxCredit],
                  ] as const
                ).map(([label, amount]) => (
                  <tr key={label} className="border-t border-violet-100 dark:border-violet-900">
                    <td className="py-1.5 pr-2 text-muted-foreground">{label}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(amount)}</td>
                  </tr>
                ))}
              <tr className="border-t border-violet-100">
                <td className="py-1.5 pr-2 text-muted-foreground">
                  {detail.legacyCredit.priorAggregation ? "비교 증여세액 (합산 산출세액 − 기납부세액공제)" : "할증 포함 산출세액"}
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(detail.legacyCredit.grossGiftTax)}
                </td>
              </tr>
              {detail.legacyCredit.isBelowIncomeTax ? (
                <tr className="border-t border-violet-100">
                  <td className="py-1.5 pr-2 text-muted-foreground">비교 대상 소득세 상당액</td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatKRW(detail.incomeTaxEquivalent)}
                  </td>
                </tr>
              ) : (
                <>
                  <tr className="border-t border-violet-100">
                    <td className="py-1.5 pr-2 text-muted-foreground">
                      {detail.legacyCredit.surchargeNotCredited === undefined
                        ? "소득세 상당액 공제 (산출세액과 소득세 중 작은 값)"
                        : "소득세 상당액 공제 (할증 제외 산출세액 한도)"}
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatKRW(detail.legacyCredit.legacyCreditAmount)}
                    </td>
                  </tr>
                  <tr className="border-t border-violet-200 bg-violet-50 dark:bg-violet-950/40">
                    <td className="py-1.5 pr-2 font-semibold text-violet-900 dark:text-violet-200">공제 후 산출세액</td>
                    <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap font-bold text-violet-900 dark:text-violet-200">
                      {formatKRW(detail.legacyCredit.finalTax)}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
          {detail.legacyCredit.surchargeNotCredited !== undefined && (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-300" data-testid="ed-legacy-surcharge-notice">
              2017.12.31. 이전 배당은 소득세 상당액을 §56 산출세액에서만 공제합니다 (2017.12.19. 개정 전 상증법 §41의2②,
              법률 제15224호 부칙 §2). 세대생략 할증액 {formatKRW(detail.legacyCredit.surchargeNotCredited)}은 공제하지
              않았습니다.
            </p>
          )}
          {detail.legacyCredit.pre2018SurchargeToVerify !== undefined && (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-300" data-testid="ed-legacy-surcharge-check">
              {EXCESS_DIVIDEND_PRE2018_SURCHARGE_CHECK} 이번 계산의 세대생략 할증액은{" "}
              {formatKRW(detail.legacyCredit.pre2018SurchargeToVerify)}원입니다.
            </p>
          )}
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300" data-testid="ed-legacy-prior-gift-notice">
            {!detail.legacyCredit.priorAggregation
              ? "사전증여를 입력하지 않아 10년 합산(§47②) 없이 계산했습니다. 같은 증여자의 10년 이내 증여가 있으면 입력하세요 — 과세 여부와 세액이 달라집니다."
              : detail.legacyCredit.priorAggregation.priorGiftValue > 0
                ? "10년 이내 동일인 사전증여를 합산해 판정했습니다 (§47② · 대법원 2024.3.12. 2022두32931)."
                : "입력한 사전증여는 10년이 지났거나 합계가 1천만원 미만이라 합산하지 않았습니다 (§47②)."}
          </p>
        </div>
      )}

      {/* ── D: 정산 추납/환급 ── */}
      {detail.settlement && (
        <div
          className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 dark:bg-emerald-950/40"
          data-testid="ed-settlement"
        >
          <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
            정산 증여세 (§41의2②③)
          </p>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {detail.settlement.priorAggregation &&
                (
                  [
                    ["합산한 10년 이내 사전증여가액 (§47②)", detail.settlement.priorAggregation.priorGiftValue],
                    ["당초 합산 산출세액 (세대생략 할증 포함)", detail.settlement.priorAggregation.initialAggregatedTax],
                    ["당초 기납부세액공제 (§58)", detail.settlement.priorAggregation.initialPriorTaxCredit],
                    ["정산 합산 산출세액 (세대생략 할증 포함)", detail.settlement.priorAggregation.settlementAggregatedTax],
                    ["정산 기납부세액공제 (§58)", detail.settlement.priorAggregation.settlementPriorTaxCredit],
                  ] as const
                ).map(([label, amount]) => (
                  <tr key={label} className="border-t border-emerald-100 dark:border-emerald-900">
                    <td className="py-1.5 pr-2 text-muted-foreground">{label}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(amount)}</td>
                  </tr>
                ))}
              <tr className="border-t border-emerald-100">
                <td className="py-1.5 pr-2 text-muted-foreground">㉮ 당초 증여세액 (율표 소득세 기준)</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(detail.settlement.initialGiftTax)}
                </td>
              </tr>
              <tr className="border-t border-emerald-100">
                <td className="py-1.5 pr-2 text-muted-foreground">⑭ 정산 증여세액 (실제소득세 기준)</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatKRW(detail.settlement.settlementGiftTax)}
                </td>
              </tr>
              <tr className="border-t border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40">
                <td className="py-1.5 pr-2 font-semibold text-emerald-900 dark:text-emerald-200">
                  정산 {detail.settlement.isRefund ? "환급" : "추납"} 세액
                  <span
                    className={`ml-1.5 rounded px-1.5 py-0.5 text-xs font-medium ${
                      detail.settlement.isRefund
                        ? "bg-sky-100 text-sky-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {detail.settlement.isRefund ? "환급" : "추납"}
                  </span>
                </td>
                <td
                  className={`py-1.5 text-right font-mono tabular-nums whitespace-nowrap font-bold ${
                    detail.settlement.isRefund ? "text-sky-700 dark:text-sky-300" : "text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {formatKRW(Math.abs(detail.settlement.settlementDue))}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted-foreground" data-testid="ed-settlement-deadline-notice">
            정산증여재산가액의 증여세 과세표준 신고기한은 초과배당금액이 발생한 연도의 다음 연도 5월 1일부터 5월 31일까지입니다.
            「소득세법」 제70조의2제2항에 따라 성실신고확인서를 제출한 성실신고확인대상사업자는 6월 30일까지입니다
            ({GIFT.EXCESS_DIVIDEND_SETTLEMENT_FILING}).
          </p>
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300" data-testid="ed-settlement-prior-notice">
            {!detail.settlement.priorAggregation
              ? "사전증여를 입력하지 않아 10년 합산(§47②) 없이 계산했습니다. 같은 증여자의 10년 이내 증여가 있으면 입력하세요 — 세액이 달라집니다."
              : detail.settlement.priorAggregation.priorGiftValue > 0
                ? "10년 이내 동일인 사전증여를 합산해 당초·정산 증여세를 계산했습니다 (§47②)."
                : "입력한 사전증여는 10년이 지났거나 합계가 1천만원 미만이라 합산하지 않았습니다 (§47②)."}
          </p>
        </div>
      )}

      {/* ── E: §47② 합산배제 안내 ── */}
      {detail.isAggregationExcluded && (
        <div
          className="rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 p-3 text-sm text-sky-700 dark:text-sky-300"
          data-testid="ed-aggregation-excluded"
        >
          <p className="font-semibold">§47② 동일인 재차증여 합산 적용 배제</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            초과배당 증여재산은 동일인으로부터 이전에 증여받은 재산과의 합산 과세(§47②) 대상에서 배제됩니다.
          </p>
        </div>
      )}

      {/* ── F: 연대납부의무 면제 고지는 여기 두지 않는다 ──
          「상증법」§4의2⑥ 단서 고지는 `DeemedGiftResultView`가 **엔진 표지**(`donorJointLiabilityExempt`)를
          읽어 전 유형 공통으로 띄운다(`deemed-joint-liability-exempt`). 이 섹션은 그 안에 렌더되므로
          여기에 같은 고지를 또 두면 한 화면에 두 번 뜨고, 유형별 사본이 법 개정 때 따로 낡는다. */}
    </>
  );
}
