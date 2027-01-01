"use client";

/**
 * GenerationSkipSurchargeBreakdownCard — §57 세대생략 할증과세 산출근거 카드
 *
 * 표시 위치: GiftTaxResultView 의 TaxCreditBreakdownCard 바로 위
 * 활성 조건: result.generationSkipSurchargeDetail !== null (그룹 B 조부모→손자녀)
 *
 * 6단계 분해:
 *   ⑧ 할증과세 = 산출세액 × (부모 제외 직계존속 재산가액 / 총증여재산가액) × 할증율
 *   ⑨ 누적 기할증과세액 = Σ⑫_prior
 *   ⑩ 할증과세공제 한도액 = 산출세액 × (가산 증여재산 과세표준 / 합산 과세표준) × 할증율
 *   ⑪ 차감 기할증과세액 = Min(⑨, ⑩)
 *   ⑫ 추가 할증세액 = Max(0, ⑧ − ⑪)
 *   ⑬ 산출세액합계 = ⑦ + ⑫
 */

import { useState } from "react";
import type { GenerationSkipSurchargeDetail } from "@/lib/tax-engine/types/inheritance-gift.types";
import { ExpandToggleButton } from "./shared/ExpandToggleButton";
import { Frac, FormulaText } from "./shared/FormulaParts";

function Amt({ val }: { val: number }) {
  return <span className="font-mono tabular-nums">{val.toLocaleString("ko-KR")}</span>;
}

export interface GenerationSkipSurchargeBreakdownCardProps {
  detail: GenerationSkipSurchargeDetail;
  /** ⑦ 산출세액 (할증 전) */
  computedTax: number;
  /** 할증 비율 분자 — 부모 제외 직계존속 재산가액 (참고 표시용, undefined 시 비표시) */
  nonParentLinealAmount?: number;
  /** 할증 비율 분모 — 총증여재산가액 (참고 표시용) */
  totalGiftAmount?: number;
  /** ⑩ 한도 산식 분자 — 가산 증여재산 과세표준 (priorAddedTaxBase) */
  priorAddedTaxBase?: number;
  /** ⑩ 한도 산식 분모 — 합산 후 과세표준 (aggregatedTaxBase) */
  aggregatedTaxBase?: number;
}

