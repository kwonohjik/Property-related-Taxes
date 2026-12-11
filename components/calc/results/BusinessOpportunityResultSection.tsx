"use client";

/** §45의4 사업기회 제공 — 당초 증여의제이익 산출근거(법 §45의4① · 영 §34의4③④⑤), 정산이면 정산 카드(법 ③). 엔진 echo만 그린다. */

import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { BusinessOpportunitySettlementResult } from "./BusinessOpportunitySettlementResult";
import { DividendCapNotice } from "./BusinessOpportunitySettlementResult";

type Detail = NonNullable<DeemedGiftResult["businessOpportunityDetail"]>;

function Row({ label, amount, testId }: { label: string; amount: number; testId: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-slate-700 dark:text-slate-300">{label}</span>
      <span className="text-right font-mono tabular-nums whitespace-nowrap" data-testid={testId}>
        {amount.toLocaleString("ko-KR")}원
      </span>
    </div>
  );
}

function MultiNotice() {
  return (
    <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="bo-r-multi-notice">
      지배주주등이 여럿입니다 — 법 §45의4① 계산식과 별지 제10호의4서식 부표3 ㉑대로 법인세 상당액을 수증자 지분율로 나누지 않고 전액 뺐습니다. 수증자마다 전액을 빼는지는 해석례 확인이 필요합니다.
    </p>
  );
}

export function BusinessOpportunityResultSection({ detail }: { detail: Detail }) {
  // 정산(법 ③) — 정산 카드만 그린다(개시사업연도 연환산 값은 정산 계산식에 쓰이지 않는다)
  if (detail.settlement)
    return (
      <>
        <BusinessOpportunitySettlementResult s={detail.settlement} />
        {detail.multipleMembers && <MultiNotice />}
      </>
    );
  return (
    <ToneCard tone="sky" title="사업기회 증여의제이익 산출근거 (상증법 §45의4①)" bodyClassName="space-y-1.5">
      <Row
        label={detail.profitMode === "division" ? "수혜법인 이익 — 세무조정 후 사업부문 영업이익" : "수혜법인 이익 — 세무조정 후 영업이익에 부문 매출액 비율(부문 매출액을 전체 매출액으로 나눈 값)을 곱한 금액"}
        amount={detail.profit}
        testId="bo-r-profit"
      />
      <Row label="수혜법인 이익 × 수증자 주식보유비율" amount={detail.shareProfit} testId="bo-r-share-profit" />
      <Row
        label={
          detail.corpTaxRatioCapped
            ? "법인세 납부세액 중 상당액 — (산출세액 − 공제·감면) 전액 (비율 1 한도)"
            : "법인세 납부세액 중 상당액 — (산출세액 − 공제·감면)에 이익을 각 사업연도 소득금액으로 나눈 비율을 곱한 금액"
        }
        amount={detail.corpTaxEquivalent}
        testId="bo-r-corp-tax"
      />
      <Row
        label={`증여의제이익 — (지분 상당 이익 − 법인세 상당액)을 ${detail.fiscalYearMonths}개월로 나누어 12를 곱하고 3배`}
        amount={detail.preDividendValue}
        testId="bo-r-pre-dividend"
      />
      {detail.dividendDeduction > 0 && (
        <Row
          label={
            detail.dividendRatioCapped
              ? "배당소득 공제 — 받은 배당소득 전액 (비율 1 한도, 영 §34의4⑤)"
              : "배당소득 공제 — 배당소득에 증여의제이익을 (배당가능이익 × 주식보유비율)로 나눈 비율을 곱한 금액 (영 §34의4⑤)"
          }
          amount={detail.dividendDeduction}
          testId="bo-r-dividend"
        />
      )}
      {detail.dividendRatioCapped && <DividendCapNotice testId="bo-r-dividend-cap-notice" />}
      <p className="pt-1 text-caption text-muted-foreground">
        과세표준은 증여재산공제 없이 이 금액입니다(상증법 §55①2호 · §47① 합산배제). 신고기한은 개시사업연도 법인세 신고기한이 속하는 달의 말일부터 3개월입니다(§45의4②).
      </p>
      {detail.multipleMembers && <MultiNotice />}
      <p className="text-caption text-muted-foreground" data-testid="bo-r-settlement-notice">
        정산사업연도(사업기회제공일 이후 2년이 지난 날이 속하는 사업연도)까지의 실제 이익으로 하는 정산(§45의4③)은 입력의 「정산 신고」로 계산합니다.
      </p>
    </ToneCard>
  );
}
