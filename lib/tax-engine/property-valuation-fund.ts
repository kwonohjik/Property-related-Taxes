/**
 * 재산평가 — 집합투자증권 (상증령 §58③)
 *
 * 평가액 = 기준가격 × 보유 좌수를 기준가격 단위(1좌 또는 1,000좌)로 나눈 값, 원 미만 버림.
 * 기준가격에서 원천징수세액 상당액을 빼지 않는다(서일46014-10330, 2003.3.18.) — §63④ 예금과 다르다.
 *
 * 평가액 계산은 `computeCollectiveInvestmentValue` 하나만 쓴다(엔진·§22 공제 base·화면 합계 공용).
 */

import { VALUATION } from "./legal-codes";
import type {
  EstateItem,
  PropertyValuationResult,
} from "./types/inheritance-gift.types";
import type { FundPriceBasis } from "./types/inheritance-gift-fund.types";

/** 금융재산이 집합투자증권으로 입력됐는지 (financialKind 미입력 → 예금) */
export function isCollectiveInvestmentItem(item: EstateItem): boolean {
  return item.category === "financial" && item.financialKind === "collective_investment";
}

// 소수 입력을 정수로 옮겨 곱한다 — 부동소수 곱의 1원 절사 오차를 피한다(가상자산 평가와 같은 방식).
const PRICE_SCALE = 10_000n; // 기준가격 소수 넷째 자리까지
const UNITS_SCALE = 1_000_000n; // 좌수 소수 여섯째 자리까지

/**
 * 기준가격 × 좌수 ÷ 단위 (원 미만 버림). 입력이 하나라도 없으면 0.
 */
export function computeCollectiveInvestmentValue(item: EstateItem): number {
  const price = item.fundBasePrice ?? 0;
  const units = item.fundUnits ?? 0;
  const per = item.fundPriceUnitShares;
  if (!(price > 0) || !(units > 0) || (per !== 1 && per !== 1000)) return 0;
  const priceScaled = BigInt(Math.round(price * Number(PRICE_SCALE)));
  const unitsScaled = BigInt(Math.round(units * Number(UNITS_SCALE)));
  return Number((priceScaled * unitsScaled) / (PRICE_SCALE * UNITS_SCALE * BigInt(per)));
}

const PRICE_BASIS_LABEL: Record<FundPriceBasis, string> = {
  base_price: "평가기준일 현재 기준가격",
  redemption_price: "평가기준일 현재 환매가격 (기준가격 없음)",
  prior_base_price: "평가기준일 전 가장 가까운 날의 기준가격 (기준가격 없음)",
};

export function evaluateCollectiveInvestment(item: EstateItem): PropertyValuationResult {
  const basis = item.fundPriceBasis ?? "base_price";
  const per = item.fundPriceUnitShares;
  const valuatedAmount = computeCollectiveInvestmentValue(item);
  const perLabel = per === 1000 ? "1,000좌당" : "1좌당";
  return {
    estateItemId: item.id,
    method: "collective_investment_statutory",
    valuatedAmount,
    breakdown: [
      {
        label: `${PRICE_BASIS_LABEL[basis]} (${perLabel})`,
        amount: item.fundBasePrice ?? 0,
        lawRef: VALUATION.COLLECTIVE_INVESTMENT,
      },
      {
        label: `기준가격 × 보유 좌수 ${(item.fundUnits ?? 0).toLocaleString("ko-KR")}${per === 1000 ? "를 1,000으로 나눈 값" : ""}`,
        amount: valuatedAmount,
        lawRef: VALUATION.COLLECTIVE_INVESTMENT,
        note: "원천징수세액 상당액을 빼지 않는다",
      },
    ],
    warnings:
      valuatedAmount <= 0 ? ["집합투자증권 평가액이 0원 — 기준가격·단위·좌수 입력 확인"] : [],
  };
}
