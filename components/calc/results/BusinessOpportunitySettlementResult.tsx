"use client";

/** §45의4③ 정산 — 정산증여의제이익과 당초 납부세액과의 차액. 엔진 echo(`businessOpportunityDetail.settlement`)만 그린다. */

import type { BusinessOpportunitySettlementDetail } from "@/lib/tax-engine/gift-deemed/types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { ratePercent } from "@/lib/tax-engine/tax-utils";

/** 배당 공제 비율 1 한도 — 조문(영 §34의4⑤⑥)에는 없고 국세청 2026 신고안내 사례 1을 따랐다(사용자 결정 2026-12-11) */
export function DividendCapNotice({ testId }: { testId: string }) {
  return (
    <p className="text-xs text-amber-800 dark:text-amber-200" data-testid={testId}>
      증여의제이익이 (배당가능이익 × 주식보유비율)보다 커서 비율을 1로 보고 받은 배당소득 전액을 공제했습니다. 영 §34의4⑤·⑥ 계산식에는 이 한도가 없고, 국세청 「2026년 일감몰아주기·일감떼어주기 증여세 신고안내」 사례 1을 따랐습니다 — 확인이 필요합니다.
    </p>
  );
}

function Row({ label, amount, testId, strong }: { label: string; amount: number; testId: string; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 text-sm ${strong ? "font-semibold" : ""}`}>
      <span className="text-slate-700 dark:text-slate-300">{label}</span>
      <span className="text-right font-mono tabular-nums whitespace-nowrap" data-testid={testId}>
        {amount.toLocaleString("ko-KR")}원
      </span>
    </div>
  );
}

const pct = (r: number) => `${ratePercent(r)}%`;
const dot = (d: string) => d.replaceAll("-", ".") + ".";

export function BusinessOpportunitySettlementResult({ s }: { s: BusinessOpportunitySettlementDetail }) {
  return (
    <div data-testid="bo-r-settlement">
    <ToneCard tone="sky" title="사업기회 증여의제이익 정산 (상증법 §45의4③)" bodyClassName="space-y-1.5">
      <p className="text-xs text-muted-foreground">
        사업기회제공일 이후 2년이 지난 날 {dot(s.twoYearsPassedDate)}이 속하는 사업연도(종료일 {dot(s.settlementYearEnd)})가 정산사업연도입니다.
      </p>
      {s.years.map((y, i) => (
        <Row
          key={y.fiscalYearEndDate}
          label={`${i === 0 ? "개시사업연도" : `${i + 1}번째 사업연도`}(${dot(y.fiscalYearEndDate)} 종료) 수혜법인 이익`}
          amount={y.profit}
          testId={`bo-r-s-profit-${i}`}
        />
      ))}
      <Row label="이익 합계 × 수증자 주식보유비율" amount={s.shareProfitTotal} testId="bo-r-s-share-profit" />
      <Row label="법인세 납부세액 중 상당액 합계 (사업연도별 영 §34의4④)" amount={s.corpTaxEquivalentTotal} testId="bo-r-s-corp-tax" />
      {s.dividendDeduction > 0 && (
        <Row
          label={
            s.dividendRatioCapped
              ? "배당소득 공제 — 받은 배당소득 합계 전액 (비율 1 한도, 영 §34의4⑥)"
              : "배당소득 공제 — 배당소득 합계에 정산증여의제이익을 (배당가능이익 합계 × 주식보유비율)로 나눈 비율을 곱한 금액 (영 §34의4⑥)"
          }
          amount={s.dividendDeduction}
          testId="bo-r-s-dividend"
        />
      )}
      {s.dividendRatioCapped && <DividendCapNotice testId="bo-r-s-dividend-cap-notice" />}
      <Row label="정산증여의제이익" amount={s.settlementValue} testId="bo-r-s-value" strong />
      {s.initialDeemedValue <= 0 && s.settlementValue > 0 && (
        <p className="text-xs text-muted-foreground" data-testid="bo-r-s-zero-initial-notice">
          당초 증여의제이익이 0원이었지만 개시사업연도부터 정산사업연도까지 실제 이익으로 계산한 정산증여의제이익이 0보다 커 증여세를 과세합니다(법 §45의4①③ · 기획재정부 재산세제과-354, 2025.4.16. — 개시사업연도 이익이 0보다 크지 않은 경우의 회신).
        </p>
      )}
      {s.concurrent45_3Profit !== undefined && (
        <>
          <Row label="동시적용연도 §45의3 증여의제이익 (사업기회 매출분)" amount={s.concurrent45_3Profit} testId="bo-r-s-453-profit" />
          <Row
            label={`세액 계산 기준 금액 — 둘 중 큰 금액 (${s.appliedValue > s.settlementValue ? "§45의3 이익" : "정산증여의제이익"}, 기획재정부 재산세제과-882)`}
            amount={s.appliedValue}
            testId="bo-r-s-applied"
            strong
          />
        </>
      )}
      <Row label="당초 증여의제이익" amount={s.initialDeemedValue} testId="bo-r-s-initial-value" />

      <div className="mt-2 space-y-1.5 border-t border-sky-200/70 dark:border-sky-800/60 pt-2">
        <Row
          label={`산출세액 — ${s.concurrent45_3Profit !== undefined ? "세액 계산 기준 금액" : "정산증여의제이익"}(과세표준, §55①2호)에 §56 세율`}
          amount={s.computedTax}
          testId="bo-r-s-computed-tax"
        />
        <Row label={`신고세액공제 (§69② — ${pct(s.filingCreditRate)})`} amount={s.filingCredit} testId="bo-r-s-filing-credit" />
        <Row label={`${s.concurrent45_3Profit !== undefined ? "세액 계산 기준 금액" : "정산증여의제이익"}에 대한 증여세액`} amount={s.settlementTax} testId="bo-r-s-tax" strong />
        <Row label="당초 납부한 증여세액" amount={s.initialTaxPaid} testId="bo-r-s-paid" />
        {s.additionalTax > 0 && <Row label="추가 납부할 세액 (법 §45의4③ 본문)" amount={s.additionalTax} testId="bo-r-s-additional" strong />}
        {s.refundTax > 0 && <Row label="환급받을 세액 (법 §45의4③ 단서 — 납부세액 한도)" amount={s.refundTax} testId="bo-r-s-refund" strong />}
        {s.additionalTax === 0 && s.refundTax === 0 && (
          <p className="text-xs text-muted-foreground" data-testid="bo-r-s-no-diff">
            추가 납부·환급할 세액이 없습니다
            {s.appliedValue >= s.initialDeemedValue ? " — 정산 기준 금액이 당초 증여의제이익보다 적지 않아 환급 대상이 아닙니다 (법 §45의4③ 단서)" : ""}.
          </p>
        )}
      </div>

      <p className="pt-1 text-caption text-muted-foreground">
        정산 신고기한: {dot(s.settlementDeadline)} — 정산사업연도 법인세 신고기한이 속하는 달의 말일부터 3개월 (§45의4⑤). 과세표준은 증여재산공제 없이 정산증여의제이익입니다(§55①2호 · §47① 합산배제).
      </p>
      {s.concurrent45_3Profit !== undefined ? (
        <p className="text-caption text-muted-foreground" data-testid="bo-r-s-45-3-notice">
          동시적용연도는 법 §45의4③ 계산식 금액과 §45의3 이익 중 큰 금액에 대한 증여세액과, §43에 따라 당초 낸 증여세액(§45의3로 낸 것 포함)과의 차액을 정산합니다(기획재정부 재산세제과-882, 2019.12.27.).
          {s.dividendDeduction > 0 ? " 계산식 금액은 영 §34의4⑥ 배당소득 공제 후 금액으로 비교했습니다 — 공제 전 금액으로 비교하는지는 확인이 필요합니다." : ""}
        </p>
      ) : (
        <p className="text-caption text-muted-foreground" data-testid="bo-r-s-45-3-notice">
          개시사업연도~정산사업연도 중 §45의3(일감몰아주기) 과세요건도 충족하는 사업연도가 있으면, 정산은 이 계산식 금액과 그 사업연도의 §45의3 이익 중 큰 금액에 대한 증여세액으로 차액을 계산합니다(기획재정부 재산세제과-882, 2019.12.27.) — 입력 「§45의3 동시적용연도」에 그 이익을 넣으면 반영합니다.
        </p>
      )}
      {s.filingCreditRateAtDeadline !== undefined && (
        <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="bo-r-s-rate-notice">
          신고세액공제율을 증여시기(개시사업연도 종료일)의 {pct(s.filingCreditRate)}로 계산했습니다. 정산 신고기한 기준으로는 {pct(s.filingCreditRateAtDeadline)}입니다 — 어느 율을 적용하는지 확인이 필요합니다.
        </p>
      )}
    </ToneCard>
    </div>
  );
}
