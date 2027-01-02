/**
 * 재산평가 — 현금·금융재산·가상자산 (상증법 §60·§63·§65, 시행령 §60)
 *
 * `property-valuation.ts`에서 분리(800줄 정책). **평가 로직 무변경 — 순수 이동**이다.
 *
 * 공개 API는 `property-valuation.ts`가 그대로 re-export한다 — 기존 import 경로는 유지된다
 * (memory `feedback_800line_split_export_preservation`).
 */

import { VALUATION } from "./legal-codes";
import { depositLawRef } from "./inheritance-gift-2028";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import type {
  EstateItem,
  PropertyValuationResult,
  ValuationMethod,
} from "./types/inheritance-gift.types";
import { computeCryptoUnitPrice } from "./property-valuation-crypto";
import { computeCryptoValuatedAmount } from "./property-valuation-crypto";
import { evaluateCollectiveInvestment, isCollectiveInvestmentItem } from "./property-valuation-fund";

// ============================================================
// 현금 평가 (§60 — 시가 원칙: 현금 액면가 = 시가)
// §22 금융재산공제 대상 아님 (금융기관 취급 상품이 아님)
// ============================================================

export function evaluateCash(item: EstateItem): PropertyValuationResult {
  if (item.category !== "cash") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateCash: 현금 자산이 아닙니다.",
    );
  }

  const amount = item.marketValue ?? 0;

  return {
    estateItemId: item.id,
    method: "market_value",
    valuatedAmount: amount,
    breakdown: [
      {
        label: "현금 (액면가)",
        amount,
        lawRef: VALUATION.PRINCIPLE,
        note: "현금은 액면가 = 시가 (§22 금융재산공제 대상 아님)",
      },
    ],
    warnings: amount <= 0 ? ["현금 금액이 0원 — 입력 확인 필요"] : [],
  };
}

// ============================================================
// 금융재산 평가 (§62·§63④ — 예금·채권·펀드)
// ============================================================

export function evaluateFinancial(
  item: EstateItem,
  /** 평가기준일 — 근거 조문 번호(§63④/⑦)에만 쓴다 */
  valuationDate?: string,
): PropertyValuationResult {
  if (item.category !== "financial") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateFinancial: 금융재산 자산이 아닙니다.",
    );
  }

  // 집합투자증권(상증령 §58③) — 기준가격 × 좌수. §63④ 원천징수세액 차감 경로를 타지 않는다.
  if (isCollectiveInvestmentItem(item)) return evaluateCollectiveInvestment(item);

  const mode = item.savingsValuationMode ?? "balance";

  // ── 1순위: balance 모드 — 잔액·시가 (상증법 §62, 기본)
  if (mode === "balance") {
    const amount = item.marketValue ?? 0;
    return {
      estateItemId: item.id,
      method: "market_value",
      valuatedAmount: amount,
      breakdown: [
        {
          label: "금융재산 평가액 (잔액·시가)",
          amount,
          lawRef: VALUATION.PRINCIPLE,
        },
      ],
      warnings: amount <= 0 ? ["금융재산 금액이 0원 — 입력 확인 필요"] : [],
    };
  }

  const lawRef = depositLawRef(valuationDate);

  // ── 2·3순위: auto·manual — §63④(2028.1.1. 이후 ⑦) 법정평가 (원금+미수이자−원천징수세액)
  // 엔진은 날짜 연산 미수행. auto 모드는 클라이언트가 injectSavingsAccrualIfAuto로 pre-inject 후 전달.
  const principal = item.savingsPrincipal ?? item.marketValue ?? 0;
  const accrued = item.savingsAccruedInterest ?? null;
  const wht = item.savingsWithholdingTax ?? null;

  // M-3: auto인데 클라이언트가 미주입 시 — 원금 fallback, method는 "deposit_statutory" 유지
  if (mode === "auto" && accrued == null) {
    return {
      estateItemId: item.id,
      method: "deposit_statutory",
      valuatedAmount: principal,
      breakdown: [
        {
          label: "예입원금 (미수이자 미산정·평가기준일 확인 필요)",
          amount: principal,
          lawRef,
        },
      ],
      warnings: ["미수이자 미주입 — 잔액으로 평가 (평가기준일 누락 가능)"],
    };
  }

  // 정상 auto(주입 완료) 또는 manual — ㉠+㉡-㉢
  const valuatedAmount = principal + (accrued ?? 0) - (wht ?? 0);
  return {
    estateItemId: item.id,
    method: "deposit_statutory",
    valuatedAmount,
    breakdown: [
      { label: "㉠ 예입금액", amount: principal, lawRef },
      { label: "㉡ 미수이자", amount: accrued ?? 0, lawRef },
      { label: "㉢ 원천징수세액", amount: -(wht ?? 0), lawRef },
    ],
    warnings: valuatedAmount <= 0 ? ["예금 평가액이 0원 이하 — 입력 확인"] : [],
  };
}