export function GenerationSkipSurchargeBreakdownCard({
  detail,
  computedTax,
  nonParentLinealAmount,
  totalGiftAmount,
  priorAddedTaxBase,
  aggregatedTaxBase,
}: GenerationSkipSurchargeBreakdownCardProps) {
  const [expanded, setExpanded] = useState(true);

  const ratePct = (detail.surchargeRate * 100).toFixed(0);
  const ratioPct = (detail.nonParentLinealRatio * 100).toFixed(0);
  const isHigherRate = detail.surchargeRate === 0.4;

  return (
    <div className="border border-rose-200 dark:border-rose-800 rounded-xl overflow-hidden bg-rose-50/40 dark:bg-rose-900/10">
      {/* 헤더 */}
      <div className="bg-rose-50 dark:bg-rose-900/20 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <h4 className="text-sm font-semibold text-rose-800 dark:text-rose-200">
            세대생략 할증과세 산출근거
          </h4>
          <span className="text-xs text-rose-700 dark:text-rose-400">
            상증법 §57·§57②
          </span>
          {isHigherRate && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-micro font-semibold bg-rose-200 text-rose-800 dark:bg-rose-800 dark:text-rose-100">
              미성년 + 20억 초과 → 40%
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <p className="text-base font-bold text-rose-700 dark:text-rose-300 font-mono tabular-nums">
            + {detail.additionalSurcharge.toLocaleString("ko-KR")}
          </p>
          <ExpandToggleButton
            open={expanded}
            onClick={() => setExpanded((p) => !p)}
            tone="rose"
          />
        </div>
      </div>

      {/* 6단계 분해 — 접힘 시에도 인쇄 시 펼침 */}
      <div className={`px-4 py-3 space-y-2 ${expanded ? "" : "hidden print:block"}`}>
          {/* ⑧ */}
          <Row
            number="⑧"
            label="할증과세"
            amount={detail.surchargeBase}
            formula={
              detail.pre2016Split ? (
                <>
                  <div>
                    ⑧ 할증과세 = 산출세액 ×{" "}
                    <Frac top="2016.1.1. 전 증여재산가액" bottom="총증여재산가액" /> × 30% + 산출세액 ×{" "}
                    <Frac top="그 밖의 증여재산가액" bottom="총증여재산가액" /> × 40%
                  </div>
                  <div
                    className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400"
                    data-testid="gen-skip-pre2016-split"
                  >
                    = <Amt val={computedTax} /> ×{" "}
                    <Frac
                      top={<Amt val={detail.pre2016Split.pre2016Amount} />}
                      bottom={<Amt val={detail.pre2016Split.totalAmount} />}
                    />{" "}
                    × 30% + <Amt val={computedTax} /> ×{" "}
                    <Frac
                      top={<Amt val={detail.pre2016Split.laterAmount} />}
                      bottom={<Amt val={detail.pre2016Split.totalAmount} />}
                    />{" "}
                    × 40% = <Amt val={detail.pre2016Split.pre2016Surcharge} /> +{" "}
                    <Amt val={detail.pre2016Split.laterSurcharge} /> ={" "}
                    <span className="font-semibold">
                      <Amt val={detail.surchargeBase} />
                    </span>
                  </div>
                  <div className="text-gray-600 dark:text-gray-400">
                     2016.1.1. 전에 받은 증여분은 40% 대상이어도 종전 30%로 계산합니다(상증령 부칙(제26960호) §9).
                  </div>
                </>
              ) : (
              <>
                <div>
                  ⑧ 할증과세 = 산출세액 ×{" "}
                  <Frac top="부모 제외 직계존속 재산가액" bottom="총증여재산가액" /> × {ratePct}%
                </div>
                {nonParentLinealAmount !== undefined && totalGiftAmount !== undefined ? (
                  <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400">
                    = <Amt val={computedTax} /> ×{" "}
                    <Frac top={<Amt val={nonParentLinealAmount} />} bottom={<Amt val={totalGiftAmount} />} /> ×{" "}
                    {ratePct}% ={" "}
                    <span className="font-semibold">
                      <Amt val={detail.surchargeBase} />
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400">
                    = <Amt val={computedTax} /> × {ratioPct}% × {ratePct}% ={" "}
                    <span className="font-semibold">
                      <Amt val={detail.surchargeBase} />
                    </span>
                  </div>
                )}
              </>
              )
            }
          />

          {/* ⑨ */}
          <Row
            number="⑨"
            label="기할증과세액 (누적)"
            amount={detail.priorAdditionalCumulative}
            muted={detail.priorAdditionalCumulative === 0}
            formula={
              <div data-testid="generation-skip-prior-surcharge-formula">
                ⑨ = 사전증여 회차들의 추가 할증세액 ⑫ 누계
                {detail.priorSurchargeShare && (
                  <>
                    {" "}<Amt val={detail.priorSurchargeShare.total} /> × 생존한 증여자분{" "}
                    <Amt val={detail.priorSurchargeShare.living} /> / 그 회차 합산 가액{" "}
                    <Amt val={detail.priorSurchargeShare.denominator} /> (사망해 합산에서 빠진 증여자분 제외 — 확인 필요)
                  </>
                )}
              </div>
            }
          />

          {/* ⑩ — 2016.2.5. 이후 증여는 한도 없음(상증령 §46의3②) */}
          {detail.surchargeCreditLimit === null ? (
            <Row
              number="⑩"
              label="할증과세공제 한도액"
              amount={null}
              muted
              formula={
                <div>
                  2016.2.5. 이후 증여는 한도 없이 종전에 납부한 할증과세액 전액을 뺍니다(상증령 §46의3②).
                </div>
              }
            />
          ) : (
            <Row
              number="⑩"
              label="할증과세공제 한도액"
              amount={detail.surchargeCreditLimit}
              muted={detail.surchargeCreditLimit === 0}
              formula={
                <>
                  <div>
                    ⑩ 한도액 = 산출세액 ×{" "}
                    <Frac top="가산 증여재산 과세표준" bottom="합산 후 과세표준" /> × {ratePct}%
                  </div>
                  {priorAddedTaxBase !== undefined && aggregatedTaxBase !== undefined && aggregatedTaxBase > 0 ? (
                    <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400">
                      = <Amt val={computedTax} /> ×{" "}
                      <Frac top={<Amt val={priorAddedTaxBase} />} bottom={<Amt val={aggregatedTaxBase} />} /> ×{" "}
                      {ratePct}% ={" "}
                      <span className="font-semibold">
                        <Amt val={detail.surchargeCreditLimit} />
                      </span>
                    </div>
                  ) : null}
                </>
              }
            />
          )}

          {/* ⑪ */}
          <Row
            number="⑪"
            label="차감 기할증과세액"
            amount={detail.priorSurchargeCredit}
            muted={detail.priorSurchargeCredit === 0}
            formula={
              <div className="flex flex-wrap items-baseline gap-x-1">
                {detail.surchargeCreditLimit === null ? (
                  <>
                    ⑪ = ⑨ 기할증과세액 누계 ={" "}
                  </>
                ) : (
                  <>
                    ⑪ = Min(⑨, ⑩) = Min(<Amt val={detail.priorAdditionalCumulative} />,{" "}
                    <Amt val={detail.surchargeCreditLimit} />) ={" "}
                  </>
                )}
                <span className="font-semibold">
                  <Amt val={detail.priorSurchargeCredit} />
                </span>
              </div>
            }
          />

          {/* ⑫ — 강조 */}
          <Row
            number="⑫"
            label="추가 할증과세액"
            amount={detail.additionalSurcharge}
            highlight
            formula={
              <div className="flex flex-wrap items-baseline gap-x-1">
                ⑫ = Max(0, ⑧ − ⑪) = Max(0, <Amt val={detail.surchargeBase} /> −{" "}
                <Amt val={detail.priorSurchargeCredit} />) ={" "}
                <span className="font-semibold">
                  <Amt val={detail.additionalSurcharge} />
                </span>
              </div>
            }
          />

          {/* ⑬ */}
          <Row
            number="⑬"
            label="산출세액합계"
            amount={detail.totalComputedTaxWithSurcharge}
            formula={
              <div className="flex flex-wrap items-baseline gap-x-1">
                ⑬ = 산출세액 + ⑫ = <Amt val={computedTax} /> +{" "}
                <Amt val={detail.additionalSurcharge} /> ={" "}
                <span className="font-semibold">
                  <Amt val={detail.totalComputedTaxWithSurcharge} />
                </span>
              </div>
            }
          />

          {/* PDF 박스 산식 (참고) */}
          <div className="mt-3 pt-3 border-t border-rose-200/60 dark:border-rose-800/40 text-caption text-rose-700 dark:text-rose-300/80">
            <div className="font-semibold mb-1">참고 — 상증법 §57 산식</div>
            <div>
              할증과세액 = 증여세 산출세액 ×{" "}
              <Frac top="수증자 부모 제외 직계존속으로부터 증여받은 재산가액" bottom="총증여재산가액" /> ×{" "}
              {detail.pre2016Split ? "30%(2016.1.1. 전 증여분)·40%(그 밖의 증여분)" : `${ratePct}%`} −
              기할증과세액
            </div>
          </div>
      </div>
    </div>
  );
}

// ============================================================
// 내부 Row
// ============================================================

interface RowProps {
  number: string;
  label: string;
  /** null = 해당 없음(「—」 표시) */
  amount: number | null;
  highlight?: boolean;
  muted?: boolean;
  formula?: React.ReactNode;
}

function Row({ number, label, amount, highlight, muted, formula }: RowProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="space-y-1">
      <div
        className={`flex items-center justify-between py-2 px-3 rounded-md ${
          highlight
            ? "bg-rose-100 dark:bg-rose-900/30 font-semibold"
            : muted
              ? "bg-gray-50/60 dark:bg-gray-900/30"
              : "bg-white/70 dark:bg-gray-900/40"
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`text-xs font-bold ${
              highlight
                ? "text-rose-800 dark:text-rose-200"
                : "text-rose-700 dark:text-rose-300/80"
            }`}
          >
            {number}
          </span>
          <span
            className={`text-sm ${
              highlight
                ? "text-rose-900 dark:text-rose-100"
                : muted
                  ? "text-gray-600 dark:text-gray-400"
                  : "text-gray-700 dark:text-gray-300"
            }`}
          >
            {label}
          </span>
          {formula && (
            <button
              type="button"
              onClick={() => setExpanded((p) => !p)}
              className="text-micro text-gray-600 dark:text-gray-400 hover:text-rose-700 dark:hover:text-rose-300 transition-colors print:hidden"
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
              ? "text-rose-700 dark:text-rose-300"
              : muted
                ? "text-gray-600 dark:text-gray-400"
                : "text-gray-800 dark:text-gray-200"
          }`}
        >
          {amount === null ? "—" : amount.toLocaleString("ko-KR")}
        </span>
      </div>
      {/* 접혀 있어도 DOM에 남겨 인쇄에서 펼친다 — 조건부 언마운트면 print:block이 무효다 (RO2612 view-gift-09) */}
      {formula && (
        <div
          className={`ml-3 px-3 py-2 text-caption text-gray-600 dark:text-gray-400 bg-rose-50/60 dark:bg-rose-900/20 rounded-md space-y-1 ${
            expanded ? "block" : "hidden print:block"
          }`}
        >
          <FormulaText value={formula} />
        </div>
      )}
    </div>
  );
}
