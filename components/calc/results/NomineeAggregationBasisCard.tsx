/**
 * NomineeAggregationBasisCard — 2004~2018 명의신탁 증여의제(일반 스트림)의 과세표준·§47② 합산·§58 공제 근거.
 *
 * 표시 전용: 값은 엔진 echo `nomineeAggregationDetail`·`priorGiftCreditDetail`·결과 합계를 그대로 쓴다.
 * 설계: docs/02-design/features/gift-nominee-trust-prior-aggregation.ui.design.md §4.2
 */

import type { ReactNode } from "react";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { GIFT } from "@/lib/tax-engine/legal-codes";

function Amt({ v }: { v: number }) {
  return <span className="whitespace-nowrap font-mono tabular-nums">{v.toLocaleString("ko-KR")}원</span>;
}

function Line({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <div data-testid={testId} className="space-y-0.5 text-xs">
      {children}
    </div>
  );
}

export function NomineeAggregationBasisCard({ result }: { result: GiftTaxResult }) {
  const detail = result.nomineeAggregationDetail;
  if (!detail) return null;

  const credit = result.priorGiftCreditDetail;
  // 과세표준 = 명의신탁재산 + 가산액 − 감정평가수수료. 0인 항은 식에서 뺀다
  const terms = [
    { label: "명의신탁재산의 금액", value: result.grossGiftValue, sign: "+" },
    { label: "가산한 증여재산가액", value: detail.aggregatedAmount, sign: "+" },
    { label: "감정평가수수료", value: detail.appraisalFee, sign: "−" },
  ].filter((t, i) => i === 0 || t.value > 0);
  const rawBase = Math.max(0, result.grossGiftValue + detail.aggregatedAmount - detail.appraisalFee);
  const underMinimum = result.taxBase === 0 && rawBase > 0;

  return (
    <div data-testid="nominee-aggregation-basis" className="mt-3">
      <ToneCard
        tone="sky"
        title="명의신탁 증여의제 (2019.1.1. 전 의제분) — 일반 증여재산으로 계산"
        bodyClassName="space-y-2"
      >
        <Line testId="nominee-basis-taxbase">
          <p>
            과세표준 = {terms.map((t, i) => `${i ? ` ${t.sign} ` : ""}${t.label}`).join("")}
          </p>
          <p>
            ={" "}
            {terms.map((t, i) => (
              <span key={t.label}>
                {i ? ` ${t.sign} ` : ""}
                <Amt v={t.value} />
              </span>
            ))}
            {terms.length > 1 && (
              <>
                {" "}
                = <Amt v={rawBase} />
              </>
            )}
          </p>
          {underMinimum && (
            <p>
              50만원 미만이라 과세표준은 <Amt v={0} />
              입니다(§55).
            </p>
          )}
        </Line>

        <Line testId="nominee-basis-no-deduction">
          <p>
            증여재산공제·혼인·출산 증여재산공제·재해손실공제: 0원 — 명의신탁재산의 금액이 과세표준입니다(§55①1호).
          </p>
        </Line>

        <Line testId="nominee-basis-aggregated">
          {detail.aggregatedCount > 0 ? (
            <p>
              같은 증여자의 10년 내 증여 {detail.aggregatedCount}건 <Amt v={detail.aggregatedAmount} />을
              가산했습니다(§47②).
            </p>
          ) : (
            <p>합산 대상 사전증여가 없습니다.</p>
          )}
        </Line>

        {detail.fiveYearExpired.length > 0 && (
          <Line testId="nominee-basis-five-year">
            {detail.fiveYearExpired.map((p, i) => (
              <p key={`${p.giftDate}-${i}`}>
                {p.giftDate} <Amt v={p.giftAmount} />: 1999.1.1. 전 증여분으로 합산기간 5년이 지나 가산하지
                않았습니다(법률 제5582호 부칙 ④).
              </p>
            ))}
          </Line>
        )}

        {credit && (
          <Line testId="nominee-basis-credit">
            {/* 겹쳐 쌓이지 않는 합산(재산세과-602)은 뺄셈이 아니라 회차별 합이다 */}
            {detail.droppedComputedTax !== undefined && !credit.roundNetTaxes && (
              <>
                <p>공제 대상 산출세액 = 가장 최근 회차 산출세액 − 합산기간이 지난 회차 산출세액</p>
                <p>
                  = <Amt v={detail.latestComputedTax} /> − <Amt v={detail.droppedComputedTax} /> ={" "}
                  <Amt v={credit.priorComputedTax} />
                </p>
              </>
            )}
            {credit.roundNetTaxes && (
              <>
                <p>공제 대상 산출세액 = 회차마다 (그 회차 산출세액 − 그 회차 납부세액공제)의 합계</p>
                {credit.roundNetTaxes.map((r) => (
                  <p key={r.giftDate}>
                    {r.giftDate}: {r.share && "("}
                    <Amt v={r.computedTax} /> − <Amt v={r.priorTaxCredit} />
                    {r.share && ")"}
                    {r.share && (
                      <>
                        {" "}
                        × <Frac top={<>생존분 <Amt v={r.share.living} /></>} bottom={<>합산 <Amt v={r.share.total} /></>} /> ={" "}
                        <Amt v={r.share.netTax} />
                      </>
                    )}
                  </p>
                ))}
                <p>
                  = <Amt v={credit.priorComputedTax} />{" "}
                  {credit.roundNetTaxesBelowThreshold
                    ? "(앞선 증여 합계 1천만원 미만이라 앞 회차를 합산하지 않은 회차 — §47② · §58①)"
                    : "(앞 회차가 더 이른 증여까지 합산해, 뺄셈 대신 회차별로 계산 — 재산세과-602)"}
                </p>
              </>
            )}
            {credit.deceasedExclusion &&
              credit.deceasedMarginalNumerator !== undefined &&
              credit.deceasedMarginalDenominator !== undefined && (
                <>
                  <p>
                    공제 대상 산출세액 = 가장 최근 회차 산출세액 ×{" "}
                    <Frac top="생존 증여자분 가액" bottom="부·모 합산 증여재산가액" />
                  </p>
                  <p>
                    = <Amt v={detail.latestComputedTax} /> ×{" "}
                    <Frac
                      top={<Amt v={credit.deceasedMarginalNumerator} />}
                      bottom={<Amt v={credit.deceasedMarginalDenominator} />}
                    />{" "}
                    = <Amt v={credit.priorComputedTax} />
                  </p>
                </>
              )}
            <p>가산한 증여재산의 산출세액 공제 = 공제 대상 산출세액과 한도 중 작은 금액 (§58)</p>
            <p>
              = <Amt v={credit.priorComputedTax} />과 <Amt v={credit.creditLimit} /> 중 작은 금액 ={" "}
              <span className="font-semibold">
                <Amt v={credit.priorPaidCredit} />
              </span>
            </p>
            {credit.valueRatio ? (
              // 2001.1.1. 전 증여분 — 구 §58② 재산가액 비율(엔진 giftPriorTaxCreditLimit)
              <>
                <p>
                  한도 = 산출세액 × <Frac top="가산한 증여재산가액" bottom="당해 증여재산가액과 가산한 증여재산가액의 합계액" /> (
                  {GIFT.PRIOR_TAX_CREDIT_LIMIT_PRE2001} — 분모 구성 확인 필요)
                </p>
                <p>
                  = <Amt v={result.computedTax} /> ×{" "}
                  <Frac top={<Amt v={credit.valueRatio.priorAddedValue} />} bottom={<Amt v={credit.valueRatio.aggregatedValue} />} /> ={" "}
                  <Amt v={credit.creditLimit} />
                </p>
              </>
            ) : (
              <>
                <p>
                  한도 = 산출세액 × <Frac top="가산한 증여재산의 과세표준" bottom="합산 과세표준" />
                </p>
                <p>
                  = <Amt v={result.computedTax} /> ×{" "}
                  <Frac top={<Amt v={credit.priorAddedTaxBase} />} bottom={<Amt v={credit.aggregatedTaxBase} />} /> ={" "}
                  <Amt v={credit.creditLimit} />
                </p>
              </>
            )}
          </Line>
        )}

        <Line testId="nominee-basis-authority">
          <p>
            합산배제증여재산 편입은 2019.1.1. 이후 의제분부터입니다. 그 전 의제분의 10년 내 재차 증여에는 §47②를
            적용합니다(대법원 2019.6.13. 2018두47974).
          </p>
          <div className="flex flex-wrap items-center gap-1">
            <LawArticleModal legalBasis="상증법 §47" label="§47" />
            <LawArticleModal legalBasis="상증법 §55" label="§55" />
            <LawArticleModal legalBasis="상증법 §58" label="§58" />
          </div>
          <p className="text-muted-foreground">조문 링크는 현행 본문입니다.</p>
        </Line>
      </ToneCard>
    </div>
  );
}