// re-export: 테스트·클라이언트는 property-valuation에서 import 가능
export { computeSavingsAccrual, injectSavingsAccrualIfAuto } from "./property-valuation-deposit";

// ============================================================
// 가상화폐(가상자산) 평가 (§65②·§60②)
// ============================================================

export function evaluateCryptoAsset(
  item: EstateItem,
  /** 평가기준일(YYYY-MM-DD) — 2022.1.1. 전이면 §60② 대신 상증법 §60① 시가 근거로 표시 */
  valuationDate?: string,
): PropertyValuationResult {
  if (item.category !== "crypto_asset") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateCryptoAsset: 가상자산이 아닙니다.",
    );
  }

  const qty = item.cryptoQuantity ?? 0;
  const mode = item.cryptoValuationMode ?? "direct";
  const isListed = item.cryptoIsListedProvider ?? true;

  // 1코인당 평가단가 도출 (timeseries: echo 우선, 미주입 시 배열 평균 산정 / direct: 단가 직접)
  let unitPrice: number;
  let method: ValuationMethod;
  let unitLabel: string;
  let unitLawRef: string;
  if (mode === "timeseries") {
    unitPrice =
      item.cryptoUnitPriceComputed ??
      computeCryptoUnitPrice(item.cryptoDailyPrices ?? []);
    // 1호(고시사업장) = §60②1호 법정평균 / 2호 = 합리적 가액(시가성)
    method = isListed ? "crypto_statutory" : "market_value";
    unitLabel = `거래일별 일평균가액의 평균액 (${item.cryptoDailyPrices?.length ?? 0}일)`;
    unitLawRef = isListed ? VALUATION.CRYPTO_LISTED : VALUATION.CRYPTO_OTHER;
  } else {
    unitPrice = item.cryptoUnitPrice ?? 0;
    method = "market_value";
    unitLabel = "1코인당 평가단가";
    unitLawRef = VALUATION.CRYPTO_OTHER;
  }

  // 부칙(2020.12.22.) 1단서 — §65②·상증령 §60②는 2022.1.1. 이후 상속개시·증여분부터.
  // 그 전은 평가기준일 현재의 시가(상증법 §60①). 평가액 산식은 같고 근거·방법 표시만 바뀐다.
  const isPre2022 = !!valuationDate && valuationDate < "2022-01-01";
  if (isPre2022) {
    method = "market_value";
    unitLawRef = VALUATION.CRYPTO_PRE_2022;
  }

  // 평가액 = 단가(정수) × 수량(소수 8자리). 부동소수 곱 1원 절사오차·safeMultiply 소수부 소실 둘 다 회피:
  //   단가는 정수(computeCryptoUnitPrice=floor·direct=parseAmount), 수량을 satoshi(×1e8) 정수화 후 BigInt 분수연산.
  const valuatedAmount = computeCryptoValuatedAmount(unitPrice, qty);

  return {
    estateItemId: item.id,
    method,
    valuatedAmount,
    breakdown: [
      { label: unitLabel, amount: unitPrice, lawRef: unitLawRef },
      {
        label: `1코인당 평가단가 × 보유수량 ${qty}`,
        amount: valuatedAmount,
        lawRef: unitLawRef,
      },
    ],
    warnings: [
      ...(isPre2022
        ? [
            "평가기준일이 2022.1.1. 전 — 가상자산 평가 규정(상증법 §65②·상증령 §60②) 적용 전이라 평가기준일 현재의 시가(상증법 §60①)로 봅니다.",
          ]
        : []),
      ...(valuatedAmount <= 0 ? ["가상자산 평가액이 0원 — 단가·수량 입력 확인"] : []),
    ],
  };
}

// re-export: 테스트·클라이언트 단일 import 소스
export {
  computeCryptoUnitPrice,
  computeCryptoValuatedAmount,
  computeCryptoValuationWindow,
  injectCryptoUnitPriceIfTimeseries,
} from "./property-valuation-crypto";
export { computeCollectiveInvestmentValue, isCollectiveInvestmentItem } from "./property-valuation-fund";

