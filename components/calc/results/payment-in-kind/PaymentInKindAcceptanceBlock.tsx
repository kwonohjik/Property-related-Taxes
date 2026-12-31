"use client";

/**
 * 물납 유가증권 수납가액 블록 (상증령 §75①3호) — PaymentInKindCard 안에서 렌더.
 *
 * 하락 판정 → 수납가액(발송일 전일 가액 · 미달 세액 가산) → 물납할 주식 수.
 * 순수 엔진 calcSecuritiesAcceptance 호출(단일 진실). 평가기준일 가액은 엔진 평가액(valuationResults).
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import {
  acceptanceStockShares,
  calcSecuritiesAcceptance,
} from "@/lib/tax-engine/credits/payment-in-kind-acceptance";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import {
  capitalChangeIssues,
  toCapitalChangeEvents,
  type CapitalChangeFormRow,
} from "@/lib/calc/payment-in-kind-capital-change";
import type { CapitalChangeStep } from "@/lib/tax-engine/types/inheritance-payment-in-kind.types";
import type {
  EstateItem,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/** 폼 입력 그대로(문자열 금액) — 폼 → 결과뷰 → 카드로 한 덩어리로 넘긴다 */
export interface PaymentInKindAcceptanceInputs {
  enabled: boolean;
  itemId: string;
  applicationDate: string;
  noticeUnitValue: string;
  declineReasonApplies: boolean;
  otherEstateValue: string;
  /** 증자·감자(§75①1호) — 꺼져 있으면 빈 배열 */
  capitalChanges: CapitalChangeFormRow[];
  /** 증자·감자 후 물납 신청 시점 보유 주식 수 */
  currentShares: string;
}

const KIND_LABEL: Record<CapitalChangeStep["kind"], string> = {
  free_issue: "무상증자",
  paid_issue: "유상증자",
  free_reduction: "무상감자",
  paid_reduction: "유상감자",
};

/** 상증칙 §20의2① 산식 풀어쓰기 — 「1주당 과세가액 V」에는 직전 1주당 가액을 넣는다 */
function stepFormula(st: CapitalChangeStep): React.ReactNode {
  const v = formatKRW(st.unitBefore);
  const n = String(st.ratio);
  const a = formatKRW(st.perShareAmount);
  switch (st.kind) {
    case "free_issue":
      return <Frac top={v} bottom={`1 + ${n}`} />;
    case "paid_issue":
      return <Frac top={`${v} + 주금납입액 ${a} × ${n}`} bottom={`1 + ${n}`} />;
    case "free_reduction":
      return <Frac top={v} bottom={`1 − ${n}`} />;
    case "paid_reduction":
      return <Frac top={`${v} − 지급금액 ${a} × ${n}`} bottom={`1 − ${n}`} />;
  }
}

const amountCell = "text-right font-mono tabular-nums whitespace-nowrap";

function Row({ label, value, strong }: { label: React.ReactNode; value: string; strong?: boolean }) {
  return (
    <div
      className={`flex justify-between text-xs ${strong ? "font-semibold text-sky-700 dark:text-sky-300" : ""}`}
    >
      <span>{label}</span>
      <span className={amountCell}>{value}</span>
    </div>
  );
}

