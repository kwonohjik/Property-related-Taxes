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
  inputs,
}: {
  result: Pick<InheritanceTaxResult, "valuationResults">;
  estateItems: EstateItem[];
  /** 물납신청세액 — 희망 물납액(허용한도 이내), 미입력이면 허용한도 */
  requestedTax: number;
  /** 희망 물납액을 넣지 않아 허용한도를 썼는지 */
  requestedFromLimit: boolean;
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
  const noticeUnitValue = parseAmount(inputs.noticeUnitValue);
  const baseTotalValue =
    result.valuationResults.find((v) => v.estateItemId === item.id)?.valuatedAmount ?? 0;
  const r = calcSecuritiesAcceptance({
    applicationDate: inputs.applicationDate,
    requestedTax,
    shares,
    baseTotalValue,
    noticeUnitValue,
    declineReasonApplies: inputs.declineReasonApplies,
    otherEstateValue: parseAmount(inputs.otherEstateValue),
  });
  const thresholdAmount =
    r.thresholdPercent != null ? Math.floor((baseTotalValue * r.thresholdPercent) / 100) : 0;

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
      <Row label={`종목 · 주식 수`} value={`${item.name || "이름 없는 주식"} · ${shares.toLocaleString()}주`} />
      <Row
        label={requestedFromLimit ? "물납신청세액 (희망 물납액 미입력 → 허용한도)" : "물납신청세액"}
        value={formatKRW(requestedTax)}
      />
      <Row label="평가기준일 현재 가액 (상속재산 평가액)" value={formatKRW(baseTotalValue)} />
      <Row
        label={`발송일 전일 전체평가액 = ${formatKRW(noticeUnitValue)}원 × ${shares.toLocaleString()}주`}
        value={formatKRW(r.noticeTotalValue)}
      />
      {r.thresholdPercent != null && (
        <Row
          label={`하락액 (기준: 평가기준일 가액 × 100분의 ${r.thresholdPercent} = ${formatKRW(thresholdAmount)}원)`}
          value={formatKRW(r.declineAmount)}
        />
      )}
      <p className="text-xs text-gray-700 dark:text-gray-300" data-testid="pik-sec-verdict">
        → {verdict}
      </p>
      {r.shortfallAddition > 0 && (
        <Row
          label="미달 세액 가산 (전체평가액·다른 상속재산을 합해도 물납신청세액에 모자란 금액)"
          value={formatKRW(r.shortfallAddition)}
        />
      )}
      <Row label="수납가액 (종목 전체)" value={formatKRW(r.acceptanceTotalValue)} />
      <Row
        label={
          <>
            물납할 주식 수 = <Frac top="물납신청세액 × 주식 수" bottom="수납가액" /> (1주 미만 버림)
          </>
        }
        value={`${r.sharesToPay.toLocaleString()}주`}
        strong
      />
      <Row label="물납할 주식의 수납가액" value={formatKRW(r.paidValue)} />
      {r.remainingTax > 0 && <Row label="남는 물납신청세액" value={formatKRW(r.remainingTax)} />}
      <div className="space-y-0.5 pt-1 text-caption text-gray-600 dark:text-gray-400">
        {r.warnings.map((w, i) => (
          <p key={i} className="text-amber-700 dark:text-amber-400">
            ※ {w}
          </p>
        ))}
        <p>
          ※ 하락 사유 해당 여부는 관할 세무서가 판단합니다. 상속개시 후 증자·감자가 있었던 주식(같은 항 1호)과
          연부연납 분납세액을 물납하는 경우(2호)는 반영하지 않았습니다.
        </p>
      </div>
    </div>
  );
}