export function PaymentInKindAcceptanceBlock({
  result,
  estateItems,
  requestedTax,
  requestedFromLimit,
  payableByStock,
  payableByStockLaw = TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_CAP,
  inputs,
}: {
  result: Pick<InheritanceTaxResult, "valuationResults">;
  estateItems: EstateItem[];
  /** 물납신청세액 — 희망 물납액(허용한도 이내), 미입력이면 허용한도 */
  requestedTax: number;
  /** 희망 물납액을 넣지 않아 허용한도를 썼는지 */
  requestedFromLimit: boolean;
  /** 고른 종목이 비상장주식일 때 그 주식으로 낼 수 있는 상한(상증령 §73④). 한도가 없으면 undefined */
  payableByStock: number | undefined;
  /** 그 상한의 근거 — 기본 상증령 §73④ */
  payableByStockLaw?: string;
  inputs: PaymentInKindAcceptanceInputs;
}) {
  const item = estateItems.find((i) => i.id === inputs.itemId);
  // 비상장주식은 활성 평가 모드(간편/정식)의 소유 주식 수 — API로 보낸 항목과 같은 기준
  const shares = item ? acceptanceStockShares(resolveActiveUnlistedValuation(item)) : 0;
  if (!item || shares <= 0) {
    return (
      <p className="text-xs text-rose-700 dark:text-rose-300" data-testid="pik-sec-missing-item">
        수납가액을 계산할 물납 신청 종목을 찾지 못했습니다 — 입력 화면에서 종목을 다시 고르세요.
      </p>
    );
  }
  // 검증(⑧)과 같은 기준 — 빈칸을 0으로 보지 않는다(근거 없는 미달 세액 가산 방지)
  if (inputs.otherEstateValue.trim() === "") {
    return (
      <p className="text-xs text-rose-700 dark:text-rose-300" data-testid="pik-sec-missing-other">
        물납 신청 주식 외 상속받은 다른 재산 가액을 입력해야 미달 세액 가산 여부를 판정합니다 — 없으면 0을 입력하세요.
      </p>
    );
  }
  // 증자·감자 입력 — 검증(⑧)과 같은 기준
  const capitalRows = inputs.capitalChanges ?? [];
  const capitalIssues = capitalRows.length > 0 ? capitalChangeIssues(capitalRows, inputs.currentShares) : [];
  if (capitalIssues.length > 0) {
    return (
      <p className="text-xs text-rose-700 dark:text-rose-300" data-testid="pik-sec-capital-invalid">
        증자·감자 입력을 확인하세요 — {capitalIssues[0]}
      </p>
    );
  }
  const cappedByUnlisted = payableByStock !== undefined && payableByStock < requestedTax;
  const noticeUnitValue = parseAmount(inputs.noticeUnitValue);
  const otherEstateValue = parseAmount(inputs.otherEstateValue);
  const baseTotalValue =
    result.valuationResults.find((v) => v.estateItemId === item.id)?.valuatedAmount ?? 0;
  const r = calcSecuritiesAcceptance({
    applicationDate: inputs.applicationDate,
    requestedTax,
    payableByStock,
    shares,
    baseTotalValue,
    noticeUnitValue,
    declineReasonApplies: inputs.declineReasonApplies,
    otherEstateValue,
    ...(capitalRows.length > 0
      ? { capitalChanges: toCapitalChangeEvents(capitalRows), currentShares: parseAmount(inputs.currentShares) }
      : {}),
  });
  const cc = r.capitalChange;
  const compareBase = cc ? cc.adjustedTotalValue : baseTotalValue;
  const effShares = cc ? cc.currentShares : shares;
  const thresholdAmount =
    r.thresholdPercent != null ? Math.floor((compareBase * r.thresholdPercent) / 100) : 0;

  let verdict: string;
  if (r.era === "pre2003") {
    verdict = "2002. 12. 31. 이전 신청 — 하락 재평가 규정 시행 전이라 평가기준일 가액으로 수납";
  } else if (!r.meetsDeclineRate) {
    verdict = `하락액이 평가기준일 가액의 100분의 ${r.thresholdPercent} 미만 — 평가기준일 가액으로 수납`;
  } else if (!r.revalued) {
    verdict = `100분의 ${r.thresholdPercent} 이상 하락했지만 하락 사유에 해당하지 않음 — 평가기준일 가액으로 수납`;
  } else {
    verdict = `100분의 ${r.thresholdPercent} 이상 하락 + 하락 사유 해당 — 물납허가통지서 발송일 전일 가액으로 수납`;
  }

  return (
    <div className="space-y-1" data-testid="pik-sec-block">
      <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">
        유가증권 수납가액 ({TAX_CREDIT.PAYMENT_IN_KIND_ACCEPTANCE})
      </p>
      <Row label={`종목 · 주식 수`} value={`${item.name || "이름 없는 주식"} · ${shares.toLocaleString("ko-KR")}주`} />
      <Row
        label={requestedFromLimit ? "물납신청세액 (희망 물납액 미입력 → 허용한도)" : "물납신청세액"}
        value={formatKRW(requestedTax)}
      />
      {cappedByUnlisted && (
        <Row
          label={`그중 비상장주식으로 낼 수 있는 금액 (${payableByStockLaw})`}
          value={formatKRW(payableByStock)}
        />
      )}
      <Row label="평가기준일 현재 가액 (상속재산 평가액)" value={formatKRW(baseTotalValue)} />
      {cc && (
        <div className="space-y-1" data-testid="pik-sec-capital-steps">
          <Row
            label={
              <>
                구주식 1주당 과세가액 ={" "}
                <Frac top={`${formatKRW(baseTotalValue)}원`} bottom={`${shares.toLocaleString("ko-KR")}주`} /> (원 미만 버림)
              </>
            }
            value={formatKRW(cc.steps[0]?.unitBefore ?? 0)}
          />
          {cc.steps.map((st, i) => (
            <Row
              key={i}
              label={
                st.excluded ? (
                  `${i + 1}. ${KIND_LABEL[st.kind]} (공모증자·특별법 증자 — 산식 미적용, ${TAX_CREDIT.PAYMENT_IN_KIND_ACCEPTANCE_CAPITAL_CHANGE_EXCLUSION})`
                ) : (
                  <>
                    {i + 1}. {KIND_LABEL[st.kind]} = {stepFormula(st)} (원 미만 버림)
                  </>
                )
              }
              value={formatKRW(st.unitAfter)}
            />
          ))}
          <Row
            label={`1주당 수납가액 (${TAX_CREDIT.PAYMENT_IN_KIND_ACCEPTANCE_CAPITAL_CHANGE_FORMULA})`}
            value={formatKRW(cc.acceptanceUnitValue)}
            strong
          />
          <Row
            label={`환산 가액 (종목 전체) = 1주당 수납가액 × 물납 신청 시점 보유 ${cc.currentShares.toLocaleString("ko-KR")}주`}
            value={formatKRW(cc.adjustedTotalValue)}
          />
        </div>
      )}
      <Row
        label={`발송일 전일 전체평가액 = ${formatKRW(noticeUnitValue)}원 × ${effShares.toLocaleString("ko-KR")}주`}
        value={formatKRW(r.noticeTotalValue)}
      />
      {r.thresholdPercent != null && (
        <Row
          label={`하락액 (기준: ${cc ? "환산 가액" : "평가기준일 가액"} × 100분의 ${r.thresholdPercent} = ${formatKRW(thresholdAmount)}원)`}
          value={formatKRW(r.declineAmount)}
        />
      )}
      <p className="text-xs text-gray-700 dark:text-gray-300" data-testid="pik-sec-verdict">
        → {verdict}
      </p>
      {r.revalued && r.noticeTotalValue < requestedTax && (
        <Row label="물납 신청 주식 외 상속받은 다른 재산 가액" value={formatKRW(otherEstateValue)} />
      )}
      {r.shortfallAddition > 0 && (
        <Row
          label={`미달 세액 가산 = 물납신청세액 ${formatKRW(requestedTax)}원 − 발송일 전일 전체평가액 ${formatKRW(r.noticeTotalValue)}원 − 다른 재산 ${formatKRW(otherEstateValue)}원`}
          value={formatKRW(r.shortfallAddition)}
        />
      )}
      {r.revalued && r.noticeTotalValue < requestedTax && r.shortfallAddition === 0 && (
        <p className="text-xs text-gray-700 dark:text-gray-300" data-testid="pik-sec-no-addition">
          → 다른 재산을 합하면 물납신청세액 이상이라 미달 세액을 가산하지 않음
        </p>
      )}
      <Row
        label={
          r.shortfallAddition > 0
            ? `수납가액 (종목 전체) = ${formatKRW(r.noticeTotalValue)}원 + ${formatKRW(r.shortfallAddition)}원`
            : "수납가액 (종목 전체)"
        }
        value={formatKRW(r.acceptanceTotalValue)}
      />
      <Row
        label={
          <>
            물납할 주식 수 = <Frac top={`${cappedByUnlisted ? "비상장주식으로 낼 수 있는 금액" : "물납신청세액"} × 주식 수`} bottom="수납가액" /> (1주 미만 버림)
          </>
        }
        value={`${r.sharesToPay.toLocaleString("ko-KR")}주`}
        strong
      />
      <Row label="물납할 주식의 수납가액" value={formatKRW(r.paidValue)} />
      {r.remainingTax > 0 && <Row label={cappedByUnlisted ? "비상장주식으로 낼 수 있는 금액 중 남는 세액" : "남는 물납신청세액"} value={formatKRW(r.remainingTax)} />}
      <div className="space-y-0.5 pt-1 text-caption text-gray-600 dark:text-gray-400">
        {r.warnings.map((w, i) => (
          <p key={i} className="text-amber-700 dark:text-amber-400">
            ※ {w}
          </p>
        ))}
        <p>
          ※ 하락 사유 해당 여부는 관할 세무서가 판단합니다. 연부연납 분납세액을 물납하는 경우(같은 항 2호)는 반영하지 않았습니다.
          {!cc && " 상속개시 후 증자·감자(1호)가 있었으면 입력 화면에서 「증자·감자 있음」을 켜야 반영됩니다."}
        </p>
      </div>
    </div>
  );
}
